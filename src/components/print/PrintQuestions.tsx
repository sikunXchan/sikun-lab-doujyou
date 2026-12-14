// 印刷・PDF用のページの「設問と解答」。?attempt=受験のid があれば自分の解答と自己採点も載せる。
// ?auto=1 なら，読み込みが済んだところで印刷の画面（PDFに保存）を開く。
import { useEffect, useState } from 'preact/hooks';
import { formatDuration, summarize, type Attempt } from '../../lib/attempt.ts';
import type { Question } from '../../lib/schema.ts';
import { getAttempt } from '../../lib/storage.ts';
import { fmtPoint, groupQuestions, QuestionView } from '../key/QuestionView.tsx';

interface Props {
  problemId: string;
  questions: Question[];
  figures: Record<string, string>;
}

const fmtDateTime = (t: number) => {
  const d = new Date(t);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}/${d.getMonth() + 1}/${d.getDate()} ${p(d.getHours())}:${p(d.getMinutes())}`;
};

export default function PrintQuestions(props: Props) {
  const [a, setA] = useState<Attempt | null | undefined>(undefined);

  useEffect(() => {
    (async () => {
      const url = new URL(location.href);
      const id = url.searchParams.get('attempt');
      const found = id ? await getAttempt(id).catch(() => undefined) : undefined;
      setA(found && found.problemId === props.problemId && found.status === 'submitted' ? found : null);
      if (url.searchParams.get('auto') === '1') {
        // 図とフォントの読み込みを待ってから
        await document.fonts?.ready;
        setTimeout(() => window.print(), 300);
      }
    })();
  }, []);

  const targets = a ? props.questions.filter((q) => a.questionIds.includes(q.id)) : props.questions;
  const s = a ? summarize(props.questions, a) : null;

  return (
    <>
      <div class="print-tools no-print">
        <button type="button" class="btn btn-ink" onClick={() => window.print()}>
          PDFで保存（印刷）
        </button>
        <span class="muted small">印刷の画面で，送り先を「PDFに保存」にしてください（iPhone は印刷の画面で共有ボタンから保存）。</span>
      </div>
      <h2 class="pr-h2">{a ? '設問・自分の解答・解答例' : '設問と解答例'}</h2>
      {a && s && (
        <p class="pr-summary">
          自己採点 <b class="num">{s.scaled.toFixed(1)}点</b>（100点満点に換算。素点 {fmtPoint(s.raw)}／{fmtPoint(s.max)}点
          {!s.complete && `，採点済み ${s.graded}／${s.total}問`}）　提出 {a.submittedAt ? fmtDateTime(a.submittedAt) : '－'}　所要時間{' '}
          {formatDuration(a.durationMs ?? 0)}
          {a.mode === 'review' && '　復習モード'}
        </p>
      )}
      {groupQuestions(targets).map((g) => (
        <section class="r-group" key={g.major}>
          <h3 class="q-group-title">
            <span class="q-major">設問{g.major}</span>
            {g.group && <span class="q-group-text">{g.group}</span>}
          </h3>
          {g.items.map((q) => (
            <QuestionView
              key={q.id}
              q={q}
              figure={q.explanationFigure ? props.figures[q.explanationFigure] : undefined}
              grading={a ? { answer: a.answers[q.id], grades: a.grades, overtime: a.overtimeQids.includes(q.id) } : undefined}
            />
          ))}
        </section>
      ))}
    </>
  );
}
