// 自己採点の画面。小問ごとに「自分の解答」「解答例」「採点の要点」「解説」を縦に並べ，○△×で点を付ける
import { useEffect, useRef, useState } from 'preact/hooks';
import {
  autoGrade,
  createAttempt,
  defaultPartial,
  formatDuration,
  markClass,
  markFromChecks,
  markSymbol,
  rateClass,
  scoreOf,
  summarize,
  type AnswerValue,
  type Attempt,
  type Grade,
  type Mark,
} from '../../lib/attempt.ts';
import type { Question } from '../../lib/schema.ts';
import { attemptsFor, getAttempt, putAttempt, requestPersistence } from '../../lib/storage.ts';
import { groupQuestions, subLabel } from '../practice/AnswerPanel.tsx';

interface Props {
  problemId: string;
  title: string;
  questions: Question[];
  figures: Record<string, string>;
  minutes: number;
  practiceHref: string;
  historyHref: string;
  intent?: string;
  overview?: { title: string; text?: string; svg?: string };
}

const fmtDateTime = (t: number) => {
  const d = new Date(t);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}/${d.getMonth() + 1}/${d.getDate()} ${p(d.getHours())}:${p(d.getMinutes())}`;
};

function emptyGrade(q: Question): Grade {
  return { checks: Array(q.keyPoints.length).fill(false), mark: null, partial: null };
}

export default function ResultApp(props: Props) {
  const [a, setA] = useState<Attempt | null | undefined>(undefined);
  const saveTimer = useRef<number | undefined>(undefined);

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
      // 選択式など，自動で判定できる小問に印を付けておく（採点前のものだけ）
      const grades = { ...found.grades };
      let changed = false;
      for (const q of props.questions) {
        if (!found.questionIds.includes(q.id) || grades[q.id]?.mark) continue;
        const g = autoGrade(q, found.answers[q.id]);
        if (g) {
          grades[q.id] = g;
          changed = true;
        }
      }
      if (changed) {
        found = withGrades(found, grades);
        await putAttempt(found);
      }
      setA(found);
    })();
  }, []);

  const withGrades = (cur: Attempt, grades: Record<string, Grade>): Attempt => {
    const next = { ...cur, grades, updatedAt: Date.now() };
    const s = summarize(props.questions, next);
    return { ...next, gradedAt: s.complete ? (cur.gradedAt ?? Date.now()) : undefined };
  };

  const setGrade = (q: Question, g: Grade) => {
    if (!a) return;
    const next = withGrades(a, { ...a.grades, [q.id]: g });
    setA(next);
    window.clearTimeout(saveTimer.current);
    saveTimer.current = window.setTimeout(() => putAttempt(next), 200);
  };

  if (a === undefined) return <p class="muted">読み込み中…</p>;
  if (a === null)
    return (
      <p>
        採点できる回答がありません。<a href={props.practiceHref}>演習画面</a>で解いて提出してください。
      </p>
    );

  const targets = props.questions.filter((q) => a.questionIds.includes(q.id));
  const s = summarize(props.questions, a);
  const overtime = Math.max(0, (a.durationMs ?? 0) - a.timer.limitMs);
  const reviewIds = targets.filter((q) => {
    const m = a.grades[q.id]?.mark;
    return m === 'x' || m === 'd';
  });

  const retry = async (ids: string[], mode: 'normal' | 'review') => {
    const total = props.questions.reduce((t, q) => t + q.points, 0);
    const pts = props.questions.filter((q) => ids.includes(q.id)).reduce((t, q) => t + q.points, 0);
    // 復習モードの制限時間は配点に比例させる（1分単位で切り上げ）
    const minutes = mode === 'normal' ? props.minutes : Math.max(5, Math.ceil((props.minutes * pts) / total));
    const n = createAttempt(props.problemId, ids, minutes * 60_000, { mode, parentId: a.id });
    await putAttempt(n);
    location.href = `${props.practiceHref}?attempt=${n.id}`;
  };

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
            const m = a.grades[q.id]?.mark;
            return (
              <a href={`#r-${q.id}`} key={q.id} class="r-index-item">
                <span class="r-index-label">{q.label.replace('設問', '')}</span>
                <span class={m ? `mark-ink ${markClass(m)}` : 'muted'}>{markSymbol(m)}</span>
              </a>
            );
          })}
        </nav>
      </section>

      {(props.intent || props.overview) && (
        <details class="r-overview">
          <summary>出題趣旨と全体の解説</summary>
          {props.intent && (
            <div class="r-block">
              <h3 class="r-h">出題趣旨</h3>
              <Paras text={props.intent} />
            </div>
          )}
          {props.overview && (
            <div class="r-block">
              <h3 class="r-h">{props.overview.title}</h3>
              {props.overview.svg && <div class="r-fig" dangerouslySetInnerHTML={{ __html: props.overview.svg }} />}
              {props.overview.text && <Paras text={props.overview.text} />}
            </div>
          )}
        </details>
      )}

      {groupQuestions(targets).map((g) => (
        <section class="r-group" key={g.major}>
          <h2 class="q-group-title">
            <span class="q-major">設問{g.major}</span>
            {g.group && <span class="q-group-text">{g.group}</span>}
          </h2>
          {g.items.map((q) => (
            <GradeBlock
              key={q.id}
              q={q}
              value={a.answers[q.id]}
              grade={a.grades[q.id] ?? emptyGrade(q)}
              overtime={a.overtimeQids.includes(q.id)}
              figure={q.explanationFigure ? props.figures[q.explanationFigure] : undefined}
              onChange={(g) => setGrade(q, g)}
            />
          ))}
        </section>
      ))}

      <div class="actions">
        <button type="button" class="btn" onClick={() => retry(props.questions.map((q) => q.id), 'normal')}>
          もう一度解く
        </button>
        <button type="button" class="btn" disabled={!s.complete || reviewIds.length === 0} onClick={() => retry(reviewIds.map((q) => q.id), 'review')}>
          ×と△の小問だけ解き直す（{reviewIds.length}問）
        </button>
        <a class="btn" href={props.historyHref}>
          履歴へ
        </a>
      </div>
      <p class="muted" aria-live="polite">
        採点は入力のたびに保存されます。途中でやめても，後から続きができます。
      </p>
    </div>
  );
}

