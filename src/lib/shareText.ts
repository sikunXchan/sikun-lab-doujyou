// 問題と解答を1つのテキストにまとめる（共有・コピー・ファイル保存用。AIに貼り付けて質問するときなど）。
import { answerOfPart, type AnswerValue } from './attempt.ts';
import { partsOf, type Part, type Question } from './schema.ts';

const CIRCLED = '①②③④⑤⑥⑦⑧⑨⑩⑪⑫⑬⑭⑮⑯⑰⑱⑲⑳';
const circled = (n: number) => CIRCLED[n - 1] ?? `(${n})`;

/**
 * body.mdx を文字だけの文に直す。部品は文字に置き換え，図はSVGのソースを付ける。
 * コードブロック（ログ）の中はそのまま残す。
 */
export function mdxToPlain(mdx: string, svgOf: (src: string) => string | undefined = () => undefined): string {
  const attr = (attrs: string, name: string) => attrs.match(new RegExp(`\\b${name}="([^"]*)"`))?.[1] ?? '';
  const outside = (s: string) =>
    s
      .replace(/<U\s+n="(\d+)"\s*>([\s\S]*?)<\/U>/g, (_, n, t) => `［下線${circled(Number(n))}：${t}］`)
      .replace(/<Blank\s+id="([a-z])"\s*\/>/g, '［ $1 ］')
      .replace(/<Figure\b([^>]*?)\/>/g, (_, a) => {
        const svg = svgOf(attr(a, 'src'));
        const head = `【図${attr(a, 'n')}　${attr(a, 'title')}】`;
        return svg ? `${head}\n（図はSVGで示す）\n\n\`\`\`svg\n${svg.trim()}\n\`\`\`` : `${head}（図は省略）`;
      })
      .replace(/<Log\b([^>]*)>/g, (_, a) => `【図${attr(a, 'n')}　${attr(a, 'title')}】`)
      .replace(/<\/Log>/g, '')
      .replace(/<TableTitle\s+n="(\d+)"\s*>([\s\S]*?)<\/TableTitle>/g, '【表$1　$2】')
      .replace(/<Note>([\s\S]*?)<\/Note>/g, '$1');
  return mdx
    .split(/(```[\s\S]*?```)/g)
    .map((chunk, i) => (i % 2 === 1 ? chunk : outside(chunk)))
    .join('')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/** refs（u1，blank-a，fig2，table1）を「下線①」などに */
export function refName(r: string): string {
  if (/^u\d+$/.test(r)) return `下線${circled(Number(r.slice(1)))}`;
  if (r.startsWith('blank-')) return `空欄${r.slice(6)}`;
  if (r.startsWith('fig')) return `図${r.slice(3)}`;
  if (r.startsWith('table')) return `表${r.slice(5)}`;
  return r;
}

export interface ProblemInfo {
  name: string; // 「セキュリティシナリオ 第1回 問1「ランサムウェア被害へのインシデント対応」」
  lead: string;
  timeLimit: number;
  totalPoints: number;
  url?: string; // 問題のページ
}

interface Input {
  info: ProblemInfo;
  bodyText: string; // mdxToPlain の結果
  questions: Question[];
  questionIds?: string[]; // 解いた設問（復習モードでは一部）
  answers?: Record<string, AnswerValue>; // 自分の解答（あれば入れる）
  marks?: Record<string, string>; // 自分の採点（採点の単位ごとに ○△×）
}

const pt = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1));
const choiceText = (q: Question, id: string) => {
  const t = q.options?.find((o) => o.id === id)?.text;
  return t ? `${id}　${t}` : id;
};

function partBlock(q: Question, p: Part, input: Input): string[] {
  const L: string[] = [];
  if (p.label) L.push(`■ ${p.label}（${pt(p.points)}点）`);
  if (input.answers) {
    const mine = answerOfPart(p, input.answers[q.id]).trim();
    const mark = input.marks?.[p.key];
    L.push(`自分の解答：${mine ? (p.kind === 'choice' ? choiceText(q, mine) : mine) : '（未入力）'}${mark ? `　［自己採点 ${mark}］` : ''}`);
  }
  if (!q.unordered) L.push(`解答例：${p.kind === 'choice' ? choiceText(q, p.answer) : p.answer}`);
  if (p.accept.length) L.push(`別解：${p.accept.join('，')}`);
  return L;
}

function criteria(q: Question, p: Part): string[] {
  const L: string[] = [];
  if (p.keyPoints.length) {
    L.push(q.unordered ? '採点の要点（1つの解答で，どれか1つを満たせば○）：' : '採点の要点：');
    for (const k of p.keyPoints) L.push(`- ${k}`);
  }
  const s = p.scoring;
  if (p.kind === 'text' && s) {
    if (s.full) L.push(`○の条件：${s.full}（${pt(p.points)}点）`);
    if (s.partial && p.partialPoints !== null) L.push(`△の条件：${s.partial}（${pt(p.partialPoints)}点）`);
    if (s.wrong.length) L.push(`よくある誤答（×）：${s.wrong.join('／')}`);
  }
  return L;
}

/** 問題文・設問・（自分の解答）・解答例・採点基準・解説をまとめた文 */
export function buildProblemText(input: Input): string {
  const { info, questions } = input;
  const target = input.questionIds ? questions.filter((q) => input.questionIds!.includes(q.id)) : questions;
  const L: string[] = [];
  L.push(`# ${info.name}`, `（しくん道場，制限時間 ${info.timeLimit}分，${pt(info.totalPoints)}点満点）`);
  if (info.url) L.push(info.url);
  L.push('', '## 問題文', '', info.lead, '', input.bodyText, '', input.answers ? '## 設問・自分の解答・解答例' : '## 設問と解答例');

  let lastMajor = '';
  for (const q of target) {
    const major = q.id.split('-')[0];
    if (major !== lastMajor && q.group) L.push('', `### 設問${major}　${q.group}`);
    lastMajor = major;
    L.push('', `#### ${q.label}（${pt(q.points)}点${q.unordered && q.pointsEach ? `，順不同で${q.unordered}つ，各${pt(q.pointsEach)}点` : ''}）`);
    if (q.prompt) L.push(q.prompt);
    if (q.options?.length) L.push(...q.options.map((o) => `${o.id}　${o.text}`));
    if (q.refs.length) L.push(`本文の該当箇所：${q.refs.map(refName).join('，')}`);
    if (q.unordered && q.answers) L.push(`解答例（順不同）：${q.answers.map((a, i) => `(${i + 1}) ${a}`).join('　')}`);
    const ps = partsOf(q);
    for (const p of ps) L.push(...partBlock(q, q.unordered && !input.answers ? { ...p, label: '' } : p, input));
    // 採点基準は，順不同なら共通なので1回だけ
    for (const p of q.unordered ? ps.slice(0, 1) : ps) {
      const c = criteria(q, p);
      if (c.length) L.push(...(ps.length > 1 && !q.unordered ? [`（${p.label}の採点基準）`] : []), ...c);
    }
    if (q.explanation) L.push(`解説：${q.explanation.trim().replace(/\n+/g, ' ')}`);
  }
  return L.join('\n') + '\n';
}
