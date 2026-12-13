// 問題データのファイルをまたいだ検証。ビルド時（astro.config の統合）とテストから呼ぶ。
// 1ファイルの形式は schema.ts の zod で検証し，ここでは番号のずれ・参照切れ・配点の合計などを見る。
import fs from 'node:fs';
import path from 'node:path';
import YAML from 'yaml';
import { metaSchema, questionSetSchema, roundSchema, seriesSchema, type Meta, type QuestionSet } from './schema.ts';

export interface BodyIndex {
  underlines: number[]; // 文書順
  blanks: string[]; // 文書順
  figures: { n: number; kind: 'Figure' | 'Log'; src?: string }[];
  tables: number[];
}

/** body.mdx の本文から部品を拾う（MDXを実行せずに正規表現で読む） */
export function indexBody(mdx: string): BodyIndex {
  const idx: BodyIndex = { underlines: [], blanks: [], figures: [], tables: [] };
  const re = /<(U|Blank|Figure|Log|TableTitle)\b([^>]*)>/g;
  const text = mdx.replace(/```[\s\S]*?```/g, ''); // コードブロックの中は数えない
  for (const m of text.matchAll(re)) {
    const [, tag, attrs] = m;
    const attr = (name: string) => attrs.match(new RegExp(`\\b${name}="([^"]*)"`))?.[1];
    if (tag === 'U') idx.underlines.push(Number(attr('n')));
    else if (tag === 'Blank') idx.blanks.push(attr('id') ?? '');
    else if (tag === 'Figure' || tag === 'Log') idx.figures.push({ n: Number(attr('n')), kind: tag, src: attr('src') });
    else if (tag === 'TableTitle') idx.tables.push(Number(attr('n')));
  }
  return idx;
}

export interface ProblemFiles {
  dir: string; // 例 "scenario/01/q1"
  seriesFolder: string; // "scenario"
  roundFolder: string; // "01"
  qFolder: string; // "q1"
  meta: unknown;
  questions: unknown;
  body: string;
  commentary: string; // commentary.mdx（全体の解説）
  figureFiles: string[];
}

export interface ValidationResult {
  errors: string[];
  warnings: string[];
}

const isSeq = (ns: number[]) => ns.every((n, i) => n === i + 1);

function zodMessages(prefix: string, error: { issues: { path: PropertyKey[]; message: string }[] }) {
  return error.issues.map((i) => `${prefix}${i.path.length ? ` [${i.path.join('.')}]` : ''}：${i.message}`);
}