function Paras(props: { text: string }) {
  return (
    <>
      {props.text
        .trim()
        .split(/\n+/)
        .map((para, i) => (
          <p class="r-expl" key={i}>
            {para}
          </p>
        ))}
    </>
  );
}

const fmtPoint = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1));

function MyAnswer(props: { q: Question; value: AnswerValue | undefined }) {
  const { q, value } = props;
  const empty = <span class="muted">（未入力）</span>;
  const text = (s: string | undefined) => (s && s.trim() ? <span class="r-text">{s}</span> : empty);
  if (q.type === 'blanks') {
    const v = (value && typeof value === 'object' && !Array.isArray(value) ? value : {}) as Record<string, string>;
    return (
      <dl class="r-blanks">
        {q.blanks!.map((b) => (
          <div key={b.id}>
            <dt>［　{b.id}　］</dt>
            <dd>{text(v[b.id])}</dd>
          </div>
        ))}
      </dl>
    );
  }
  if (q.unordered) {
    const v = Array.isArray(value) ? value : [];
    return (
      <ol class="r-list">
        {Array.from({ length: q.unordered }, (_, i) => (
          <li key={i}>{text(v[i])}</li>
        ))}
      </ol>
    );
  }
  if (q.type === 'choice') {
    const c = q.choices!.find((x) => x.key === value);
    return c ? (
      <span class="r-text">
        {c.key}　{c.text}
      </span>
    ) : (
      empty
    );
  }
  return text(typeof value === 'string' ? value : undefined);
}

function ModelAnswer(props: { q: Question }) {
  const { q } = props;
  if (q.type === 'blanks')
    return (
      <dl class="r-blanks">
        {q.blanks!.map((b) => (
          <div key={b.id}>
            <dt>［　{b.id}　］</dt>
            <dd class="r-text">
              {b.answer}
            </dd>
          </div>
        ))}
      </dl>
    );
  if (Array.isArray(q.answer))
    return (
      <ol class="r-list">
        {q.answer.map((x, i) => (
          <li key={i} class="r-text">
            {x}
          </li>
        ))}
      </ol>
    );
  if (q.type === 'choice') {
    const c = q.choices!.find((x) => x.key === q.answer);
    return (
      <span class="r-text">
        {q.answer}
        {c ? `　${c.text}` : ''}
      </span>
    );
  }
  return <span class="r-text">{q.answer}</span>;
}

