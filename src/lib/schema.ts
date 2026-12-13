// 問題データの型と検証（zod）。Astroのコンテンツコレクションと検証スクリプトの両方から使う。
// 書き方の仕様は docs/FORMAT.md。
import { z } from 'zod';

// シリーズ（content/series/<名前>/series.yaml）。ホームではシリーズごとに一覧を出す
export const seriesSchema = z.object({
  title: z.string().min(1),
  lead: z.string().optional(), // 一覧の見出しの下に出す説明
  order: z.number().int().default(100), // 並び順（小さい順）
});
export type Series = z.infer<typeof seriesSchema>;

export const roundSchema = z.object({
  round: z.number().int().positive(),
  title: z.string().optional(),
  publishedAt: z.coerce.date().optional(),
});

export const metaSchema = z.object({
  id: z.string().regex(/^r\d{2}-q\d+$/, 'idは "r01-q1" の形にする'),
  round: z.number().int().positive(),
  number: z.number().int().positive(), // 問の番号（問1 → 1）
  title: z.string().min(1),
  lead: z.string().min(1), // 「〜に関する次の記述を読んで，設問に答えよ。」
  tags: z.array(z.string().min(1)).min(1),
  timeLimit: z.number().int().positive().default(75), // 分
  totalPoints: z.number().positive().default(50),
  intent: z.string().optional(), // 出題趣旨
});

const answerText = z.string().min(1);

/** 採点基準 */
export const scoringSchema = z.object({
  full: z.string().optional(), // ○の条件
  partial: z.string().optional(), // △の条件
  partialPoints: z.number().positive().optional(), // △の点
  wrong: z.array(z.string().min(1)).default([]), // よくある誤答（×）
  accept: z.array(z.string().min(1)).default([]), // 別解（字句・短答）
});
export type Scoring = z.infer<typeof scoringSchema>;

export const optionSchema = z.object({
  id: z.string().min(1), // ア，イ，ウ…
  text: z.string().min(1),
});

export const blankSchema = z.object({
  id: z.string().regex(/^[a-z]$/, '空欄のidは英小文字1字にする'),
  type: z.enum(['word', 'text', 'short']).default('word'),
  lines: z.number().int().positive().optional(),
  points: z.number().positive(),
  answer: answerText,
  accept: z.array(z.string().min(1)).default([]),
  keyPoints: z.array(z.string().min(1)).default([]),
  scoring: scoringSchema.optional(),
});

export const questionTypeSchema = z.enum(['word', 'text', 'choice', 'blanks', 'short']);

export const questionSchema = z
  .object({
    id: z.string().regex(/^\d+(-\d+)?$/, 'idは "1-1" または "3" の形にする'),
    label: z.string().min(1),
    group: z.string().default(''), // 設問全体の問い（小問がなければ空）
    prompt: z.string().optional(),
    type: questionTypeSchema,
    lines: z.number().int().positive().optional(),
    unordered: z.number().int().min(2).optional(), // 順不同で答える個数
    points: z.number().positive(),
    pointsEach: z.number().positive().optional(),
    refs: z.array(z.string()).default([]),
    answer: answerText.optional(),
    answers: z.array(answerText).optional(), // 順不同の解答例（個数分）
    options: z.array(optionSchema).optional(),
    blanks: z.array(blankSchema).optional(),
    keyPoints: z.array(z.string().min(1)).default([]),
    scoring: scoringSchema.optional(),
    explanation: z.string().optional(),
    explanationFigure: z.string().optional(),
  })
  .superRefine((q, ctx) => {
    const err = (message: string) => ctx.addIssue({ code: 'custom', message: `${q.label}：${message}` });
    const near = (a: number, b: number) => Math.abs(a - b) < 1e-9;
    if (q.type === 'blanks') {
      if (!q.blanks?.length) err('type: blanks には blanks を書く');
      else {
        const sum = q.blanks.reduce((s, b) => s + b.points, 0);
        if (!near(sum, q.points)) err(`空欄の配点の合計 ${sum} が points ${q.points} と合わない`);
        for (const b of q.blanks) {
          if (b.type === 'text' && !b.lines) err(`空欄 ${b.id} は type: text なので lines を書く`);
          const pp = b.scoring?.partialPoints;
          if (pp !== undefined && !(pp < b.points)) err(`空欄 ${b.id} の partialPoints が配点以上`);
        }
      }
    } else if (q.answer === undefined) {
      err('answer がない');
    }
    if (q.type === 'choice') {
      if (!q.options?.length) err('type: choice には options を書く');
      else if (q.answer && !q.options.some((c) => c.id === q.answer)) err(`answer「${q.answer}」が options にない`);
    }
    if (q.type === 'text') {
      if (!q.lines) err('type: text には lines を書く');
      if (!q.keyPoints.length) err('type: text には keyPoints を書く');
    } else if (q.lines) {
      err('lines は type: text でだけ使う');
    }
    if (q.unordered) {
      if (q.type !== 'text') err('unordered は type: text でだけ使う');
      if (q.answers?.length !== q.unordered) err(`unordered: ${q.unordered} なら answers を${q.unordered}個書く`);
      if (!q.pointsEach || !near(q.pointsEach * q.unordered, q.points)) err('pointsEach × 個数 が points と合わない');
    } else if (q.answers || q.pointsEach) {
      err('answers・pointsEach は unordered と一緒に使う');
    }
    const pp = q.scoring?.partialPoints;
    const max = q.unordered ? (q.pointsEach ?? q.points) : q.points;
    if (pp !== undefined && !(pp < max)) err('partialPoints が配点以上');
  });

