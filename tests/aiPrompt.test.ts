import { describe, expect, it } from 'vitest';
import { buildPrompt, mdxToPlain, parseAiGrades } from '../src/lib/aiPrompt.ts';
import { partsOf, questionSchema } from '../src/lib/schema.ts';

const qs = [
  questionSchema.parse({
    id: '1-1', label: '設問1(1)', group: '〔調査〕について答えよ。', type: 'text', lines: 2, points: 4, refs: ['u1'],
    prompt: '下線①の目的を答えよ。', answer: '証拠を保全するため', keyPoints: ['保全'], scoring: { full: '要点を満たす', partial: '一部', partialPoints: 2, wrong: ['拡大防止'] },
    explanation: 'メモリの証拠。',
  }),
  questionSchema.parse({
    id: '1-2', label: '設問1(2)', type: 'blanks', points: 4, refs: ['blank-a'],
    blanks: [{ id: 'a', points: 2, answer: 'LSASS', accept: ['lsass.exe'] }, { id: 'b', points: 2, answer: '445' }],
  }),
  questionSchema.parse({
    id: '2', label: '設問2', type: 'text', lines: 1, points: 4, unordered: 2, pointsEach: 2, answers: ['根拠1', '根拠2'], answer: '根拠1／根拠2',
    keyPoints: ['k1', 'k2'], scoring: { partialPoints: 1 },
  }),
];
const info = { name: 'テスト 第1回 問1「t」', lead: 'tに関する次の記述を読んで，設問に答えよ。', timeLimit: 75, totalPoints: 12 };

describe('問題文をAI向けの文に直す', () => {
  it('部品を文字に置き換え，図はSVGを付け，コードブロックの中は触らない', () => {
    const mdx = [
      '## 〔概要〕',
      '<U n="1">電源を切らなかった</U>。空欄<Blank id="a" />。',
      '<Figure n="1" src="fig1.svg" title="構成" />',
      '<Log n="2" title="ログ">',
      '',
      '```xml',
      '<Task><U n="9">x</U></Task>',
      '```',
      '',
      '</Log>',
      '<TableTitle n="1">機器</TableTitle>',
      '<Note>注記　省略</Note>',
    ].join('\n');
    const t = mdxToPlain(mdx, (src) => (src === 'fig1.svg' ? '<svg>図</svg>' : undefined));
    expect(t).toContain('［下線①：電源を切らなかった］');
    expect(t).toContain('空欄［ a ］');
    expect(t).toContain('【図1　構成】');
    expect(t).toContain('```svg\n<svg>図</svg>\n```');
    expect(t).toContain('【図2　ログ】');
    expect(t).toContain('<Task><U n="9">x</U></Task>');
    expect(t).toContain('【表1　機器】');
    expect(t).toContain('注記　省略');
    expect(t).not.toContain('</Log>');
  });
});

describe('依頼文', () => {
  it('採点の依頼には，採点ID・私の解答・解答例・別解・採点基準が入る', () => {
    const p = buildPrompt({ mode: 'grade', info, bodyText: '本文', questions: qs, answers: { '1-1': 'メモリを残す', '1-2': { a: 'lsass' }, '2': ['', '国外'] } });
    expect(p).toContain('【採点ID: 1-1】（4点，△は2点）');
    expect(p).toContain('私の解答：メモリを残す');
    expect(p).toContain('【採点ID: 1-2#a】空欄 a　（2点，部分点なし）');
    expect(p).toContain('私の解答：lsass');
    expect(p).toContain('別解：lsass.exe');
    expect(p).toContain('【採点ID: 1-2#b】');
    expect(p).toMatch(/【採点ID: 1-2#b】[^\n]*\n私の解答：（未入力）/);
    expect(p).toContain('【採点ID: 2#2】2つ目　（2点，△は1点）');
    expect(p).toContain('私の解答：国外');
    expect(p).toContain('解答例（順不同）：(1) 根拠1　(2) 根拠2');
    expect(p).toContain('△の条件：一部');
    expect(p).toContain('よくある誤答（×）：拡大防止');
    expect(p).toContain('本文の該当箇所：下線①');
    expect(p).toContain('## 設問1　〔調査〕について答えよ。');
    expect(p).toContain('素点／12点');
  });
  it('復習モードは対象の設問だけ', () => {
    const p = buildPrompt({ mode: 'grade', info, bodyText: '本文', questions: qs, questionIds: ['2'], answers: {} });
    expect(p).not.toContain('【採点ID: 1-1】');
    expect(p).toContain('【採点ID: 2#1】');
    expect(p).toContain('素点／4点');
  });
  it('解説の依頼には採点IDや私の解答を入れない', () => {
    const p = buildPrompt({ mode: 'explain', info, bodyText: '本文', questions: qs });
    expect(p).not.toContain('採点ID');
    expect(p).not.toContain('私の解答');
    expect(p).toContain('解答例：証拠を保全するため');
    expect(p).toContain('参考（サイトの解説）：メモリの証拠。');
  });
});

describe('AIの採点結果を読み取る', () => {
  const parts = qs.flatMap((q) => partsOf(q));
  it('「ID: 印」の行を読み，表記ゆれも受け付ける', () => {
    const text = ['採点結果', '1-1: 〇', '1-2#a：×', '- 1-2#b: ○', '【採点ID: 2#1】 △', '2#2: X', '説明の行'].join('\n');
    const r = parseAiGrades(text, parts);
    expect(r.marks).toEqual({ '1-1': 'o', '1-2#a': 'x', '1-2#b': 'o', '2#1': 'd', '2#2': 'x' });
    expect(r.ignored).toEqual([]);
  });
  it('知らないIDや，部分点のない設問の△は取り込まない', () => {
    const r = parseAiGrades('9-9: ○\n1-2#a: △\n1-1: ○', parts);
    expect(r.marks).toEqual({ '1-1': 'o' });
    expect(r.ignored).toEqual(['9-9', '1-2#a']);
  });
});
