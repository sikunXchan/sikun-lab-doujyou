import { describe, expect, it } from 'vitest';
import { fileURLToPath } from 'node:url';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { indexBody, validateAll, validateProblem, type ProblemFiles } from '../src/lib/validate.ts';

const base = (): ProblemFiles => ({
  dir: 'scenario/01/q1',
  seriesFolder: 'scenario',
  roundFolder: '01',
  qFolder: 'q1',
  meta: { id: 'r01-q1', round: 1, number: 1, title: 't', lead: 'tに関する次の記述を読んで，設問に答えよ。', tags: ['認証'], timeLimit: 75, totalPoints: 10 },
  questions: {
    id: 'r01-q1',
    questions: [
      { id: '1-1', label: '設問1(1)', group: 'g', type: 'text', lines: 2, points: 4, refs: ['u1'], answer: 'x', keyPoints: ['k'] },
      { id: '1-2', label: '設問1(2)', type: 'blanks', points: 6, refs: ['fig1'], blanks: [{ id: 'a', points: 6, answer: 'y' }] },
    ],
  },
  body: '本文<U n="1">下線</U>。<Blank id="a" /> <Figure n="1" src="fig1.svg" title="図" />',
  commentary: '## 全体の流れ\n<Figure n="A" src="commentary1.svg" title="流れ" />',
  figureFiles: ['fig1.svg', 'commentary1.svg'],
});

describe('問題データの検証', () => {
  it('同梱の問題データは誤りがない', () => {
    const r = validateAll(fileURLToPath(new URL('../content/series', import.meta.url)));
    expect(r.errors).toEqual([]);
  });
  it('正しいデータは通る', () => {
    expect(validateProblem(base()).errors).toEqual([]);
  });
  it('本文の部品を拾う', () => {
    const i = indexBody('<U n="1">x</U><Blank id="a" /><Log n="2" title="t"><TableTitle n="1">x</TableTitle>');
    expect(i.underlines).toEqual([1]);
    expect(i.blanks).toEqual(['a']);
    expect(i.figures.map((f) => f.n)).toEqual([2]);
    expect(i.tables).toEqual([1]);
  });
  it('配点の合計の誤り', () => {
    const p = base();
    (p.meta as { totalPoints: number }).totalPoints = 50;
    expect(validateProblem(p).errors.join()).toMatch(/配点の合計が 10 点/);
  });
  it('存在しない下線への参照', () => {
    const p = base();
    (p.questions as any).questions[0].refs = ['u2'];
    expect(validateProblem(p).errors.join()).toMatch(/refs の "u2" が本文にない/);
  });
  it('存在しない空欄', () => {
    const p = base();
    (p.questions as any).questions[1].blanks = [{ id: 'a', points: 3, answer: 'y' }, { id: 'b', points: 3, answer: 'z' }];
    expect(validateProblem(p).errors.join()).toMatch(/空欄 b が本文にない/);
  });
  it('答えさせていない空欄', () => {
    const p = base();
    p.body += '<Blank id="b" />';
    expect(validateProblem(p).errors.join()).toMatch(/空欄 b を答えさせる設問がない/);
  });
  it('下線の番号のずれ', () => {
    const p = base();
    p.body = p.body.replace('n="1">下線', 'n="2">下線');
    const e = validateProblem(p).errors.join();
    expect(e).toMatch(/下線の番号が1から順に/);
  });
  it('小問の番号のずれ', () => {
    const p = base();
    (p.questions as any).questions[1].id = '1-3';
    (p.questions as any).questions[1].label = '設問1(3)';
    expect(validateProblem(p).errors.join()).toMatch(/小問の番号がずれている/);
  });
  it('id と label の食い違い', () => {
    const p = base();
    (p.questions as any).questions[1].label = '設問2(1)';
    expect(validateProblem(p).errors.join()).toMatch(/label は "設問1\(2\)"/);
  });
  it('図のファイルがない', () => {
    const p = base();
    p.figureFiles = [];
    const e = validateProblem(p).errors.join();
    expect(e).toMatch(/図1 の src="fig1.svg" が figures\/ にない/);
    expect(e).toMatch(/commentary.mdx：図 src="commentary1.svg"/);
  });
  it('同じ空欄を2か所に置いてよい。字句の設問から refs で答えさせてもよい', () => {
    const p = base();
    p.body += '<Blank id="a" /><Blank id="b" />';
    (p.questions as any).questions[0] = { id: '1-1', label: '設問1(1)', group: 'g', type: 'word', points: 4, refs: ['u1', 'blank-b'], answer: 'w' };
    expect(validateProblem(p).errors).toEqual([]);
  });
  it('小問が1つだけなら "5-1" に label "設問5" でもよい', () => {
    const p = base();
    (p.questions as any).questions[1] = { ...(p.questions as any).questions[1], id: '2-1', label: '設問2' };
    expect(validateProblem(p).errors).toEqual([]);
  });
  it('空欄の配点の合計が設問の配点と合わない', () => {
    const p = base();
    (p.questions as any).questions[1].blanks[0].points = 5;
    expect(validateProblem(p).errors.join()).toMatch(/空欄の配点の合計 5 が points 6/);
  });
  it('順不同は answers の数と pointsEach を確かめる', () => {
    const p = base();
    Object.assign((p.questions as any).questions[0], { unordered: 2, answers: ['x'], pointsEach: 1 });
    const e = validateProblem(p).errors.join();
    expect(e).toMatch(/answers を2個書く/);
    expect(e).toMatch(/pointsEach × 個数/);
  });
  it('記述式に keyPoints がない', () => {
    const p = base();
    (p.questions as any).questions[0].keyPoints = [];
    expect(validateProblem(p).errors.join()).toMatch(/keyPoints を書く/);
  });
  it('meta の id・round がフォルダと合わない', () => {
    const p = base();
    Object.assign(p.meta as object, { id: 'r02-q1', round: 2 });
    const e = validateProblem(p).errors.join();
    expect(e).toMatch(/round: 2 がフォルダ名 01/);
    expect(e).toMatch(/id は "r01-q1" にする（いまは "r02-q1"）/);
  });
  it('読点「、」を見つける', () => {
    const p = base();
    p.body += 'これは、誤り';
    expect(validateProblem(p).errors.join()).toMatch(/読点「、」/);
  });
  it('選択式の答えが選択肢にない', () => {
    const p = base();
    (p.questions as any).questions[0] = {
      id: '1-1', label: '設問1(1)', type: 'choice', points: 4, refs: ['u1'], answer: 'オ',
      options: [{ id: 'ア', text: 'a' }],
    };
    expect(validateProblem(p).errors.join()).toMatch(/answer「オ」が options にない/);
  });
});