export function validateProblem(p: ProblemFiles): ValidationResult & { meta?: Meta; set?: QuestionSet } {
  const errors: string[] = [];
  const warnings: string[] = [];
  const at = (file: string) => `content/series/${p.dir}/${file}`;

  const metaR = metaSchema.safeParse(p.meta);
  const setR = questionSetSchema.safeParse(p.questions);
  if (!metaR.success) errors.push(...zodMessages(at('meta.yaml'), metaR.error));
  if (!setR.success) errors.push(...zodMessages(at('questions.yaml'), setR.error));
  if (!metaR.success || !setR.success) return { errors, warnings };
  const meta = metaR.data;
  const set = setR.data;
  const qs = set.questions;

  // フォルダ名との対応
  const qNum = Number(p.qFolder.replace(/^q/, ''));
  if (!/^q\d+$/.test(p.qFolder)) errors.push(`${at('')}：問のフォルダ名は q1, q2 … にする`);
  if (meta.number !== qNum) errors.push(`${at('meta.yaml')}：number: ${meta.number} がフォルダ名 ${p.qFolder} と合わない`);
  if (meta.round !== Number(p.roundFolder)) errors.push(`${at('meta.yaml')}：round: ${meta.round} がフォルダ名 ${p.roundFolder} と合わない`);
  const expectedId = `r${p.roundFolder}-q${qNum}`;
  if (meta.id !== expectedId) errors.push(`${at('meta.yaml')}：id は "${expectedId}" にする（いまは "${meta.id}"）`);
  if (set.id !== expectedId) errors.push(`${at('questions.yaml')}：id は "${expectedId}" にする（いまは "${set.id}"）`);
  if (set.totalPoints !== undefined && set.totalPoints !== meta.totalPoints)
    errors.push(`${at('questions.yaml')}：totalPoints が meta.yaml と違う`);

  // 全体の解説の図
  for (const f of indexBody(p.commentary).figures) {
    if (f.kind === 'Figure' && (!f.src || !p.figureFiles.includes(f.src)))
      errors.push(`${at('commentary.mdx')}：図 src="${f.src}" が figures/ にない`);
  }

  // 本文の番号
  const body = indexBody(p.body);
  if (!isSeq(body.underlines)) errors.push(`${at('body.mdx')}：下線の番号が1から順に並んでいない（${body.underlines.join(', ')}）`);
  // 同じ空欄を2か所に置いてよい。初めて出る順に a, b, c … になっていればよい
  const blankIds = [...new Set(body.blanks)];
  const blankOrder = blankIds.map((b) => b.charCodeAt(0) - 96);
  if (!isSeq(blankOrder)) errors.push(`${at('body.mdx')}：空欄が a から順に並んでいない（${blankIds.join(', ')}）`);
  const figNs = body.figures.map((f) => f.n);
  if (!isSeq(figNs)) errors.push(`${at('body.mdx')}：図の番号（Figure と Log の通し番号）が1から順に並んでいない（${figNs.join(', ')}）`);
  if (!isSeq(body.tables)) errors.push(`${at('body.mdx')}：表の番号が1から順に並んでいない（${body.tables.join(', ')}）`);
  for (const f of body.figures) {
    if (f.kind === 'Figure' && (!f.src || !p.figureFiles.includes(f.src)))
      errors.push(`${at('body.mdx')}：図${f.n} の src="${f.src}" が figures/ にない`);
  }

  // 参照できる名前
  const refNames = new Set<string>([
    ...body.underlines.map((n) => `u${n}`),
    ...blankIds.map((b) => `blank-${b}`),
    ...figNs.map((n) => `fig${n}`),
    ...body.tables.map((n) => `table${n}`),
  ]);

  // 設問の番号
  const seen = new Set<string>();
  let prevMajor = 0;
  let prevMinor = 0;
  for (const q of qs) {
    const where = `${at('questions.yaml')} ${q.label}`;
    if (seen.has(q.id)) errors.push(`${where}：id "${q.id}" が重複している`);
    seen.add(q.id);
    const [majorS, minorS] = q.id.split('-');
    const major = Number(majorS);
    const minor = minorS === undefined ? 0 : Number(minorS);
    const expectLabel = minorS === undefined ? `設問${major}` : `設問${major}(${minor})`;
    // 小問が1つだけの設問は "5-1" でも label "設問5" でよい
    const onlyChild = minor === 1 && qs.filter((x) => x.id.split('-')[0] === majorS).length === 1;
    if (q.label !== expectLabel && !(onlyChild && q.label === `設問${major}`))
      errors.push(`${where}：id "${q.id}" なら label は "${expectLabel}" にする`);
    if (major === prevMajor) {
      if (prevMinor === 0 || minor !== prevMinor + 1)
        errors.push(`${where}：小問の番号がずれている（前が ${prevMinor ? `${prevMajor}-${prevMinor}` : prevMajor}）`);
    } else if (major === prevMajor + 1) {
      if (minor > 1) errors.push(`${where}：設問${major} の最初の小問は (1) にする`);
      if (minor === 1 && !q.group && q.label !== `設問${major}`) warnings.push(`${where}：設問${major} の最初の小問に group（「〔…〕について答えよ。」）がない`);
    } else {
      errors.push(`${where}：設問の番号がずれている（前が 設問${prevMajor}）`);
    }
    prevMajor = major;
    prevMinor = minor;

    for (const r of q.refs) {
      if (!refNames.has(r)) errors.push(`${where}：refs の "${r}" が本文にない`);
    }
    if (q.explanationFigure && !p.figureFiles.includes(q.explanationFigure))
      errors.push(`${where}：explanationFigure "${q.explanationFigure}" が figures/ にない`);
  }

  // 空欄：本文の空欄と設問の対応
  const blankOwner = new Map<string, string>();
  for (const q of qs) {
    for (const b of q.blanks ?? []) {
      if (!body.blanks.includes(b.id)) errors.push(`${at('questions.yaml')} ${q.label}：空欄 ${b.id} が本文にない`);
      if (blankOwner.has(b.id)) errors.push(`${at('questions.yaml')} ${q.label}：空欄 ${b.id} は ${blankOwner.get(b.id)} でも答えさせている`);
      blankOwner.set(b.id, q.label);
    }
  }
  // 空欄1つだけを字句で答えさせる設問は，type: word に refs: ["blank-a"] でもよい
  for (const b of blankIds) {
    const owned = blankOwner.has(b) || qs.some((q) => q.type !== 'blanks' && q.refs.includes(`blank-${b}`));
    if (!owned) errors.push(`${at('body.mdx')}：空欄 ${b} を答えさせる設問がない（blanks に入れるか，refs に blank-${b} を書く）`);
  }
  // 下線：どの設問からも参照されていないもの
  for (const n of body.underlines) {
    if (!qs.some((q) => q.refs.includes(`u${n}`))) warnings.push(`${at('body.mdx')}：下線${n} を参照する設問がない`);
  }

  // 配点
  const sum = qs.reduce((s, q) => s + q.points, 0);
  if (Math.abs(sum - meta.totalPoints) > 1e-9)
    errors.push(`${at('questions.yaml')}：配点の合計が ${sum} 点で，meta.yaml の totalPoints（${meta.totalPoints}点）と合わない`);

  // 句読点（問題冊子に合わせて「，」「。」）
  const textOf = JSON.stringify(p.questions) + p.body + p.commentary + JSON.stringify(p.meta);
  const commaCount = (textOf.match(/、/g) ?? []).length;
  if (commaCount) errors.push(`${at('')}：読点「、」が${commaCount}か所ある。「，」にそろえる`);

  return { errors, warnings, meta, set };
}

