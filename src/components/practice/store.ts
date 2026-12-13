// 演習画面の状態。ヘッダー（タイマー・提出）と解答欄は別の島なので，このモジュールの signal で共有する。
import { signal } from '@preact/signals';
import { useEffect, useState } from 'preact/hooks';
import {
  createAttempt,
  elapsed,
  pauseTimer,
  recoverTimer,
  remaining,
  startTimer,
  type AnswerValue,
  type Attempt,
} from '../../lib/attempt.ts';
import { attemptsFor, getAttempt, putAttempt, requestPersistence } from '../../lib/storage.ts';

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
export const saveState = signal<'idle' | 'saving' | 'saved' | 'error'>('idle');

let cfg: PracticeConfig | null = null;
let initPromise: Promise<void> | null = null;
let saveTimer: number | undefined;
let dirty = false;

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

export function initPractice(c: PracticeConfig): Promise<void> {
  if (initPromise) return initPromise;
  cfg = c;
  initPromise = (async () => {
    requestPersistence();
    const url = new URL(location.href);
    const id = url.searchParams.get('attempt');
    let a: Attempt | undefined;
    if (id) {
      a = await getAttempt(id);
      if (!a || a.problemId !== c.problemId) notice.value = '指定された回答が見つからないため，新しく始めます。';
    }
    if (!a) a = (await attemptsFor(c.problemId)).find((x) => x.status === 'in-progress');
    if (a?.status === 'submitted') {
      location.replace(`${c.resultHref}?attempt=${encodeURIComponent(a.id)}`);
      return;
    }
    if (a) {
      const { timer, recovered } = recoverTimer(a.timer);
      a = { ...a, timer };
      if (recovered) {
        notice.value = '前回は計測中のまま閉じられたため，タイマーを一時停止しています。';
        await putAttempt(a);
      } else if (a.timer.elapsedMs > 0) {
        notice.value = '途中から再開します。タイマーは一時停止中です。';
      }
      attempt.value = a;
    }
    ready.value = true;
    startClock();
    window.addEventListener('pagehide', onLeave);
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') flushSave(true);
    });
  })();
  return initPromise;
}

function startClock() {
  let beat = 0;
  window.setInterval(() => {
    now.value = Date.now();
    const a = attempt.value;
    if (a && a.timer.runningSince !== null && ++beat % 5 === 0) {
      // 5秒ごとに生存確認を保存する（強制終了されても，そこまでを経過時間にする）
      attempt.value = { ...a, timer: { ...a.timer, lastBeat: Date.now() } };
      scheduleSave(0);
    }
  }, 1000);
}

function onLeave() {
  // ページを離れたら一時停止する（戻ったときに閉じていた間を数えない）
  const a = attempt.value;
  if (a && a.status === 'in-progress' && a.timer.runningSince !== null) {
    attempt.value = { ...a, timer: pauseTimer(a.timer), updatedAt: Date.now() };
  }
  flushSave(true);
}

function scheduleSave(delay = 300) {
  dirty = true;
  window.clearTimeout(saveTimer);
  saveTimer = window.setTimeout(() => flushSave(), delay);
}

export async function flushSave(force = false): Promise<void> {
  window.clearTimeout(saveTimer);
  const a = attempt.value;
  if (!a || (!dirty && !force)) return;
  dirty = false;
  saveState.value = 'saving';
  try {
    await putAttempt(a);
    saveState.value = 'saved';
  } catch {
    saveState.value = 'error';
    dirty = true;
  }
}

function ensureAttempt(): Attempt {
  let a = attempt.value;
  if (!a) {
    const c = config();
    a = createAttempt(c.problemId, c.questionIds, c.limitMs);
    attempt.value = a;
    // URLに受験のidを付けておく（再読み込みで同じ受験に戻る）
    const url = new URL(location.href);
    url.searchParams.set('attempt', a.id);
    history.replaceState(null, '', url);
  }
  return a;
}

function update(fn: (a: Attempt) => Attempt, delay = 300) {
  const a = ensureAttempt();
  attempt.value = { ...fn(a), updatedAt: Date.now() };
  scheduleSave(delay);
}

export function start(): void {
  update((a) => ({ ...a, timer: startTimer(a.timer) }), 0);
  notice.value = null;
}

export function pause(): void {
  update((a) => ({ ...a, timer: pauseTimer(a.timer) }), 0);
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

export async function submit(): Promise<void> {
  const a = ensureAttempt();
  const t = Date.now();
  const timer = pauseTimer(a.timer, t);
  attempt.value = {
    ...a,
    timer,
    status: 'submitted',
    submittedAt: t,
    durationMs: elapsed(timer, t),
    updatedAt: t,
  };
  dirty = true;
  await flushSave(true);
  location.href = `${config().resultHref}?attempt=${encodeURIComponent(a.id)}`;
}
