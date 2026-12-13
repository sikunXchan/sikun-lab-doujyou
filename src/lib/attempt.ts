// 受験（1回分の解答と採点）の型と純粋関数
import { partsOf, type Part, type Question } from './schema.ts';

export type AnswerValue = string | string[] | Record<string, string>;
export type Mark = 'o' | 'd' | 'x'; // ○ △ ×

/** 採点の単位（Part）1つ分の採点。grades のキーは Part.key */
export interface Grade {
  checks: boolean[]; // 採点の要点のチェック
  mark: Mark | null;
  auto?: boolean; // 自動で付けた印（字句・選択など）
  ai?: boolean; // AIの採点を貼り付けて付けた印
}

export interface TimerState {
  limitMs: number;
  elapsedMs: number; // 一時停止までに経過した時間
  runningSince: number | null; // 計測中なら開始時刻（epoch ms）
  lastBeat: number | null; // 旧形式の名残（途中保存をしていたころ）。いまは使わない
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
  return { ...t, runningSince: now };
}
export function pauseTimer(t: TimerState, now = Date.now()): TimerState {
  if (t.runningSince === null) return t;
  return { ...t, elapsedMs: elapsed(t, now), runningSince: null, lastBeat: null };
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
// 採点は「採点の単位（Part）」ごとにする。ふつうは設問1つで1つ，空欄は1つずつ，順不同は1つずつ（schema.ts の partsOf）。

/** 採点の単位の解答を取り出す */
export function answerOfPart(part: Part, v: AnswerValue | undefined): string {
  if (v === undefined) return '';
  const sub = part.key.split('#')[1];
  if (sub === undefined) return typeof v === 'string' ? v : '';
  if (Array.isArray(v)) return v[Number(sub) - 1] ?? '';
  if (typeof v === 'object') return v[sub] ?? '';
  return '';
}

export function scoreOfPart(part: Part, g: Grade | undefined): number | null {
  if (!g || !g.mark) return null;
  if (g.mark === 'o') return part.points;
  if (g.mark === 'x') return 0;
  return part.partialPoints ?? Math.floor(part.points / 2);
}

/** 設問の得点。採点していない単位が残っていれば null */
export function scoreOfQuestion(q: Question, grades: Record<string, Grade>): number | null {
  let sum = 0;
  for (const p of partsOf(q)) {
    const s = scoreOfPart(p, grades[p.key]);
    if (s === null) return null;
    sum += s;
  }
  return sum;
}

/** 設問全体の印（全部○→○，全部×→×，それ以外→△）。採点していない単位があれば null */
export function markOfQuestion(q: Question, grades: Record<string, Grade>): Mark | null {
  const marks = partsOf(q).map((p) => grades[p.key]?.mark ?? null);
  if (marks.some((m) => m === null)) return null;
  if (marks.every((m) => m === 'o')) return 'o';
  if (marks.every((m) => m === 'x')) return 'x';
  return 'd';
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
    const s = scoreOfQuestion(q, attempt.grades);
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

/**
 * 要点のチェックから印を推定する（全部→○，一部→△，なし→×）。
 * 順不同の1つ分は「要点のどれか1つ」を満たせば○（any）。
 */
export function markFromChecks(checks: boolean[], any = false): Mark {
  const n = checks.filter(Boolean).length;
  if (n === 0) return 'x';
  return any || n === checks.length ? 'o' : 'd';
}

/** 字句の比較用の正規化（全角・半角，大文字・小文字，空白，句読点の違いを無視） */
export function normalizeWord(s: string): string {
  return s
    .normalize('NFKC')
    .replace(/[\s，。、,.．]/g, '')
    .toLowerCase();
}

/** 字句・短答が解答例か別解と一致するか */
export function matchesWord(part: Pick<Part, 'answer' | 'accept'>, v: string): boolean {
  const n = normalizeWord(v);
  return n !== '' && [part.answer, ...part.accept].some((a) => normalizeWord(a) === n);
}

/**
 * 自動で付けられる印を付ける。字句・短答・選択は一致→○，それ以外→×。
 * 記述は未解答だけ×，書いてあれば null（自分で採点する）。
 */
export function autoGrade(part: Part, v: string): Grade | null {
  const n = part.keyPoints.length;
  const make = (mark: Mark): Grade => ({ checks: Array(n).fill(mark === 'o'), mark, auto: true });
  if (v.trim() === '') return make('x');
  if (part.kind === 'choice') return make(v === part.answer ? 'o' : 'x');
  if (part.kind === 'word' || part.kind === 'short') return make(matchesWord(part, v) ? 'o' : 'x');
  return null;
}

/** 受験のすべての単位に自動の印を付ける（すでに印があるものはそのまま） */
export function autoGradeAll(questions: Question[], a: Pick<Attempt, 'questionIds' | 'answers' | 'grades'>): Record<string, Grade> {
  const grades = { ...a.grades };
  for (const q of questions) {
    if (!a.questionIds.includes(q.id)) continue;
    for (const p of partsOf(q)) {
      if (grades[p.key]?.mark) continue;
      const g = autoGrade(p, answerOfPart(p, a.answers[q.id]));
      if (g) grades[p.key] = g;
    }
  }
  return grades;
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
