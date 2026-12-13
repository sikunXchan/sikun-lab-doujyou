// 自分のAI（Claude，ChatGPT など）に採点・解説してもらうための依頼文を作る。
// AIの返した採点結果（「2-5#b: △」の形）を読み取って，サイトの採点に反映する。
import { answerOfPart, type AnswerValue, type Mark } from './attempt.ts';
import { partsOf, type Part, type Question } from './schema.ts';

const CIRCLED = '①②③④⑤⑥⑦⑧⑨⑩⑪⑫⑬⑭⑮⑯⑰⑱⑲⑳';
const circled = (n: number) => CIRCLED[n - 1] ?? `(${n})`;

/**
 * body.mdx をAIに読ませる文に直す。部品は文字に置き換え，図はSVGのソースを付ける。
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

export interface PromptInfo {
  name: string; // 「セキュリティシナリオ 第1回 問1「ランサムウェア被害へのインシデント対応」」
  lead: string;
  timeLimit: number;
  totalPoints: number;
}

interface PromptInput {
  mode: 'grade' | 'explain';
  info: PromptInfo;
  bodyText: string; // mdxToPlain の結果
  questions: Question[];
  questionIds?: string[]; // 採点する設問（復習モードでは一部）
  answers?: Record<string, AnswerValue>;
}

const pt = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1));

function partBlock(q: Question, p: Part, mode: PromptInput['mode'], answers?: Record<string, AnswerValue>): string[] {
  const L: string[] = [];
  const name = p.label ? `${p.label}　` : '';
  const partial = p.partialPoints === null ? '部分点なし' : `△は${pt(p.partialPoints)}点`;
  L.push(mode === 'grade' ? `【採点ID: ${p.key}】${name}（${pt(p.points)}点，${partial}）` : `${p.label ? `■ ${p.label}（${pt(p.points)}点）` : ''}`);
  if (mode === 'grade') {
    const mine = answerOfPart(p, answers?.[q.id]).trim();
    L.push(`私の解答：${mine ? (p.kind === 'choice' ? choiceText(q, mine) : mine) : '（未入力）'}`);
  }
  if (!q.unordered) L.push(`解答例：${p.kind === 'choice' ? choiceText(q, p.answer) : p.answer}`);
  if (p.accept.length) L.push(`別解：${p.accept.join('，')}`);
  if (p.keyPoints.length) {
    L.push(q.unordered ? '採点の要点（1つの解答で，どれか1つを満たせば○）：' : '採点の要点：');
    for (const k of p.keyPoints) L.push(`- ${k}`);
  }
  const s = p.scoring;
  if (p.kind === 'text' && s) {
    if (s.full) L.push(`○の条件：${s.full}`);
    if (s.partial) L.push(`△の条件：${s.partial}`);
    if (s.wrong.length) L.push(`よくある誤答（×）：${s.wrong.join('／')}`);
  } else if (p.kind !== 'text') {
    L.push('採点基準：解答例か別解と同じ意味なら○（全角・半角，大文字・小文字などの表記の違いは問わない），それ以外は×。');
  }
  return L.filter((x) => x !== '');
}

const choiceText = (q: Question, id: string) => {
  const t = q.options?.find((o) => o.id === id)?.text;
  return t ? `${id}　${t}` : id;
};

export function buildPrompt(input: PromptInput): string {
  const { mode, info, questions } = input;
  const target = input.questionIds ? questions.filter((q) => input.questionIds!.includes(q.id)) : questions;
  const parts = target.flatMap((q) => partsOf(q));
  const max = target.reduce((s, q) => s + q.points, 0);
  const L: string[] = [];

  if (mode === 'grade') {
    L.push(
      'あなたは情報処理安全確保支援士試験 午後（科目B）の記述式問題の採点者です。',
      `次の問題に対する私の解答を，設問ごとの解答例・採点の要点・採点基準に沿って採点し，解説してください。`,
      '',
      '# 進め方',
      '1. 【採点ID】ごとに ○（満点）・△（部分点）・×（0点）を付ける。',
      '   - ○：採点の要点をすべて満たしている。言い回しは問わない。',
      '   - △：△の条件に当てはまる（方向性は正しいが要素が欠けている）。部分点なしの設問に△は付けない。',
      '   - ×：要点を満たさない，本文と矛盾する，問われていることと違う（理由を問われて対策を書くなど），一般論だけ。',
      '   - 順不同の設問は1つずつ採点する。同じ内容を2回書いた場合は1つ分だけ○にする。',
      '   - 迷ったら厳しめに採点する。',
      '2. 設問ごとに，判定の理由，足りない点，○になる書き方を，本文の記述を根拠に短く説明する。',
      `3. 最後に合計点（素点／${pt(max)}点と100点満点換算）と，弱点・次に復習すべきことを3つまで挙げる。`,
      '4. 一番最後に，次の形式の採点結果をコードブロックで出す（サイトに貼り付けて反映するため。IDはそのまま使い，すべてのIDについて1行ずつ書く）。',
      '',
      '```text',
      '採点結果',
      ...parts.slice(0, 2).map((p, i) => `${p.key}: ${i === 0 ? '○' : '△'}`),
      '…',
      '```',
    );
  } else {
    L.push(
      'あなたは情報処理安全確保支援士試験 午後（科目B）の講師です。',
      '次の問題について，設問ごとに，解答例がなぜそうなるのかを本文・図表の根拠を示しながら，わかりやすく解説してください。',
      '関連する知識（用語，攻撃手法，対策，本試験で狙われやすい点）も補ってください。そのあと，私の質問に答えてください。',
    );
  }

  L.push('', `# 問題：${info.name}`, `（制限時間 ${info.timeLimit}分，${pt(info.totalPoints)}点満点）`, '', info.lead, '', input.bodyText, '');
  L.push(mode === 'grade' ? '# 設問と私の解答' : '# 設問と解答例');

  let lastMajor = '';
  for (const q of target) {
    const major = q.id.split('-')[0];
    if (major !== lastMajor && q.group) L.push('', `## 設問${major}　${q.group}`);
    lastMajor = major;
    L.push('', `### ${q.label}（${pt(q.points)}点${q.unordered && q.pointsEach ? `，順不同で${q.unordered}つ，各${pt(q.pointsEach)}点` : ''}）`);
    if (q.prompt) L.push(q.prompt);
    if (q.options?.length) L.push(...q.options.map((o) => `${o.id}　${o.text}`));
    if (q.refs.length) L.push(`本文の該当箇所：${q.refs.map(refName).join('，')}`);
    if (q.unordered && q.answers) L.push(`解答例（順不同）：${q.answers.map((a, i) => `(${i + 1}) ${a}`).join('　')}`);
    const ps = partsOf(q);
    // 順不同を解説だけするときは，採点の要点を1回だけ出す
    for (const p of mode === 'explain' && q.unordered ? ps.slice(0, 1) : ps) {
      L.push('', ...partBlock(q, mode === 'explain' && q.unordered ? { ...p, label: '' } : p, mode, input.answers));
    }
    if (q.explanation) L.push('', `参考（サイトの解説）：${q.explanation.trim().replace(/\n+/g, ' ')}`);
  }
  return L.join('\n') + '\n';
}

/** AIの返した文から「2-5#b: △」の形の行を読み取る */
export function parseAiGrades(text: string, parts: Part[]): { marks: Record<string, Mark>; ignored: string[] } {
  const byKey = new Map(parts.map((p) => [p.key, p]));
  const marks: Record<string, Mark> = {};
  const ignored: string[] = [];
  const re = /^[\s*\-・]*【?(?:採点ID[:：]?\s*)?(\d+(?:-\d+)?(?:#[a-z0-9]+)?)】?\s*[:：]?\s*(○|〇|◯|△|▲|×|✕|✖|x|X)/;
  for (const line of text.normalize('NFC').split(/\r?\n/)) {
    const m = line.match(re);
    if (!m) continue;
    const p = byKey.get(m[1]);
    if (!p) {
      ignored.push(m[1]);
      continue;
    }
    const mark: Mark = '○〇◯'.includes(m[2]) ? 'o' : '△▲'.includes(m[2]) ? 'd' : 'x';
    if (mark === 'd' && p.partialPoints === null) {
      ignored.push(m[1]); // 部分点のない設問に△
      continue;
    }
    marks[p.key] = mark;
  }
  return { marks, ignored };
}
