// 自己採点の画面。設問ごとに「自分の解答」「解答例」「採点の要点・基準」「解説」を縦に並べ，○△×で点を付ける。
// 空欄が複数ある設問や順不同の設問は，1つずつ採点する。
import type { ComponentChildren } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import {
  autoGradeAll,
  formatDuration,
  markClass,
  markOfQuestion,
  markSymbol,
  rateClass,
  summarize,
  type Attempt,
  type Grade,
} from '../../lib/attempt.ts';
import type { Question } from '../../lib/schema.ts';
import { attemptsFor, getAttempt, putAttempt, requestPersistence } from '../../lib/storage.ts';
import { fmtPoint, groupQuestions, QuestionView } from '../key/QuestionView.tsx';
import ShareButton from '../share/ShareButton.tsx';
import ShareTextButton from '../share/ShareTextButton.tsx';
import { buildProblemText, type ProblemInfo } from '../../lib/shareText.ts';

interface Props {
  problemId: string;
  questions: Question[];
  figures: Record<string, string>;
  practiceHref: string;
  answerHref: string;
  historyHref: string;
  shareName: string; // 「セキュリティシナリオ 第1回 問1「…」」
  shareText: string; // 問題を共有するときの文
  textInfo: ProblemInfo; // 問題と解答をテキストで共有するときの見出し
  bodyText: string; // 文字に直した問題文
  fileName: string; // テキストを保存するときの名前
  children?: ComponentChildren; // 全体の解説・配点表（サーバーで作ったHTML）
}

