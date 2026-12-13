// 履歴：受験ごとの記録，タグ別の得点率，記録の書き出し・読み込み
import { useEffect, useRef, useState } from 'preact/hooks';
import { formatDuration, markClass, markSymbol, rateClass, scoreOf, summarize, type Attempt } from '../../lib/attempt.ts';
import type { Question } from '../../lib/schema.ts';
import { getSettings, listAttempts, putAttempts, updateSettings } from '../../lib/storage.ts';
import { makeBackup, mergeAttempts, parseBackup } from '../../lib/backup.ts';

export interface ProblemInfo {
  id: string;
  series: string; // シリーズ名
  label: string; // 第1回 問1
  title: string;
  tags: string[];
  href: string;
  questions: Question[];
}

const fmtDateTime = (t: number) => {
  const d = new Date(t);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}/${d.getMonth() + 1}/${d.getDate()} ${p(d.getHours())}:${p(d.getMinutes())}`;
};
const stamp = (t: number) => {
  const d = new Date(t);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}`;
};

export default function HistoryApp(props: { problems: ProblemInfo[] }) {
  const [list, setList] = useState<Attempt[] | null>(null);
  const [lastExport, setLastExport] = useState<number | undefined>();
  const [msg, setMsg] = useState<string | null>(null);
  const file = useRef<HTMLInputElement>(null);
  const byId = new Map(props.problems.map((p) => [p.id, p]));

  const reload = async () => {
    setList(await listAttempts());
    setLastExport((await getSettings()).lastExportAt);
  };
  useEffect(() => {
    reload();
  }, []);

  const exportJson = async () => {
    const all = await listAttempts();
    const now = Date.now();
    const blob = new Blob([JSON.stringify(makeBackup(all, now), null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `shikun-dojo-${stamp(now)}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    await updateSettings({ lastExportAt: now });
    setLastExport(now);
    setMsg(`${all.length}件の記録を書き出しました。`);
  };

  const importJson = async (f: File) => {
    const r = parseBackup(await f.text());
    if (!r.ok) {
      setMsg(r.message);
      return;
    }
    const { merged, added, updated } = mergeAttempts(await listAttempts(), r.backup.attempts);
    await putAttempts(merged);
    await reload();
    setMsg(`読み込みました（追加 ${added}件，更新 ${updated}件）。`);
  };

  if (!list) return <p class="muted">読み込み中…</p>;

  // シリーズ×テーマ別の得点率（採点済みの小問だけを数える）
  const tagStats = new Map<string, { series: string; tag: string; raw: number; max: number; n: number }>();
  const manySeries = new Set(props.problems.map((p) => p.series)).size > 1;
  for (const a of list) {
    if (a.status !== 'submitted') continue;
    const p = byId.get(a.problemId);
    if (!p) continue;
    let raw = 0;
    let max = 0;
    for (const q of p.questions) {
      if (!a.questionIds.includes(q.id)) continue;
      const s = scoreOf(q, a.grades[q.id]);
      if (s === null) continue;
      raw += s;
      max += q.points;
    }
    if (max === 0) continue;
    for (const t of p.tags) {
      const key = `${p.series}\u0000${t}`;
      const cur = tagStats.get(key) ?? { series: p.series, tag: t, raw: 0, max: 0, n: 0 };
      tagStats.set(key, { ...cur, raw: cur.raw + raw, max: cur.max + max, n: cur.n + 1 });
    }
  }

  return (
    <>
      <h2 class="section-title">受験の記録</h2>
      {list.length === 0 ? (
        <p class="muted">まだ記録がありません。</p>
      ) : (
        <div class="table-scroll">
          <table class="grid history-table">
            <thead>
              <tr>
                <th scope="col">日時</th>
                <th scope="col">問題</th>
                <th scope="col" class="num">所要時間</th>
                <th scope="col" class="num">得点</th>
                <th scope="col">小問別</th>
                <th scope="col">
                  <span class="visually-hidden">操作</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {list.map((a) => {
                const p = byId.get(a.problemId);
                const qs = p?.questions.filter((q) => a.questionIds.includes(q.id)) ?? [];
                const s = p ? summarize(p.questions, a) : null;
                const over = (a.durationMs ?? 0) > a.timer.limitMs || a.overtimeQids.length > 0;
                return (
                  <tr key={a.id}>
                    <td class="num nowrap">{fmtDateTime(a.submittedAt ?? a.createdAt)}</td>
                    <td>
                      {p ? (
                        <>
                          {manySeries && <span class="muted small">{p.series}　</span>}
                          {p.label}　{p.title}
                        </>
                      ) : (
                        a.problemId
                      )}
                      {a.mode === 'review' && <span class="muted">（復習）</span>}
                    </td>
                    <td class="num">
                      {a.status === 'submitted' ? formatDuration(a.durationMs ?? 0) : <span class="muted">途中</span>}
                      {over && a.status === 'submitted' && <div class="muted small">時間外あり</div>}
                    </td>
                    <td class="num">
                      {a.status === 'submitted' && s ? (
                        <>
                          <span class={`score ${rateClass(s.scaled)}`}>{s.scaled.toFixed(1)}</span>
                          {!s.complete && <div class="muted small">採点途中</div>}
                        </>
                      ) : (
                        <span class="muted">－</span>
                      )}
                    </td>
                    <td class="marks-cell">
                      {a.status === 'submitted' ? (
                        qs.map((q) => (
                          <span key={q.id} class="mini-mark" title={`${q.label} ${markSymbol(a.grades[q.id]?.mark)}`}>
                            <span class="mini-label">{q.label.replace('設問', '')}</span>
                            <span class={a.grades[q.id]?.mark ? `mark-ink ${markClass(a.grades[q.id]?.mark)}` : 'muted'}>{markSymbol(a.grades[q.id]?.mark)}</span>
                          </span>
                        ))
                      ) : (
                        <span class="muted">－</span>
                      )}
                    </td>
                    <td class="nowrap">
                      {p &&
                        (a.status === 'submitted' ? (
                          <a href={`${p.href}result/?attempt=${a.id}`}>見る</a>
                        ) : (
                          <a href={`${p.href}?attempt=${a.id}`}>続ける</a>
                        ))}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <h2 class="section-title">テーマ別の得点率</h2>
      {tagStats.size === 0 ? (
        <p class="muted">採点した記録がまだありません。</p>
      ) : (
        <table class="grid tag-table">
          <thead>
            <tr>
              {manySeries && <th scope="col">シリーズ</th>}
              <th scope="col">テーマ</th>
              <th scope="col" class="num">得点／配点</th>
              <th scope="col" class="num">得点率</th>
              <th scope="col" class="num">受験数</th>
            </tr>
          </thead>
          <tbody>
            {[...tagStats.entries()]
              .sort((x, y) => x[1].raw / x[1].max - y[1].raw / y[1].max)
              .map(([k, v]) => (
                <tr key={k}>
                  {manySeries && <td>{v.series}</td>}
                  <td>{v.tag}</td>
                  <td class="num">
                    {v.raw}／{v.max}
                  </td>
                  <td class="num">
                    <span class={`score ${rateClass((v.raw / v.max) * 100)}`}>{Math.round((v.raw / v.max) * 100)}%</span>
                  </td>
                  <td class="num">{v.n}</td>
                </tr>
              ))}
          </tbody>
        </table>
      )}

      <h2 class="section-title">記録の書き出し・読み込み</h2>
      <p class="lead-note">
        記録はこの端末のブラウザだけに保存されています。しばらく開かないと消えることがあるので，ときどき書き出して控えを取ってください。別の端末へ移すときは，書き出したファイルをその端末で読み込みます。
      </p>
      <p class="num">最後に書き出した日時：{lastExport ? fmtDateTime(lastExport) : 'まだ書き出していません'}</p>
      <div class="actions">
        <button type="button" class="btn" onClick={exportJson}>
          記録を書き出す
        </button>
        <button type="button" class="btn" onClick={() => file.current?.click()}>
          記録を読み込む
        </button>
        <input
          ref={file}
          type="file"
          accept="application/json,.json"
          class="visually-hidden"
          tabIndex={-1}
          aria-hidden="true"
          onChange={(e) => {
            const f = e.currentTarget.files?.[0];
            if (f) importJson(f);
            e.currentTarget.value = '';
          }}
        />
      </div>
      {msg && (
        <p class="notice" role="status">
          {msg}
        </p>
      )}
    </>
  );
}