function GradeBlock(props: {
  q: Question;
  value: AnswerValue | undefined;
  grade: Grade;
  overtime: boolean;
  figure?: string;
  onChange: (g: Grade) => void;
}) {
  const { q, grade } = props;
  const score = scoreOf(q, grade);
  const setMark = (m: Mark) => props.onChange({ ...grade, mark: m, auto: false });
  const toggle = (i: number) => {
    const checks = grade.checks.slice();
    while (checks.length < q.keyPoints.length) checks.push(false);
    checks[i] = !checks[i];
    props.onChange({ ...grade, checks, mark: markFromChecks(checks), auto: false });
  };
  const partial = grade.partial ?? defaultPartial(q.points);
  const marks: [Mark, string][] = [
    ['o', '満点'],
    ['d', '部分点'],
    ['x', '0点'],
  ];

  return (
    <section class="r-q" id={`r-${q.id}`} aria-labelledby={`rl-${q.id}`}>
      <header class="r-q-head">
        <h3 id={`rl-${q.id}`} class="q-label">
          <span class="visually-hidden">{q.label}</span>
          <span aria-hidden="true">{subLabel(q)}</span>
          <span class="q-points muted num">配点 {q.points}点</span>
        </h3>
        <span class="r-q-score num" aria-label={`得点 ${score ?? '未採点'}`}>
          {score === null ? <span class="muted">未採点</span> : <span class={`score ${markClass(grade.mark)}`}>{fmtPoint(score)}点</span>}
        </span>
      </header>
      {q.prompt && <p class="q-prompt">{q.prompt}</p>}

      <div class="r-block">
        <h4 class="r-h">
          自分の解答{props.overtime && <span class="r-tag">時間外の入力あり</span>}
        </h4>
        <div class="r-mine">
          <MyAnswer q={q} value={props.value} />
        </div>
      </div>
      <div class="r-block">
        <h4 class="r-h">解答例</h4>
        <div class="r-model">
          <ModelAnswer q={q} />
        </div>
      </div>
      {q.keyPoints.length > 0 && (
        <div class="r-block">
          <h4 class="r-h">採点の要点</h4>
          <ul class="r-checks">
            {q.keyPoints.map((k, i) => (
              <li key={i}>
                <label>
                  <input type="checkbox" checked={!!grade.checks[i]} onChange={() => toggle(i)} />
                  <span>{k}</span>
                </label>
              </li>
            ))}
          </ul>
        </div>
      )}
      <div class="r-block r-marking">
        <h4 class="r-h" id={`rm-${q.id}`}>
          採点{grade.auto && grade.mark && <span class="r-tag">自動で判定</span>}
        </h4>
        <div class="marks" role="group" aria-labelledby={`rm-${q.id}`}>
          {marks.map(([m, name]) => (
            <button
              type="button"
              key={m}
              class={`mark-btn ${grade.mark === m ? markClass(m) : ''}`}
              aria-pressed={grade.mark === m}
              aria-label={`${markSymbol(m)} ${name}`}
              onClick={() => setMark(m)}
            >
              {markSymbol(m)}
            </button>
          ))}
          {grade.mark === 'd' && (
            <label class="partial">
              <span>部分点</span>
              <input
                type="number"
                inputMode="decimal"
                min={0}
                max={q.points}
                step={0.5}
                value={partial}
                onInput={(e) => {
                  const v = Number(e.currentTarget.value);
                  if (!Number.isNaN(v)) props.onChange({ ...grade, partial: Math.min(q.points, Math.max(0, v)) });
                }}
              />
              <span class="muted">／{q.points}点</span>
            </label>
          )}
        </div>
      </div>
      {(q.explanation || props.figure) && (
        <div class="r-block">
          <h4 class="r-h">解説</h4>
          {q.explanation &&
            q.explanation
              .trim()
              .split(/\n+/)
              .map((para, i) => (
                <p class="r-expl" key={i}>
                  {para}
                </p>
              ))}
          {props.figure && <div class="r-fig" dangerouslySetInnerHTML={{ __html: props.figure }} />}
        </div>
      )}
    </section>
  );
}
