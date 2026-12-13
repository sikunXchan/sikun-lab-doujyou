// 問題一覧（シリーズごとの表）。状態と最高点はブラウザ内の記録から出す
import { useEffect, useState } from 'preact/hooks';
import { rateClass, summarize, type Attempt } from '../../lib/attempt.ts';
import type { Question } from '../../lib/schema.ts';
import { getSettings, listAttempts, updateSettings } from '../../lib/storage.ts';
import { shouldRemindExport } from '../../lib/backup.ts';

export interface Row {
  id: string;
  roundTitle: string;
  number: number;
  title: string;
  tags: string[];
  minutes: number;
  count: number;
  href: string;
  questions: Question[];
}

export interface Group {
  id: string; // シリーズのフォルダ名
  title: string;
  lead?: string;
  rows: Row[];
}

interface Status {
  kind: 'none' | 'graded' | 'submitted';
  best?: number;
  lastDate?: number;
}

const fmtDate = (t: number) => {
  const d = new Date(t);
  return `${d.getFullYear()}/${d.getMonth() + 1}/${d.getDate()}`;
};

function statusOf(row: Row, attempts: Attempt[]): Status {
  const mine = attempts.filter((a) => a.problemId === row.id);
  const submitted = mine.filter((a) => a.status === 'submitted');
  const graded = submitted.filter((a) => a.mode === 'normal' && summarize(row.questions, a).complete);
  const lastDate = submitted.length ? Math.max(...submitted.map((a) => a.submittedAt ?? a.createdAt)) : undefined;
  if (graded.length) return { kind: 'graded', best: Math.max(...graded.map((a) => summarize(row.questions, a).scaled)), lastDate };
  if (submitted.length) return { kind: 'submitted', lastDate };
  return { kind: 'none' };
}

export default function ProblemTable(props: { groups: Group[]; historyHref: string }) {
  const [attempts, setAttempts] = useState<Attempt[] | null>(null);
  const [remind, setRemind] = useState(false);

  useEffect(() => {
    (async () => {
      const list = await listAttempts();
      setAttempts(list);
      const s = await getSettings();
      const r = shouldRemindExport(s, list);
      if (r.remind) {
        setRemind(true);
        await updateSettings({ exportReminderShownFor: r.base });
      }
    })();
  }, []);

  return (
    <>
      {remind && (
        <p class="notice" role="status">
          最後に記録を書き出してから30日が過ぎました。端末の保存データが消えたときに備えて，<a href={props.historyHref}>履歴</a>の「記録を書き出す」で控えを取ってください。
        </p>
      )}
      {props.groups.map((g) => (
        <SeriesSection key={g.id} group={g} attempts={attempts} />
      ))}
    </>
  );
}

function SeriesSection({ group, attempts }: { group: Group; attempts: Attempt[] | null }) {
  const [tag, setTag] = useState<string>('');
  // よく出るテーマから順に並べる（同じ数なら出てきた順）
  const freq = new Map<string, number>();
  for (const t of group.rows.flatMap((r) => r.tags)) freq.set(t, (freq.get(t) ?? 0) + 1);
  const tags = [...freq.keys()].sort((a, b) => freq.get(b)! - freq.get(a)!);
  const rows = tag ? group.rows.filter((r) => r.tags.includes(tag)) : group.rows;
  const headId = `series-${group.id}`;

  return (
    <section class="series" aria-labelledby={headId}>
      <h2 class="series-title" id={headId}>
        {group.title}
        <span class="series-count">{group.rows.length}問</span>
      </h2>
      {group.lead && <p class="series-lead">{group.lead}</p>}
      {group.rows.length === 0 ? (
        <p class="muted">問題を準備中です。</p>
      ) : (
        <>
          {tags.length > 1 && (
            <details class="filter-box">
              <summary>
                テーマで絞り込む
                {tag ? <span class="filter-current">：{tag}（{rows.length}問）</span> : <span class="muted">（{tags.length}）</span>}
              </summary>
              <div class="filter" role="group" aria-label={`${group.title}をテーマで絞り込む`}>
                <button type="button" class="btn" aria-pressed={tag === ''} onClick={() => setTag('')}>
                  すべて
                </button>
                {tags.map((t) => (
                  <button type="button" class="btn" key={t} aria-pressed={tag === t} onClick={() => setTag(t === tag ? '' : t)}>
                    {t}
                    {freq.get(t)! > 1 && <span class="filter-n num">{freq.get(t)}</span>}
                  </button>
                ))}
              </div>
            </details>
          )}
          <div class="table-scroll">
            <table class="grid list-table">
              <thead>
                <tr>
                  <th scope="col">回</th>
                  <th scope="col">問</th>
                  <th scope="col">テーマ</th>
                  <th scope="col" class="num">目安</th>
                  <th scope="col" class="num">小問</th>
                  <th scope="col">状態</th>
                  <th scope="col" class="num">最高点</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <ProblemRow key={r.id} row={r} status={attempts ? statusOf(r, attempts) : null} />
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </section>
  );
}

function ProblemRow({ row: r, status: s }: { row: Row; status: Status | null }) {
  const hasBest = s?.best !== undefined;
  return (
    <tr>
      <td class="c-round nowrap">{r.roundTitle}</td>
      <td class="c-title">
        <a href={r.href} class="list-title">
          問{r.number}　{r.title}
        </a>
        <a href={`${r.href}answer/`} class="key-link" aria-label={`問${r.number}の解答・解説`}>
          解答・解説
        </a>
      </td>
      <td class="c-tags tags">{r.tags.join('，')}</td>
      <td class="c-min num">{r.minutes}分</td>
      <td class="c-count num">{r.count}問</td>
      <td class="c-status nowrap">
        {!s ? (
          <span class="muted">…</span>
        ) : s.kind === 'graded' ? (
          <>
            採点済み<span class="muted num">　{fmtDate(s.lastDate!)}</span>
          </>
        ) : s.kind === 'submitted' ? (
          <>
            採点途中<span class="muted num">　{fmtDate(s.lastDate!)}</span>
          </>
        ) : (
          <span class="muted">未着手</span>
        )}
      </td>
      <td class={`c-best num${hasBest ? '' : ' is-empty'}`}>
        {hasBest ? (
          <>
            <span class="sp-only">最高 </span>
            <span class={`score ${rateClass(s!.best!)}`}>{s!.best!.toFixed(1)}点</span>
          </>
        ) : (
          <span class="muted">－</span>
        )}
      </td>
    </tr>
  );
}
