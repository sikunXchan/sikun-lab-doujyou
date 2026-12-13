// 問題一覧（表）。状態と最高点はブラウザ内の記録から出す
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
  sample: boolean;
  href: string;
  questions: Question[];
}

interface Status {
  kind: 'none' | 'progress' | 'graded' | 'submitted';
  best?: number;
  lastDate?: number;
  resumeHref?: string;
}

const fmtDate = (t: number) => {
  const d = new Date(t);
  return `${d.getFullYear()}/${d.getMonth() + 1}/${d.getDate()}`;
};

function statusOf(row: Row, attempts: Attempt[]): Status {
  const mine = attempts.filter((a) => a.problemId === row.id);
  const prog = mine.find((a) => a.status === 'in-progress');
  const submitted = mine.filter((a) => a.status === 'submitted');
  const graded = submitted.filter((a) => a.mode === 'normal' && summarize(row.questions, a).complete);
  const lastDate = submitted.length ? Math.max(...submitted.map((a) => a.submittedAt ?? a.createdAt)) : undefined;
  if (prog) return { kind: 'progress', resumeHref: `${row.href}?attempt=${prog.id}`, lastDate };
  if (graded.length) return { kind: 'graded', best: Math.max(...graded.map((a) => summarize(row.questions, a).scaled)), lastDate };
  if (submitted.length) return { kind: 'submitted', lastDate };
  return { kind: 'none' };
}

export default function ProblemTable(props: { rows: Row[]; historyHref: string }) {
  const [attempts, setAttempts] = useState<Attempt[] | null>(null);
  const [tag, setTag] = useState<string>('');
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

  const tags = [...new Set(props.rows.flatMap((r) => r.tags))];
  const rows = tag ? props.rows.filter((r) => r.tags.includes(tag)) : props.rows;

  return (
    <>
      {remind && (
        <p class="notice" role="status">
          最後に記録を書き出してから30日が過ぎました。端末の保存データが消えたときに備えて，<a href={props.historyHref}>履歴</a>の「記録を書き出す」で控えを取ってください。
        </p>
      )}
      <div class="filter" role="group" aria-label="テーマで絞り込む">
        <span class="filter-label">テーマ</span>
        <button type="button" class="btn" aria-pressed={tag === ''} onClick={() => setTag('')}>
          すべて
        </button>
        {tags.map((t) => (
          <button type="button" class="btn" key={t} aria-pressed={tag === t} onClick={() => setTag(t === tag ? '' : t)}>
            {t}
          </button>
        ))}
      </div>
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
            {rows.map((r) => {
              const s = attempts ? statusOf(r, attempts) : null;
              return (
                <tr key={r.id}>
                  <td class="nowrap">{r.roundTitle}</td>
                  <td>
                    <a href={s?.resumeHref ?? r.href} class="list-title">
                      問{r.number}　{r.title}
                    </a>
                    {r.sample && <span class="muted">（見本）</span>}
                  </td>
                  <td class="tags">{r.tags.join('，')}</td>
                  <td class="num">{r.minutes}分</td>
                  <td class="num">{r.count}問</td>
                  <td class="nowrap">
                    {!s ? (
                      <span class="muted">…</span>
                    ) : s.kind === 'progress' ? (
                      <>途中（保存あり）</>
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
                  <td class="num">{s?.best !== undefined ? <span class={`score ${rateClass(s.best)}`}>{s.best.toFixed(1)}点</span> : <span class="muted">－</span>}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </>
  );
}