const readYaml = (file: string) => YAML.parse(fs.readFileSync(file, 'utf8'));

/** シリーズのフォルダ名。URLの1段目になるので，ほかのページと重ならない英小文字にする */
export const SERIES_NAME = /^[a-z][a-z0-9-]*$/;
const RESERVED = new Set(['history', 'r', '_astro', 'scoring']);

/** content/series 以下をすべて読む */
export function readAllProblems(seriesRoot: string): { problems: ProblemFiles[]; errors: string[] } {
  const problems: ProblemFiles[] = [];
  const errors: string[] = [];
  if (!fs.existsSync(seriesRoot)) return { problems, errors: [`${seriesRoot} がない`] };
  const isDir = (p: string) => fs.statSync(p).isDirectory();
  for (const seriesFolder of fs.readdirSync(seriesRoot).sort()) {
    const seriesPath = path.join(seriesRoot, seriesFolder);
    if (!isDir(seriesPath)) continue;
    const sAt = `content/series/${seriesFolder}`;
    if (!SERIES_NAME.test(seriesFolder) || RESERVED.has(seriesFolder))
      errors.push(`${sAt}：シリーズのフォルダ名は英小文字・数字・ハイフンにする（history，r，scoring は使えない）`);
    const seriesFile = path.join(seriesPath, 'series.yaml');
    if (!fs.existsSync(seriesFile)) errors.push(`${sAt}/series.yaml がない`);
    else {
      const s = seriesSchema.safeParse(readYaml(seriesFile));
      if (!s.success) errors.push(...zodMessages(`${sAt}/series.yaml`, s.error));
    }

    for (const roundFolder of fs.readdirSync(seriesPath).sort()) {
      const roundPath = path.join(seriesPath, roundFolder);
      if (!isDir(roundPath)) continue;
      const rAt = `${sAt}/${roundFolder}`;
      if (!/^\d{2}$/.test(roundFolder)) errors.push(`${rAt}：回のフォルダ名は 01, 02 … にする`);
      const roundFile = path.join(roundPath, 'round.yaml');
      if (!fs.existsSync(roundFile)) {
        errors.push(`${rAt}/round.yaml がない`);
        continue;
      }
      const r = roundSchema.safeParse(readYaml(roundFile));
      if (!r.success) errors.push(...zodMessages(`${rAt}/round.yaml`, r.error));
      else if (r.data.round !== Number(roundFolder)) errors.push(`${rAt}/round.yaml：round: ${r.data.round} がフォルダ名と合わない`);

      for (const qFolder of fs.readdirSync(roundPath).sort()) {
        const qPath = path.join(roundPath, qFolder);
        if (!isDir(qPath)) continue;
        const need = ['meta.yaml', 'questions.yaml', 'body.mdx', 'commentary.mdx'];
        const missing = need.filter((f) => !fs.existsSync(path.join(qPath, f)));
        if (missing.length) {
          errors.push(`${rAt}/${qFolder}：${missing.join('，')} がない`);
          continue;
        }
        const figDir = path.join(qPath, 'figures');
        try {
          problems.push({
            dir: `${seriesFolder}/${roundFolder}/${qFolder}`,
            seriesFolder,
            roundFolder,
            qFolder,
            meta: readYaml(path.join(qPath, 'meta.yaml')),
            questions: readYaml(path.join(qPath, 'questions.yaml')),
            body: fs.readFileSync(path.join(qPath, 'body.mdx'), 'utf8'),
            commentary: fs.readFileSync(path.join(qPath, 'commentary.mdx'), 'utf8'),
            figureFiles: fs.existsSync(figDir) ? fs.readdirSync(figDir) : [],
          });
        } catch (e) {
          errors.push(`${rAt}/${qFolder}：YAMLを読めない（${(e as Error).message}）`);
        }
      }
    }
  }
  return { problems, errors };
}

export function validateAll(seriesRoot: string): ValidationResult {
  const { problems, errors } = readAllProblems(seriesRoot);
  const warnings: string[] = [];
  for (const p of problems) {
    const r = validateProblem(p);
    errors.push(...r.errors);
    warnings.push(...r.warnings);
  }
  return { errors, warnings };
}