describe('シリーズのフォルダ', () => {
  const mk = (series: string) => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'series-'));
    const q = path.join(root, series, '01', 'q1');
    fs.mkdirSync(path.join(q, 'figures'), { recursive: true });
    const b = base();
    fs.writeFileSync(path.join(root, series, 'series.yaml'), 'title: テスト\n');
    fs.writeFileSync(path.join(root, series, '01', 'round.yaml'), 'round: 1\n');
    fs.writeFileSync(path.join(q, 'meta.yaml'), JSON.stringify(b.meta));
    fs.writeFileSync(path.join(q, 'questions.yaml'), JSON.stringify(b.questions));
    fs.writeFileSync(path.join(q, 'body.mdx'), b.body);
    fs.writeFileSync(path.join(q, 'commentary.mdx'), b.commentary);
    fs.writeFileSync(path.join(q, 'figures', 'fig1.svg'), '<svg/>');
    fs.writeFileSync(path.join(q, 'figures', 'commentary1.svg'), '<svg/>');
    return root;
  };
  it('正しいシリーズは通る', () => {
    expect(validateAll(mk('network')).errors).toEqual([]);
  });
  it('ページと重なる名前や大文字は使えない', () => {
    expect(validateAll(mk('history')).errors.join()).toMatch(/シリーズのフォルダ名/);
    expect(validateAll(mk('scoring')).errors.join()).toMatch(/シリーズのフォルダ名/);
    expect(validateAll(mk('Net')).errors.join()).toMatch(/シリーズのフォルダ名/);
  });
  it('commentary.mdx がないと誤り', () => {
    const root = mk('network');
    fs.rmSync(path.join(root, 'network', '01', 'q1', 'commentary.mdx'));
    expect(validateAll(root).errors.join()).toMatch(/commentary.mdx がない/);
  });
  it('series.yaml がないと誤り', () => {
    const root = mk('network');
    fs.rmSync(path.join(root, 'network', 'series.yaml'));
    expect(validateAll(root).errors.join()).toMatch(/series.yaml がない/);
  });
});
