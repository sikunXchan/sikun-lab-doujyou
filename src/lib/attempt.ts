// 受験（1回分の解答と採点）の型と純粋関数
import type { Question } from './schema.ts';

export type AnswerValue = string | string[] | Record<string, string>;
export type Mark = 'o' | 'd' | 'x'; // ○ △ ×

export interface Grade {
  checks: boolean[]; // 採点の要点のチェック
  mark: Mark | null;
  partial: number | null; // △のときの点数（null なら配点の半分）
  auto?: boolean; // 自動で付けた印（選択式など）
}

export interface TimerState {
  limitMs: number;
  elapsedMs: number; // 一時停止までに経過した時間
  runningSince: number | null; // 計測中なら開始時刻（epoch ms）
  lastBeat: number | null; // 計測中の最後の生存確認（強制終了への備え）
}

/** シリーズ導入前の記録は "01/q1" の形。いまの "scenario/01/q1" に読み替える */
export const LEGACY_SERIES = 'scenario';
export function upgradeAttempt<T extends { problemId: string }>(a: T): T {
  return /^\d{2}\/q\d+$/.test(a.problemId) ? { ...a, problemId: `${LEGACY_SERIES}/${a.problemId}` } : a;
}

export interface Attempt {
  id: string;
  problemId: string; // "scenario/01/q1"
  mode: 'normal' | 'review';
  questionIds: string[]; // この受験で解く小問
  parentId?: string; // 復習モードの元になった受験
  createdAt: number;
  updatedAt: number;
  status: 'in-progress' | 'submitted';
  answers: Record<string, AnswerValue>;
  overtimeQids: string[]; // 時間切れ後に入力した小問
  timer: TimerState;
  submittedAt?: number;
  durationMs?: number; // 提出時の経過時間
  grades: Record<string, Grade>;
  gradedAt?: number; // 全小問の採点が済んだ時刻
}

export function newId(): string {
  const r = Math.random().toString(36).slice(2, 8);
  return `${Date.now().toString(36)}-${r}`;
}

export function createAttempt(
  problemId: string,
  questionIds: string[],
  limitMs: number,
  opts: { mode?: 'normal' | 'review'; parentId?: string; now?: number } = {},
): Attempt {
  const now = opts.now ?? Date.now();
  return {
    id: newId(),
    problemId,
    mode: opts.mode ?? 'normal',
    questionIds,
    parentId: opts.parentId,
    createdAt: now,
    updatedAt: now,
    status: 'in-progress',
    answers: {},
    overtimeQids: [],
    timer: { limitMs, elapsedMs: 0, runningSince: null, lastBeat: null },
    grades: {},
  };
}

// ---- タイマー ----

export function elapsed(t: TimerState, now = Date.now()): number {
  return t.elapsedMs + (t.runningSince === null ? 0 : Math.max(0, now - t.runningSince));
}
export function remaining(t: TimerState, now = Date.now()): number {
  return t.limitMs - elapsed(t, now);
}
export function startTimer(t: TimerState, now = Date.now()): TimerState {
  if (t.runningSince !== null) return t;
  return { ...t, runningSince: now, lastBeat: now };
}
export function pauseTimer(t: TimerState, now = Date.now()): TimerState {
  if (t.runningSince === null) return t;
  return { ...t, elapsedMs: elapsed(t, now), runningSince: null, lastBeat: null };
}
/**
 * ページを開き直したときの整理。計測中のまま閉じられていたら，最後の生存確認までを経過時間に足して一時停止にする。
 * （端末の再起動やタブの強制終了で，閉じていた間まで数えないため）
 */
export function recoverTimer(t: TimerState): { timer: TimerState; recovered: boolean } {
  if (t.runningSince === null) return { timer: t, recovered: false };
  const until = t.lastBeat ?? t.runningSince;
  return {
    timer: { ...t, elapsedMs: t.elapsedMs + Math.max(0, until - t.runningSince), runningSince: null, lastBeat: null },
    recovered: true,
  };
}

