import { describe, expect, it } from 'vitest';
import {
  answerOfPart,
  autoGrade,
  autoGradeAll,
  charCount,
  createAttempt,
  elapsed,
  formatClock,
  markFromChecks,
  markOfQuestion,
  pauseTimer,
  remaining,
  scoreOfPart,
  scoreOfQuestion,
  startTimer,
  summarize,
  type Grade,
  type Mark,
} from '../src/lib/attempt.ts';
import { partsOf, questionSchema, type Question } from '../src/lib/schema.ts';

const q = (o: Record<string, unknown> & { id: string; points: number }): Question =>
  questionSchema.parse({
    label: `設問${o.id.replace('-', '(')}${o.id.includes('-') ? ')' : ''}`,
    type: 'text',
    lines: 2,
    keyPoints: ['要点'],
    answer: 'x',
    ...o,
  });
const g = (mark: Mark | null): Grade => ({ checks: [], mark });

const qs = [q({ id: '1-1', points: 4 }), q({ id: '1-2', points: 5 }), q({ id: '2-1', points: 6 }), q({ id: '2-2', points: 35 })];

const blanksQ = questionSchema.parse({
  id: '2-5',
  label: '設問2(5)',
  type: 'blanks',
  points: 7,
  blanks: [
    { id: 'b', type: 'word', points: 2, answer: 'Windows LAPS', accept: ['LAPS'] },
    { id: 'c', type: 'text', lines: 2, points: 5, answer: '文', keyPoints: ['要点1', '要点2'], scoring: { partialPoints: 2 } },
  ],
});
const unorderedQ = q({
  id: '3',
  label: '設問3',
  points: 4,
  lines: 1,
  unordered: 2,
  pointsEach: 2,
  answers: ['根拠1', '根拠2'],
  answer: '根拠1／根拠2',
  keyPoints: ['根拠1', '根拠2'],
  scoring: { partialPoints: 1 },
});

describe('採点の単位', () => {
  it('ふつうの設問は1つ，空欄・順不同は1つずつに分ける', () => {
    expect(partsOf(qs[0]).map((p) => p.key)).toEqual(['1-1']);
    expect(partsOf(blanksQ).map((p) => [p.key, p.points, p.partialPoints])).toEqual([
      ['2-5#b', 2, null],
      ['2-5#c', 5, 2],
    ]);
    expect(partsOf(unorderedQ).map((p) => [p.key, p.points, p.partialPoints])).toEqual([
      ['3#1', 2, 1],
      ['3#2', 2, 1],
    ]);
  });
  it('partialPoints がなければ配点の半分（切り捨て）', () => {
    expect(partsOf(q({ id: '1', points: 5 }))[0].partialPoints).toBe(2);
    expect(partsOf(q({ id: '1', points: 3, scoring: { partialPoints: 1 } }))[0].partialPoints).toBe(1);
  });
  it('解答から単位ごとの答えを取り出す', () => {
    const [b, c] = partsOf(blanksQ);
    expect(answerOfPart(b, { b: 'LAPS', c: '文' })).toBe('LAPS');
    expect(answerOfPart(c, { b: 'LAPS' })).toBe('');
    expect(answerOfPart(partsOf(unorderedQ)[1], ['あ', 'い'])).toBe('い');
    expect(answerOfPart(partsOf(qs[0])[0], 'ふつう')).toBe('ふつう');
  });
});

describe('得点', () => {
  it('○は配点，×は0点，△は partialPoints', () => {
    const [p] = partsOf(q({ id: '1', points: 4, scoring: { partialPoints: 1 } }));
    expect(scoreOfPart(p, g('o'))).toBe(4);
    expect(scoreOfPart(p, g('x'))).toBe(0);
    expect(scoreOfPart(p, g('d'))).toBe(1);
    expect(scoreOfPart(p, g(null))).toBeNull();
  });
  it('設問の得点は単位の合計。印は全部○で○，全部×で×，ほかは△', () => {
    const grades = { '2-5#b': g('o'), '2-5#c': g('d') };
    expect(scoreOfQuestion(blanksQ, grades)).toBe(4);
    expect(markOfQuestion(blanksQ, grades)).toBe('d');
    expect(markOfQuestion(blanksQ, { '2-5#b': g('o'), '2-5#c': g('o') })).toBe('o');
    expect(markOfQuestion(blanksQ, { '2-5#b': g('x'), '2-5#c': g('x') })).toBe('x');
    expect(scoreOfQuestion(blanksQ, { '2-5#b': g('o') })).toBeNull();
    expect(markOfQuestion(blanksQ, { '2-5#b': g('o') })).toBeNull();
  });
  it('100点満点に換算し，合格基準60点との差を出す', () => {
    const a = createAttempt('scenario/01/q1', qs.map((x) => x.id), 1);
    a.grades = { '1-1': g('o'), '1-2': g('d'), '2-1': g('x'), '2-2': g('o') }; // 4 + 2 + 0 + 35
    const s = summarize(qs, a);
    expect(s.raw).toBe(41);
    expect(s.max).toBe(50);
    expect(s.scaled).toBe(82);
    expect(s.diff).toBe(22);
    expect(s.complete).toBe(true);
  });
  it('未採点の小問は0点として数え，complete にならない', () => {
    const a = createAttempt('scenario/01/q1', qs.map((x) => x.id), 1);
    a.grades = { '1-1': g('o') };
    const s = summarize(qs, a);
    expect(s.scaled).toBe(8);
    expect(s.graded).toBe(1);
    expect(s.complete).toBe(false);
    expect(s.diff).toBe(-52);
  });
  it('復習モードは対象の小問だけで換算する', () => {
    const a = createAttempt('scenario/01/q1', ['1-1', '2-1'], 1, { mode: 'review' });
    a.grades = { '1-1': g('o'), '2-1': g('x') };
    const s = summarize(qs, a);
    expect(s.max).toBe(10);
    expect(s.scaled).toBe(40);
  });
  it('要点のチェックから印を推定する', () => {
    expect(markFromChecks([true, true])).toBe('o');
    expect(markFromChecks([true, false])).toBe('d');
    expect(markFromChecks([false, false])).toBe('x');
    expect(markFromChecks([true, false], true)).toBe('o'); // 順不同の1つ分
  });
});

