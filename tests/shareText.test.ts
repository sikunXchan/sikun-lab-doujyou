import { describe, expect, it } from 'vitest';
import { buildProblemText, mdxToPlain } from '../src/lib/shareText.ts';
import { questionSchema } from '../src/lib/schema.ts';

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
const info = { name: 'テスト 第1回 問1「t」', lead: 'tに関する次の記述を読んで，設問に答えよ。', timeLimit: 75, totalPoints: 12, url: 'https://example.com/scenario/01/q1/' };

describe('問題文を文字だけの文に直す', () => {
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

describe('問題と解答のテキスト', () => {
  it('自分の解答と自己採点，解答例・別解・採点基準・解説が入る', () => {
    const t = buildProblemText({
      info, bodyText: '本文', questions: qs,
      answers: { '1-1': 'メモリを残す', '1-2': { a: 'lsass' }, '2': ['', '国外'] },
      marks: { '1-1': '△', '1-2#a': '○' },
    });
    expect(t).toContain('# テスト 第1回 問1「t」');
    expect(t).toContain('https://example.com/scenario/01/q1/');
    expect(t).toContain('## 問題文\n\ntに関する次の記述を読んで，設問に答えよ。\n\n本文');
    expect(t).toContain('### 設問1　〔調査〕について答えよ。');
    expect(t).toContain('#### 設問1(1)（4点）');
    expect(t).toContain('自分の解答：メモリを残す　［自己採点 △］');
    expect(t).toContain('解答例：証拠を保全するため');
    expect(t).toContain('■ 空欄 a（2点）\n自分の解答：lsass　［自己採点 ○］\n解答例：LSASS\n別解：lsass.exe');
    expect(t).toMatch(/■ 空欄 b（2点）\n自分の解答：（未入力）/);
    expect(t).toContain('■ 2つ目（2点）\n自分の解答：国外');
    expect(t).toContain('解答例（順不同）：(1) 根拠1　(2) 根拠2');
    expect(t).toContain('△の条件：一部（2点）');
    expect(t).toContain('よくある誤答（×）：拡大防止');
    expect(t).toContain('本文の該当箇所：下線①');
    expect(t).toContain('解説：メモリの証拠。');
    expect(t).not.toContain('採点ID');
  });
  it('解いた設問だけにできる（復習モード）', () => {
    const t = buildProblemText({ info, bodyText: '本文', questions: qs, questionIds: ['2'], answers: {} });
    expect(t).not.toContain('設問1(1)');
    expect(t).toContain('#### 設問2（4点，順不同で2つ，各2点）');
  });
  it('解答例だけのときは自分の解答を入れない', () => {
    const t = buildProblemText({ info, bodyText: '本文', questions: qs });
    expect(t).toContain('## 設問と解答例');
    expect(t).not.toContain('自分の解答');
    expect(t).toContain('解答例：LSASS');
    expect(t.match(/採点の要点（1つの解答で/g)).toHaveLength(1);
  });
});