/** 75:00 / -03:12 の形 */
export function formatClock(ms: number): string {
  const neg = ms < 0;
  const total = Math.floor(Math.abs(ms) / 1000);
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${neg ? '-' : ''}${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}
/** 所要時間「62分15秒」 */
export function formatDuration(ms: number): string {
  const total = Math.round(ms / 1000);
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}分${String(s).padStart(2, '0')}秒`;
}

// ---- 入力 ----

/** 文字数（改行と前後の空白は数えない） */
export function charCount(s: string): number {
  return [...s.replace(/\r?\n/g, '').trim()].length;
}

export function isAnswered(v: AnswerValue | undefined): boolean {
  if (v === undefined) return false;
  if (typeof v === 'string') return v.trim() !== '';
  if (Array.isArray(v)) return v.some((x) => x.trim() !== '');
  return Object.values(v).some((x) => x.trim() !== '');
}

// ---- 採点 ----

export function scoreOf(q: Pick<Question, 'points'>, g: Grade | undefined): number | null {
  if (!g || !g.mark) return null;
  if (g.mark === 'o') return q.points;
  if (g.mark === 'x') return 0;
  const p = g.partial ?? q.points / 2;
  return Math.min(q.points, Math.max(0, p));
}

export function defaultPartial(points: number): number {
  return points / 2;
}

export interface Summary {
  raw: number; // 得点（素点）
  max: number; // 対象小問の配点合計
  scaled: number; // 100点満点換算（小数1桁）
  graded: number; // 採点済みの小問数
  total: number; // 対象小問数
  complete: boolean;
  passLine: number; // 60
  diff: number; // 合格基準との差
}

export const PASS_LINE = 60;

export function summarize(questions: Question[], attempt: Pick<Attempt, 'questionIds' | 'grades'>): Summary {
  const target = questions.filter((q) => attempt.questionIds.includes(q.id));
  let raw = 0;
  let max = 0;
  let graded = 0;
  for (const q of target) {
    max += q.points;
    const s = scoreOf(q, attempt.grades[q.id]);
    if (s !== null) {
      raw += s;
      graded++;
    }
  }
  const scaled = max === 0 ? 0 : Math.round((raw / max) * 1000) / 10;
  return {
    raw,
    max,
    scaled,
    graded,
    total: target.length,
    complete: graded === target.length,
    passLine: PASS_LINE,
    diff: Math.round((scaled - PASS_LINE) * 10) / 10,
  };
}

/** 要点のチェックから印を推定する（全部→○，一部→△，なし→×） */
export function markFromChecks(checks: boolean[]): Mark {
  const n = checks.filter(Boolean).length;
  if (n === 0) return 'x';
  return n === checks.length ? 'o' : 'd';
}

/** 字句の比較用の正規化（全角・半角，空白，句読点の違いを無視） */
export function normalizeWord(s: string): string {
  return s
    .normalize('NFKC')
    .replace(/[\s，。、,.．]/g, '')
    .toLowerCase();
}

/** 選択式と字句の完全一致だけ自動で印を付ける。付けられないものは null */
export function autoGrade(q: Question, v: AnswerValue | undefined): Grade | null {
  const n = q.keyPoints.length;
  const make = (mark: Mark): Grade => ({ checks: Array(n).fill(mark === 'o'), mark, partial: null, auto: true });
  if (q.type === 'choice' && typeof q.answer === 'string') {
    if (typeof v !== 'string' || v === '') return make('x');
    return make(v === q.answer ? 'o' : 'x');
  }
  if ((q.type === 'word' || q.type === 'short') && typeof q.answer === 'string' && typeof v === 'string') {
    if (v.trim() === '') return make('x');
    return normalizeWord(v) === normalizeWord(q.answer) ? make('o') : null;
  }
  if (q.type === 'blanks' && q.blanks && v && typeof v === 'object' && !Array.isArray(v)) {
    const allShort = q.blanks.every((b) => !b.lines);
    if (!allShort) return null;
    const allRight = q.blanks.every((b) => normalizeWord(v[b.id] ?? '') === normalizeWord(b.answer));
    return allRight ? make('o') : null;
  }
  if (!isAnswered(v)) return make('x');
  return null;
}

// ---- 色分け（緑＝よい，黄＝ふつう，赤＝だめ） ----

export type Level = 'good' | 'fair' | 'bad';
/** 得点率（%）がこれ以上なら緑（合格基準） */
export const LEVEL_GOOD = PASS_LINE;
/** 得点率（%）がこれ以上なら黄，未満なら赤 */
export const LEVEL_FAIR = 45;

export function levelOfRate(pct: number): Level {
  return pct >= LEVEL_GOOD ? 'good' : pct >= LEVEL_FAIR ? 'fair' : 'bad';
}
export function levelOfMark(m: Mark): Level {
  return m === 'o' ? 'good' : m === 'd' ? 'fair' : 'bad';
}
/** CSSのクラス名（印がなければ空） */
export function markClass(m: Mark | null | undefined): string {
  return m ? `lv-${levelOfMark(m)}` : '';
}
export function rateClass(pct: number): string {
  return `lv-${levelOfRate(pct)}`;
}

export function markSymbol(m: Mark | null | undefined): string {
  return m === 'o' ? '○' : m === 'd' ? '△' : m === 'x' ? '×' : '－';
}
