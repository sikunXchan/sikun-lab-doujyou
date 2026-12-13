// 演習画面の状態。ヘッダー（タイマー・提出）と解答欄は別の島なので，このモジュールの signal で共有する。
// 解いている途中の解答は保存しない（ページを閉じると消える）。提出したときに1回だけ記録する。
import { signal } from '@preact/signals';
import { useEffect, useState } from 'preact/hooks';
import { createAttempt, elapsed, isAnswered, pauseTimer, remaining, startTimer, type AnswerValue, type Attempt } from '../../lib/attempt.ts';
import { getAttempt, putAttempt, requestPersistence } from '../../lib/storage.ts';

export interface PracticeConfig {
  problemId: string;
  questionIds: string[];
  points: Record<string, number>;
  limitMs: number;
  resultHref: string;
}

export const attempt = signal<Attempt | null>(null);
export const now = signal(Date.now());
export const ready = signal(false);
export const notice = signal<string | null>(null);

let cfg: PracticeConfig | null = null;
let initPromise: Promise<void> | null = null;
let leaving = false;

/**
 * 島の最初の描画（hydrate）を，サーバーで作ったHTMLと同じ状態でするためのもの。
 * 先に別の島が読み込みを終えていると，hydrate 時点で ready=true になり，
 * preact は HTML の disabled 属性を外さないまま「変化なし」と扱ってしまう。
 * そこで hydrate では読み込み前の状態で描き，表示のあとに実際の状態を反映する。
 */
export function useHydrated(): boolean {
  const [done, setDone] = useState(false);
  useEffect(() => setDone(true), []);
  return done;
}

export function config(): PracticeConfig {
  if (!cfg) throw new Error('initPractice が呼ばれていない');
  return cfg;
}

/** 復習モードの制限時間：配点に比例させる（1分単位で切り上げ，最低5分） */
export function reviewLimitMs(c: Pick<PracticeConfig, 'points' | 'limitMs'>, ids: string[]): number {
  const total = Object.values(c.points).reduce((s, p) => s + p, 0);
  const pts = ids.reduce((s, id) => s + (c.points[id] ?? 0), 0);
  const minutes = Math.max(5, Math.ceil(((c.limitMs / 60_000) * pts) / (total || 1)));
  return minutes * 60_000;
}

export function initPractice(c: PracticeConfig): Promise<void> {
  if (initPromise) return initPromise;
  cfg = c;
  initPromise = (async () => {
    requestPersistence();
    // 復習モード：?review=元の受験のid&q=1-1,2-3
    const url = new URL(location.href);
    const parentId = url.searchParams.get('review');
    const qs = (url.searchParams.get('q') ?? '').split(',').filter((id) => c.questionIds.includes(id));
    if (parentId && qs.length) {
      const parent = await getAttempt(parentId).catch(() => undefined);
      attempt.value = createAttempt(c.problemId, qs, reviewLimitMs(c, qs), {
        mode: 'review',
        parentId: parent?.problemId === c.problemId ? parentId : undefined,
      });
    }
    ready.value = true;
    window.setInterval(() => (now.value = Date.now()), 1000);
    // 入力があるのにページを離れようとしたら確かめる（途中の解答は保存しないため）
    window.addEventListener('beforeunload', (e) => {
      const a = attempt.value;
      if (leaving || !a || a.status === 'submitted') return;
      if (Object.values(a.answers).some((v) => isAnswered(v))) {
        e.preventDefault();
        e.returnValue = '';
      }
    });
  })();
  return initPromise;
}

function ensureAttempt(): Attempt {
  let a = attempt.value;
  if (!a) {
    const c = config();
    a = createAttempt(c.problemId, c.questionIds, c.limitMs);
    attempt.value = a;
  }
  return a;
}

function update(fn: (a: Attempt) => Attempt) {
  const a = ensureAttempt();
  attempt.value = { ...fn(a), updatedAt: Date.now() };
}

export function start(): void {
  update((a) => ({ ...a, timer: startTimer(a.timer) }));
  notice.value = null;
}

export function pause(): void {
  update((a) => ({ ...a, timer: pauseTimer(a.timer) }));
}

export function isRunning(): boolean {
  return attempt.value?.timer.runningSince != null;
}

export function setAnswer(qid: string, value: AnswerValue): void {
  update((a) => {
    let timer = a.timer;
    // 最初の入力でタイマーを始める（一時停止中は勝手に再開しない）
    if (timer.runningSince === null && timer.elapsedMs === 0) timer = startTimer(timer);
    const over = remaining(timer) < 0;
    const overtimeQids = over && !a.overtimeQids.includes(qid) ? [...a.overtimeQids, qid] : a.overtimeQids;
    return { ...a, timer, answers: { ...a.answers, [qid]: value }, overtimeQids };
  });
  if (notice.value) notice.value = null;
}

/** 提出：ここで初めて記録を保存し，採点画面へ移る */
export async function submit(): Promise<boolean> {
  const a = ensureAttempt();
  const t = Date.now();
  const timer = pauseTimer(a.timer, t);
  const done: Attempt = { ...a, timer, status: 'submitted', submittedAt: t, durationMs: elapsed(timer, t), updatedAt: t };
  try {
    await putAttempt(done);
  } catch {
    notice.value = '記録を保存できませんでした。ブラウザの設定（プライベートモードなど）を確認してください。';
    return false;
  }
  attempt.value = done;
  leaving = true;
  location.href = `${config().resultHref}?attempt=${encodeURIComponent(a.id)}`;
  return true;
}
