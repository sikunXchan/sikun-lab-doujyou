import { describe, expect, it } from 'vitest';
import {
  autoGrade,
  charCount,
  createAttempt,
  elapsed,
  formatClock,
  markFromChecks,
  pauseTimer,
  recoverTimer,
  remaining,
  scoreOf,
  startTimer,
  summarize,
} from '../src/lib/attempt.ts';
import { questionSchema, type Question } from '../src/lib/schema.ts';

const q = (o: Partial<Question> & { id: string; points: number }): Question =>
  questionSchema.parse({ label: `設問${o.id.replace('-', '(')}${o.id.includes('-') ? ')' : ''}`, type: 'text', answer: 'x', ...o });

const qs = [q({ id: '1-1', points: 4 }), q({ id: '1-2', points: 5 }), q({ id: '2-1', points: 6 }), q({ id: '2-2', points: 35 })];

describe('得点', () => {
  it('○は配点，×は0点，△は既定で配点の半分', () => {
    expect(scoreOf({ points: 4 }, { checks: [], mark: 'o', partial: null })).toBe(4);
    expect(scoreOf({ points: 4 }, { checks: [], mark: 'x', partial: null })).toBe(0);
    expect(scoreOf({ points: 5 }, { checks: [], mark: 'd', partial: null })).toBe(2.5);
    expect(scoreOf({ points: 4 }, { checks: [], mark: null, partial: null })).toBeNull();
  });
  it('△の点数は手で変えられ，0〜配点に収まる', () => {
    expect(scoreOf({ points: 4 }, { checks: [], mark: 'd', partial: 3 })).toBe(3);
    expect(scoreOf({ points: 4 }, { checks: [], mark: 'd', partial: 9 })).toBe(4);
    expect(scoreOf({ points: 4 }, { checks: [], mark: 'd', partial: -1 })).toBe(0);
  });
  it('100点満点に換算し，合格基準60点との差を出す', () => {
    const a = createAttempt('01/q1', qs.map((x) => x.id), 1);
    a.grades = {
      '1-1': { checks: [], mark: 'o', partial: null }, // 4
      '1-2': { checks: [], mark: 'd', partial: null }, // 2.5
      '2-1': { checks: [], mark: 'x', partial: null }, // 0
      '2-2': { checks: [], mark: 'o', partial: null }, // 35
    };
    const s = summarize(qs, a);
    expect(s.raw).toBe(41.5);
    expect(s.max).toBe(50);
    expect(s.scaled).toBe(83);
    expect(s.diff).toBe(23);
    expect(s.complete).toBe(true);
  });
  it('未採点の小問は0点として数え，complete にならない', () => {
    const a = createAttempt('01/q1', qs.map((x) => x.id), 1);
    a.grades = { '1-1': { checks: [], mark: 'o', partial: null } };
    const s = summarize(qs, a);
    expect(s.scaled).toBe(8);
    expect(s.graded).toBe(1);
    expect(s.complete).toBe(false);
    expect(s.diff).toBe(-52);
  });
  it('復習モードは対象の小問だけで換算する', () => {
    const a = createAttempt('01/q1', ['1-1', '2-1'], 1, { mode: 'review' });
    a.grades = { '1-1': { checks: [], mark: 'o', partial: null }, '2-1': { checks: [], mark: 'x', partial: null } };
    const s = summarize(qs, a);
    expect(s.max).toBe(10);
    expect(s.scaled).toBe(40);
  });
  it('要点のチェックから印を推定する', () => {
    expect(markFromChecks([true, true])).toBe('o');
    expect(markFromChecks([true, false])).toBe('d');
    expect(markFromChecks([false, false])).toBe('x');
  });
});

describe('自動判定', () => {
  const choice = questionSchema.parse({
    id: '2-3',
    label: '設問2(3)',
    type: 'choice',
    points: 3,
    answer: 'イ',
    choices: [
      { key: 'ア', text: 'a' },
      { key: 'イ', text: 'b' },
    ],
  });
  it('選択式は正誤を付ける', () => {
    expect(autoGrade(choice, 'イ')?.mark).toBe('o');
    expect(autoGrade(choice, 'ア')?.mark).toBe('x');
    expect(autoGrade(choice, undefined)?.mark).toBe('x');
  });
  it('字句は表記ゆれを除いて一致すれば○，違えば手で採点', () => {
    const w = questionSchema.parse({ id: '1', label: '設問1', type: 'word', points: 2, answer: 'パスワードスプレー攻撃' });
    expect(autoGrade(w, ' パスワードスプレー攻撃 ')?.mark).toBe('o');
    expect(autoGrade(w, 'パスワードリスト攻撃')).toBeNull();
  });
  it('記述式は未入力だけ×にする', () => {
    const t = q({ id: '1-1', points: 4 });
    expect(autoGrade(t, '')?.mark).toBe('x');
    expect(autoGrade(t, '何か書いた')).toBeNull();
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
  it('計測中のまま閉じられたら，最後の生存確認までを数えて止める', () => {
    const t = { limitMs: 1, elapsedMs: 10_000, runningSince: 50_000, lastBeat: 80_000 };
    const r = recoverTimer(t);
    expect(r.recovered).toBe(true);
    expect(r.timer.elapsedMs).toBe(40_000);
    expect(r.timer.runningSince).toBeNull();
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
