// ビルド時に問題データをまとめて読む（ページから使う）
import { getCollection } from 'astro:content';
import type { Meta, Question, Round } from './schema.ts';

export interface Problem {
  id: string; // "01/q1"
  round: string; // "01"
  q: string; // "q1"
  roundNumber: number;
  roundTitle: string;
  meta: Meta;
  questions: Question[];
  href: string;
}

export async function loadProblems(): Promise<Problem[]> {
  const rounds = new Map((await getCollection('rounds')).map((r) => [r.id, r.data as Round]));
  const sets = new Map((await getCollection('questionSets')).map((s) => [s.id, s.data.questions]));
  const metas = await getCollection('metas');
  const base = import.meta.env.BASE_URL.replace(/\/?$/, '/');
  return metas
    .map((m) => {
      const [round, q] = m.id.split('/');
      const r = rounds.get(round);
      return {
        id: m.id,
        round,
        q,
        roundNumber: r?.number ?? Number(round),
        roundTitle: r?.title ?? `第${Number(round)}回`,
        meta: m.data,
        questions: sets.get(m.id) ?? [],
        href: `${base}r/${round}/${q}/`,
      };
    })
    .sort((a, b) => a.roundNumber - b.roundNumber || a.meta.number - b.meta.number);
}

export function withBase(path: string): string {
  const base = import.meta.env.BASE_URL.replace(/\/?$/, '/');
  return base + path.replace(/^\//, '');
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
const svgs = import.meta.glob('/content/rounds/*/*/figures/*.svg', { query: '?raw', import: 'default', eager: true }) as Record<
  string,
  string
>;
export function figureSvg(problemId: string, file: string): string | undefined {
  return svgs[`/content/rounds/${problemId}/figures/${file}`];
}