export const questionSetSchema = z.object({
  id: z.string().regex(/^r\d{2}-q\d+$/, 'idは "r01-q1" の形にする'),
  totalPoints: z.number().positive().optional(),
  questions: z.array(questionSchema).min(1),
});

export type Round = z.infer<typeof roundSchema>;
export type Meta = z.infer<typeof metaSchema>;
export type Question = z.infer<typeof questionSchema>;
export type QuestionSet = z.infer<typeof questionSetSchema>;
export type Blank = z.infer<typeof blankSchema>;

/** 採点の単位。ふつうは設問1つで1つ，空欄は1つずつ，順不同は1つずつ */
export interface Part {
  key: string; // "2-3"，空欄 "1-2#a"，順不同 "2-1#1"
  qid: string;
  kind: 'word' | 'short' | 'text' | 'choice';
  label: string; // 画面に出す名前（空欄 a，1つ目 など）。設問そのものなら ''
  points: number;
  partialPoints: number | null; // △の点。字句・短答・選択は部分点なし
  answer: string; // 解答例
  accept: string[]; // 別解
  keyPoints: string[];
  scoring?: Scoring;
}

const half = (p: number) => Math.floor(p / 2);

/** 設問を採点の単位に分ける */
export function partsOf(q: Question): Part[] {
  if (q.type === 'blanks') {
    return (q.blanks ?? []).map((b) => ({
      key: `${q.id}#${b.id}`,
      qid: q.id,
      kind: b.type,
      label: `空欄 ${b.id}`,
      points: b.points,
      partialPoints: b.type === 'text' ? (b.scoring?.partialPoints ?? (half(b.points) || null)) : null,
      answer: b.answer,
      accept: [...b.accept, ...(b.scoring?.accept ?? [])],
      keyPoints: b.keyPoints,
      scoring: b.scoring,
    }));
  }
  if (q.unordered && q.answers) {
    const each = q.pointsEach ?? q.points / q.unordered;
    return q.answers.map((a, i) => ({
      key: `${q.id}#${i + 1}`,
      qid: q.id,
      kind: 'text' as const,
      label: `${i + 1}つ目`,
      points: each,
      partialPoints: q.scoring?.partialPoints ?? (half(each) || null),
      answer: a,
      accept: [],
      keyPoints: q.keyPoints,
      scoring: q.scoring,
    }));
  }
  const kind = q.type as Part['kind'];
  return [
    {
      key: q.id,
      qid: q.id,
      kind,
      label: '',
      points: q.points,
      partialPoints: kind === 'text' ? (q.scoring?.partialPoints ?? (half(q.points) || null)) : null,
      answer: q.answer ?? '',
      accept: q.scoring?.accept ?? [],
      keyPoints: q.keyPoints,
      scoring: q.scoring,
    },
  ];
}