describe('自動判定', () => {
  const choice = questionSchema.parse({
    id: '2-3',
    label: '設問2(3)',
    type: 'choice',
    points: 3,
    answer: 'イ',
    options: [
      { id: 'ア', text: 'a' },
      { id: 'イ', text: 'b' },
    ],
  });
  const word = questionSchema.parse({
    id: '1',
    label: '設問1',
    type: 'word',
    points: 2,
    answer: 'LSASS',
    scoring: { accept: ['lsass.exe'] },
  });
  it('選択式は正誤を付ける', () => {
    const [p] = partsOf(choice);
    expect(autoGrade(p, 'イ')?.mark).toBe('o');
    expect(autoGrade(p, 'ア')?.mark).toBe('x');
    expect(autoGrade(p, '')?.mark).toBe('x');
  });
  it('字句は解答例か別解と一致すれば○（全角半角・大文字小文字・空白は問わない），違えば×', () => {
    const [p] = partsOf(word);
    expect(autoGrade(p, ' ｌｓａｓｓ ')?.mark).toBe('o');
    expect(autoGrade(p, 'LSASS.EXE')?.mark).toBe('o');
    expect(autoGrade(p, 'SAM')?.mark).toBe('x');
  });
  it('記述式は未入力だけ×にする', () => {
    const [p] = partsOf(qs[0]);
    expect(autoGrade(p, '')?.mark).toBe('x');
    expect(autoGrade(p, '何か書いた')).toBeNull();
  });
  it('受験全体に自動の印を付け，付いている印は変えない', () => {
    const a = createAttempt('x', ['2-5', '1'], 1);
    a.answers = { '2-5': { b: 'laps', c: 'なにか' }, '1': 'SAM' };
    a.grades = { '1': { checks: [], mark: 'o' } };
    const grades = autoGradeAll([blanksQ, word], a);
    expect(grades['2-5#b'].mark).toBe('o');
    expect(grades['2-5#c']).toBeUndefined();
    expect(grades['1'].mark).toBe('o');
  });
});

describe('タイマー', () => {
  it('一時停止・再開で経過時間を積み上げる', () => {
    let t = createAttempt('x', [], 75 * 60_000, { now: 0 }).timer;
    t = startTimer(t, 1000);
    t = pauseTimer(t, 61_000);
    expect(t.elapsedMs).toBe(60_000);
    t = startTimer(t, 100_000);
    expect(elapsed(t, 130_000)).toBe(90_000);
    expect(remaining(t, 130_000)).toBe(75 * 60_000 - 90_000);
  });
  it('表示の形', () => {
    expect(formatClock(75 * 60_000)).toBe('75:00');
    expect(formatClock(52 * 60_000 + 14_000)).toBe('52:14');
    expect(formatClock(-192_000)).toBe('-03:12');
  });
});

describe('文字数', () => {
  it('改行と前後の空白は数えない', () => {
    expect(charCount('メモリ上の\n痕跡 ')).toBe(7);
    expect(charCount('')).toBe(0);
  });
});

describe('色分け', () => {
  it('○は緑，△は黄，×は赤', async () => {
    const { levelOfMark } = await import('../src/lib/attempt.ts');
    expect(levelOfMark('o')).toBe('good');
    expect(levelOfMark('d')).toBe('fair');
    expect(levelOfMark('x')).toBe('bad');
  });
  it('得点率は60以上で緑，45以上で黄，それ未満は赤', async () => {
    const { levelOfRate } = await import('../src/lib/attempt.ts');
    expect(levelOfRate(60)).toBe('good');
    expect(levelOfRate(59.9)).toBe('fair');
    expect(levelOfRate(45)).toBe('fair');
    expect(levelOfRate(44.9)).toBe('bad');
  });
});
