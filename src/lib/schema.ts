// 問題データの型と検証（zod）。Astroのコンテンツコレクションと検証スクリプトの両方から使う。
import { z } from 'zod';

// シリーズ（content/series/<名前>/series.yaml）。ホームではシリーズごとに一覧を出す
export const seriesSchema = z.object({
  title: z.string().min(1),
  lead: z.string().optional(), // 一覧の見出しの下に出す説明
  order: z.number().int().default(100), // 並び順（小さい順）
});
export type Series = z.infer<typeof seriesSchema>;

export const roundSchema = z.object({
  number: z.number().int().positive(),
  title: z.string().optional(),
  publishedAt: z.coerce.date().optional(),
});

export const metaSchema = z.object({
  number: z.number().int().positive(), // 問の番号（問1 → 1）
  title: z.string().min(1),
  tags: z.array(z.string().min(1)).min(1),
  minutes: z.number().int().positive().default(75),
  totalPoints: z.number().positive().default(50),
  sample: z.boolean().default(false), // 見本データ
  intent: z.string().optional(), // 出題趣旨（採点画面に出す）
  overview: z // 問全体の解説（採点画面に出す）
    .object({
      title: z.string().min(1),
      figure: z.string().optional(), // figures/ のファイル名
      text: z.string().optional(),
    })
    .optional(),
});

const answerText = z.string().min(1);

export const choiceSchema = z.object({
  key: z.string().min(1), // ア，イ，ウ…
  text: z.string().min(1),
});

export const blankSchema = z.object({
  id: z.string().regex(/^[a-z]$/, '空欄のidは英小文字1字にする'),
  type: z.enum(['word', 'text', 'short']).optional(), // 省略時：lines があれば text，無ければ word
  lines: z.number().int().positive().optional(),
  answer: answerText,
});

export const questionTypeSchema = z.enum(['word', 'text', 'choice', 'blanks', 'short']);

export const questionSchema = z
  .object({
    id: z.string().regex(/^\d+(-\d+)?$/, 'idは "1-1" または "3" の形にする'),
    label: z.string().min(1),
    group: z.string().optional(),
    prompt: z.string().optional(),
    type: questionTypeSchema,
    lines: z.number().int().positive().optional(),
    unordered: z.number().int().min(2).optional(),
    points: z.number().positive(),
    refs: z.array(z.string()).default([]),
    answer: z.union([answerText, z.array(answerText)]).optional(),
    choices: z.array(choiceSchema).optional(),
    blanks: z.array(blankSchema).optional(),
    keyPoints: z.array(z.string().min(1)).default([]),
    explanation: z.string().optional(),
    explanationFigure: z.string().optional(),
  })
  .superRefine((q, ctx) => {
    const err = (message: string) => ctx.addIssue({ code: 'custom', message: `${q.label}：${message}` });
    if (q.type === 'blanks') {
      if (!q.blanks?.length) err('type: blanks には blanks を書く');
    } else if (q.answer === undefined) {
      err('answer がない');
    }
    if (q.type === 'choice') {
      if (!q.choices?.length) err('type: choice には choices を書く');
      else if (typeof q.answer === 'string' && !q.choices.some((c) => c.key === q.answer))
        err(`answer「${q.answer}」が choices にない`);
    }
    if (q.unordered) {
      if (!Array.isArray(q.answer) || q.answer.length !== q.unordered)
        err(`unordered: ${q.unordered} なら answer を${q.unordered}個の配列にする`);
    } else if (Array.isArray(q.answer)) {
      err('answer が配列なのに unordered がない');
    }
    if (q.lines && q.type !== 'text') err('lines は type: text でだけ使う');
  });

export const questionSetSchema = z.object({
  id: z.string().regex(/^r\d{2}-q\d+$/, 'idは "r01-q1" の形にする'),
  questions: z.array(questionSchema).min(1),
});

export type Round = z.infer<typeof roundSchema>;
export type Meta = z.infer<typeof metaSchema>;
export type Question = z.infer<typeof questionSchema>;
export type QuestionSet = z.infer<typeof questionSetSchema>;
export type Blank = z.infer<typeof blankSchema>;

/** 空欄の入力の種類を決める */
export function blankKind(b: Blank): 'word' | 'text' | 'short' {
  return b.type ?? (b.lines ? 'text' : 'word');
}
