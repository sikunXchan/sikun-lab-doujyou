// ビルド時に問題データをまとめて読む（ページから使う）
import { getCollection, getEntry } from 'astro:content';
import { mdxToPlain, type ProblemInfo } from './shareText.ts';
import type { Meta, Question, Round, Series } from './schema.ts';

export interface Problem {
  id: string; // "scenario/01/q1"
  series: string; // "scenario"
  seriesTitle: string;
  round: string; // "01"
  q: string; // "q1"
  roundNumber: number;
  roundTitle: string;
  meta: Meta;
  questions: Question[];
  href: string;
}

export interface SeriesInfo extends Series {
  id: string; // フォルダ名
}

export async function loadSeries(): Promise<SeriesInfo[]> {
  return (await getCollection('series'))
    .map((s) => ({ id: s.id, ...(s.data as Series) }))
    .sort((a, b) => a.order - b.order || a.id.localeCompare(b.id));
}

export async function loadProblems(): Promise<Problem[]> {
  const series = new Map((await loadSeries()).map((s, i) => [s.id, { ...s, rank: i }]));
  const rounds = new Map((await getCollection('rounds')).map((r) => [r.id, r.data as Round]));
  const sets = new Map((await getCollection('questionSets')).map((s) => [s.id, s.data.questions]));
  const metas = await getCollection('metas');
  const base = import.meta.env.BASE_URL.replace(/\/?$/, '/');
  return metas
    .map((m) => {
      const [seriesId, round, q] = m.id.split('/');
      const r = rounds.get(`${seriesId}/${round}`);
      return {
        id: m.id,
        series: seriesId,
        seriesTitle: series.get(seriesId)?.title ?? seriesId,
        seriesRank: series.get(seriesId)?.rank ?? 999,
        round,
        q,
        roundNumber: r?.round ?? Number(round),
        roundTitle: r?.title ?? `第${Number(round)}回`,
        meta: m.data,
        questions: sets.get(m.id) ?? [],
        href: `${base}${seriesId}/${round}/${q}/`,
      };
    })
    .sort((a, b) => a.seriesRank - b.seriesRank || a.roundNumber - b.roundNumber || a.meta.number - b.meta.number)
    .map(({ seriesRank: _, ...p }) => p);
}

export function withBase(path: string): string {
  const base = import.meta.env.BASE_URL.replace(/\/?$/, '/');
  return base + path.replace(/^\//, '');
}

/** 問の表示名「第1回 問1」 */
export function shortName(p: Problem): string {
  return `${p.roundTitle} 問${p.meta.number}`;
}

/** 共有するときの文（このあとに問題のURLが付く） */
export function shareTextOf(p: Problem): string {
  return `しくん道場｜${p.seriesTitle} ${shortName(p)}「${p.meta.title}」`;
}

/** 下線・空欄 → それを参照する最初の設問 */
export function refTargets(questions: Question[]): Record<string, { id: string; label: string }> {
  const map: Record<string, { id: string; label: string }> = {};
  for (const q of questions) {
    const refs = [...q.refs, ...(q.blanks ?? []).map((b) => `blank-${b.id}`)];
    for (const r of refs) if (!map[r]) map[r] = { id: q.id, label: q.label };
  }
  return map;
}

/** figures/ のSVGを文字列で（本文の図と解説図をページに直接埋め込む） */
const svgs = import.meta.glob('/content/series/*/*/*/figures/*.svg', { query: '?raw', import: 'default', eager: true }) as Record<
  string,
  string
>;
export function figureSvg(problemId: string, file: string): string | undefined {
  return svgs[`/content/series/${problemId}/figures/${file}`];
}

/** 問題と解答をテキストで共有するときの材料（問題文はビルド時に文字へ直す） */
export async function textInputs(p: Problem): Promise<{ info: ProblemInfo; bodyText: string; fileName: string }> {
  const entry = await getEntry('bodies', p.id);
  const bodyText = mdxToPlain(entry?.body ?? '', (src) => figureSvg(p.id, src));
  return {
    info: {
      name: `${p.seriesTitle} ${shortName(p)}「${p.meta.title}」`,
      lead: p.meta.lead,
      timeLimit: p.meta.timeLimit,
      totalPoints: p.meta.totalPoints,
      url: p.href, // ページでサイトのURLを付けて絶対URLにする
    },
    bodyText,
    fileName: `shikun-dojo-${p.series}-${p.round}-${p.q}`, // 日本語のファイル名は端末によって落ちるので英数字
  };
}