const fmtDateTime = (t: number) => {
  const d = new Date(t);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}/${d.getMonth() + 1}/${d.getDate()} ${p(d.getHours())}:${p(d.getMinutes())}`;
};

export default function ResultApp(props: Props) {
  const [a, setA] = useState<Attempt | null | undefined>(undefined);
  const saveTimer = useRef<number | undefined>(undefined);

  const withGrades = (cur: Attempt, grades: Record<string, Grade>): Attempt => {
    const next = { ...cur, grades, updatedAt: Date.now() };
    const s = summarize(props.questions, next);
    return { ...next, gradedAt: s.complete ? (cur.gradedAt ?? Date.now()) : undefined };
  };

  useEffect(() => {
    (async () => {
      requestPersistence();
      const id = new URL(location.href).searchParams.get('attempt');
      let found = id ? await getAttempt(id) : undefined;
      if (!found) found = (await attemptsFor(props.problemId)).find((x) => x.status === 'submitted');
      if (!found || found.status !== 'submitted') {
        setA(null);
        return;
      }
      // 字句・選択など，自動で判定できるものに印を付けておく（印がまだないものだけ）
      const grades = autoGradeAll(props.questions, found);
      if (Object.keys(grades).length !== Object.keys(found.grades).length) {
        found = withGrades(found, grades);
        await putAttempt(found);
      }
      setA(found);
    })();
  }, []);

  const setGrade = (key: string, g: Grade) => {
    if (!a) return;
    const next = withGrades(a, { ...a.grades, [key]: g });
    setA(next);
    window.clearTimeout(saveTimer.current);
    saveTimer.current = window.setTimeout(() => putAttempt(next), 200);
  };

  if (a === undefined) return <p class="muted">読み込み中…</p>;
  if (a === null)
    return (
      <>
        <p>
          採点できる記録がありません。<a href={props.practiceHref}>演習画面</a>で解いて提出してください。解かずに解答を見るときは
          <a href={props.answerHref}>解答・解説</a>へ。
        </p>
        {props.children}
      </>
    );

  const targets = props.questions.filter((q) => a.questionIds.includes(q.id));
  const s = summarize(props.questions, a);
  const overtime = Math.max(0, (a.durationMs ?? 0) - a.timer.limitMs);
  const reviewIds = targets.filter((q) => {
    const m = markOfQuestion(q, a.grades);
    return m === 'x' || m === 'd';
  });
  const reviewHref = `${props.practiceHref}?review=${encodeURIComponent(a.id)}&q=${reviewIds.map((q) => q.id).join(',')}`;

  return (
    <div class="result">
      <section class="r-summary" aria-labelledby="r-summary-title">
        <h2 id="r-summary-title" class="visually-hidden">
          結果
        </h2>
        <div class="r-score">
          <span class="r-score-label">得点</span>
          <span class={`score r-score-num num ${rateClass(s.scaled)}`}>{s.scaled.toFixed(1)}</span>
          <span class={`r-score-unit ${rateClass(s.scaled)}`}>点</span>
          <span class="muted r-score-sub num">
            （100点満点に換算。素点 {fmtPoint(s.raw)}／{fmtPoint(s.max)}点）
          </span>
        </div>
        <p class="r-pass num">
          合格基準 {s.passLine}点との差：
          <span class={`score ${rateClass(s.scaled)}`}>{s.diff >= 0 ? `＋${s.diff.toFixed(1)}` : `－${Math.abs(s.diff).toFixed(1)}`}点</span>
          {!s.complete && <span class="muted">（採点済み {s.graded}／{s.total}問。残りは0点として計算）</span>}
        </p>
        <dl class="r-meta">
          <div>
            <dt>提出</dt>
            <dd class="num">{a.submittedAt ? fmtDateTime(a.submittedAt) : '－'}</dd>
          </div>
          <div>
            <dt>所要時間</dt>
            <dd class="num">
              {formatDuration(a.durationMs ?? 0)}
              <span class="muted">（制限 {Math.round(a.timer.limitMs / 60000)}分）</span>
            </dd>
          </div>
          {a.mode === 'review' && (
            <div>
              <dt>種類</dt>
              <dd>復習モード（{targets.length}問）</dd>
            </div>
          )}
        </dl>
        {(overtime > 0 || a.overtimeQids.length > 0) && (
          <p class="notice r-overtime">
            時間外の解答あり：制限時間を{formatDuration(overtime)}超えました。
            {a.overtimeQids.length > 0 && <>時間切れの後に入力した小問は {targets.filter((q) => a.overtimeQids.includes(q.id)).map((q) => q.label).join('，')} です。</>}
          </p>
        )}
        <nav class="r-index" aria-label="小問の一覧">
          {targets.map((q) => {
            const m = markOfQuestion(q, a.grades);
            return (
              <a href={`#r-${q.id}`} key={q.id} class="r-index-item">
                <span class="r-index-label">{q.label.replace('設問', '')}</span>
                <span class={m ? `mark-ink ${markClass(m)}` : 'muted'}>{markSymbol(m)}</span>
              </a>
            );
          })}
        </nav>
      </section>

      <div class="r-share">
        <ShareTextButton
          label="問題と自分の解答を共有"
          fileName={`${props.fileName}-mine`}
          pdfHref={`${props.practiceHref}print/?attempt=${encodeURIComponent(a.id)}&auto=1`}
          text={() =>
            buildProblemText({
              info: { ...props.textInfo, url: props.textInfo.url && new URL(props.textInfo.url, location.origin).href },
              bodyText: props.bodyText,
              questions: props.questions,
              questionIds: a.questionIds,
              answers: a.answers,
              marks: Object.fromEntries(Object.entries(a.grades).flatMap(([k, g]) => (g.mark ? [[k, markSymbol(g.mark)]] : []))),
            })
          }
        />
        <span class="muted small">問題文・自分の解答・解答例・採点基準・解説を1つにまとめます（PDF・テキスト）。AIに渡して質問するときなどに。</span>
      </div>

      {props.children}

      {groupQuestions(targets).map((g) => (
        <section class="r-group" key={g.major}>
          <h2 class="q-group-title">
            <span class="q-major">設問{g.major}</span>
            {g.group && <span class="q-group-text">{g.group}</span>}
          </h2>
          {g.items.map((q) => (
            <QuestionView
              key={q.id}
              q={q}
              figure={q.explanationFigure ? props.figures[q.explanationFigure] : undefined}
              grading={{ answer: a.answers[q.id], grades: a.grades, overtime: a.overtimeQids.includes(q.id), onChange: setGrade }}
            />
          ))}
        </section>
      ))}

      <div class="actions">
        <a class="btn" href={props.practiceHref}>
          もう一度解く
        </a>
        {s.complete && reviewIds.length > 0 ? (
          <a class="btn" href={reviewHref}>
            ×と△の小問だけ解き直す（{reviewIds.length}問）
          </a>
        ) : (
          <button type="button" class="btn" disabled>
            ×と△の小問だけ解き直す（{reviewIds.length}問）
          </button>
        )}
        <a class="btn" href={props.historyHref}>
          履歴へ
        </a>
        <ShareButton
          path={props.practiceHref}
          label="結果を共有"
          text={
            s.complete
              ? `しくん道場｜${props.shareName}で${s.scaled.toFixed(1)}点（100点満点換算）${a.mode === 'review' ? '［復習］' : ''}`
              : props.shareText
          }
        />
      </div>
      <p class="muted" aria-live="polite">
        採点は付けるたびに保存されます。途中でやめても，履歴から続きを採点できます。
      </p>
    </div>
  );
}
