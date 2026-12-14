// 設問1つ分の「解答例・採点基準・解説」。
// 解答・解説のページ（grades なし：見るだけ）と採点画面（grades あり：自分の解答と ○△× を付ける）の両方で使う。
import { answerOfPart, markClass, markFromChecks, markOfQuestion, markSymbol, scoreOfPart, scoreOfQuestion, type AnswerValue, type Grade, type Mark } from '../../lib/attempt.ts';
import { partsOf, type Part, type Question } from '../../lib/schema.ts';

export const fmtPoint = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1));

/** 「設問1」ごとにまとめる */
export function groupQuestions(questions: Question[]) {
  const groups: { major: string; group?: string; items: Question[] }[] = [];
  for (const q of questions) {
    const major = q.id.split('-')[0];
    const last = groups[groups.length - 1];
    if (last && last.major === major) last.items.push(q);
    else groups.push({ major, group: q.group, items: [q] });
  }
  return groups;
}

/** 「設問1(2)」→「(2)」 */
export function subLabel(q: Question): string {
  const m = q.label.match(/(\(\d+\))$/);
  return m ? m[1] : q.label;
}

export function Paras(props: { text: string; class?: string }) {
  return (
    <>
      {props.text
        .trim()
        .split(/\n+/)
        .map((para, i) => (
          <p class={props.class ?? 'r-expl'} key={i}>
            {para}
          </p>
        ))}
    </>
  );
}

export interface Grading {
  answer: AnswerValue | undefined;
  grades: Record<string, Grade>;
  overtime: boolean;
  onChange?: (key: string, g: Grade) => void; // なければ見るだけ（印刷用）
}

interface Props {
  q: Question;
  figure?: string; // 解説図のSVG
  grading?: Grading; // なければ見るだけ
}

export function QuestionView({ q, figure, grading }: Props) {
  const parts = partsOf(q);
  const split = parts.length > 1;
  const score = grading ? scoreOfQuestion(q, grading.grades) : null;
  const mark = grading ? markOfQuestion(q, grading.grades) : null;
  const choiceText = (id: string) => q.options?.find((o) => o.id === id)?.text;

  return (
    <section class="r-q" id={`r-${q.id}`} aria-labelledby={`rl-${q.id}`}>
      <header class="r-q-head">
        <h3 id={`rl-${q.id}`} class="q-label">
          <span class="visually-hidden">{q.label}</span>
          <span aria-hidden="true">{subLabel(q)}</span>
          <span class="q-points muted num">
            配点 {fmtPoint(q.points)}点{q.unordered && q.pointsEach ? `（各${fmtPoint(q.pointsEach)}点）` : ''}
          </span>
        </h3>
        {grading && (
          <span class="r-q-score num" aria-label={`得点 ${score ?? '未採点'}`}>
            {score === null ? <span class="muted">未採点</span> : <span class={`score ${markClass(mark)}`}>{fmtPoint(score)}点</span>}
          </span>
        )}
      </header>
      {q.prompt && <p class="q-prompt">{q.prompt}</p>}

      {q.unordered && q.answers && (
        <div class="r-block">
          <h4 class="r-h">解答例（順不同）</h4>
          <ol class="r-list r-model">
            {q.answers.map((x, i) => (
              <li key={i} class="r-text">
                {x}
              </li>
            ))}
          </ol>
          {grading && <p class="muted small">1つずつ採点します。同じ内容を2回書いた場合は，1つ分だけ得点します。</p>}
        </div>
      )}

      {parts.map((p) => (
        <PartView
          key={p.key}
          part={p}
          titled={split && !(q.unordered && !grading)}
          showModel={!q.unordered}
          choiceText={choiceText}
          grading={grading}
          any={!!q.unordered}
        />
      ))}

      {(q.explanation || figure) && (
        <div class="r-block">
          <h4 class="r-h">解説</h4>
          {q.explanation && <Paras text={q.explanation} />}
          {figure && <div class="r-fig" dangerouslySetInnerHTML={{ __html: figure }} />}
        </div>
      )}
    </section>
  );
}

/** 順不同の設問を見るだけのときは，採点基準を1つにまとめて出す（PartView を1回だけ） */
function PartView(props: {
  part: Part;
  titled: boolean;
  showModel: boolean;
  choiceText: (id: string) => string | undefined;
  grading?: Grading;
  any: boolean;
}) {
  const { part: p, grading } = props;
  const viewOnlyUnordered = !grading && props.any;
  // 順不同を見るだけのときは2つ目以降を出さない（採点基準は同じ）
  if (viewOnlyUnordered && !p.key.endsWith('#1')) return null;

  const grade: Grade = grading?.grades[p.key] ?? { checks: Array(p.keyPoints.length).fill(false), mark: null };
  const mine = grading ? answerOfPart(p, grading.answer) : '';
  const score = grading ? scoreOfPart(p, grade) : null;
  const choiceLabel = (id: string) => (p.kind === 'choice' && props.choiceText(id) ? `${id}　${props.choiceText(id)}` : id);
  const isWord = p.kind !== 'text';

  const toggle = (i: number) => {
    if (!grading?.onChange) return;
    const checks = grade.checks.slice();
    while (checks.length < p.keyPoints.length) checks.push(false);
    checks[i] = !checks[i];
    grading.onChange(p.key, { ...grade, checks, mark: markFromChecks(checks, props.any), auto: false });
  };
  const marks: [Mark, string][] = [
    ['o', `満点 ${fmtPoint(p.points)}点`],
    ...(p.partialPoints !== null ? ([['d', `部分点 ${fmtPoint(p.partialPoints)}点`]] as [Mark, string][]) : []),
    ['x', '0点'],
  ];

  const body = (
    <>
      {grading && (
        <div class="r-block">
          <h4 class="r-h">
            自分の解答{grading.overtime && <span class="r-tag">時間外の入力あり</span>}
          </h4>
          <div class="r-mine">{mine.trim() ? <span class="r-text">{choiceLabel(mine)}</span> : <span class="muted">（未入力）</span>}</div>
        </div>
      )}
      {props.showModel && (
        <div class="r-block">
          <h4 class="r-h">解答例</h4>
          <div class="r-model">
            <span class="r-text">{choiceLabel(p.answer)}</span>
          </div>
          {p.accept.length > 0 && (
            <p class="r-accept">
              <span class="r-accept-label">別解</span>
              {p.accept.join('，')}
            </p>
          )}
        </div>
      )}
      {p.keyPoints.length > 0 && (
        <div class="r-block">
          <h4 class="r-h">採点の要点{props.any && <span class="muted small">（1つの解答で，どれか1つを満たせば○）</span>}</h4>
          {grading?.onChange ? (
            <ul class="r-checks">
              {p.keyPoints.map((k, i) => (
                <li key={i}>
                  <label>
                    <input type="checkbox" checked={!!grade.checks[i]} onChange={() => toggle(i)} />
                    <span>{k}</span>
                  </label>
                </li>
              ))}
            </ul>
          ) : (
            <ul class="r-points">
              {p.keyPoints.map((k, i) => (
                <li key={i}>{k}</li>
              ))}
            </ul>
          )}
        </div>
      )}
      <Criteria part={p} isWord={isWord} />
      {grading && !grading.onChange && (
        <p class="r-self">
          自己採点：
          {grade.mark ? (
            <span class={`score ${markClass(grade.mark)}`}>
              {markSymbol(grade.mark)}　{fmtPoint(score ?? 0)}点
            </span>
          ) : (
            <span class="muted">未採点</span>
          )}
        </p>
      )}
      {grading?.onChange && (
        <div class="r-block r-marking">
          <h4 class="r-h" id={`rm-${p.key}`}>
            採点
            {grade.auto && grade.mark && <span class="r-tag">自動で判定</span>}
          </h4>
          <div class="marks" role="group" aria-labelledby={`rm-${p.key}`}>
            {marks.map(([m, name]) => (
              <button
                type="button"
                key={m}
                class={`mark-btn ${grade.mark === m ? markClass(m) : ''}`}
                aria-pressed={grade.mark === m}
                aria-label={`${markSymbol(m)} ${name}`}
                title={name}
                onClick={() => grading.onChange!(p.key, { ...grade, mark: m, auto: false })}
              >
                {markSymbol(m)}
              </button>
            ))}
            {score !== null && <span class={`r-part-score num score ${markClass(grade.mark)}`}>{fmtPoint(score)}点</span>}
          </div>
          {grade.auto && grade.mark === 'x' && isWord && mine.trim() !== '' && (
            <p class="muted small">解答例・別解と一致しなかったため×にしました。同じ意味だと判断できるときは○に変えてください。</p>
          )}
        </div>
      )}
    </>
  );

  if (!props.titled) return body;
  return (
    <div class="r-part">
      <h4 class="r-part-title">
        {p.label}
        <span class="muted num">　{fmtPoint(p.points)}点</span>
      </h4>
      {body}
    </div>
  );
}

function Criteria({ part: p, isWord }: { part: Part; isWord: boolean }) {
  const s = p.scoring;
  if (isWord) {
    return (
      <div class="r-block">
        <h4 class="r-h">採点基準</h4>
        <p class="r-crit">解答例か別解と一致すれば○（全角・半角，大文字・小文字の違いは問わない）。部分点なし。</p>
      </div>
    );
  }
  if (!s || (!s.full && !s.partial && !s.wrong.length)) return null;
  return (
    <div class="r-block">
      <h4 class="r-h">採点基準</h4>
      <dl class="r-criteria">
        {s.full && (
          <div>
            <dt class="mark-ink lv-good">○</dt>
            <dd>
              {s.full}
              <span class="muted num">（{fmtPoint(p.points)}点）</span>
            </dd>
          </div>
        )}
        {s.partial && p.partialPoints !== null && (
          <div>
            <dt class="mark-ink lv-fair">△</dt>
            <dd>
              {s.partial}
              <span class="muted num">（{fmtPoint(p.partialPoints)}点）</span>
            </dd>
          </div>
        )}
        {s.wrong.length > 0 && (
          <div>
            <dt class="mark-ink lv-bad">×</dt>
            <dd>
              よくある誤答
              <ul class="r-wrong">
                {s.wrong.map((w, i) => (
                  <li key={i}>{w}</li>
                ))}
              </ul>
            </dd>
          </div>
        )}
      </dl>
    </div>
  );
}

/** 配点表（questions.yaml から作る） */
export function ScoreTable({ questions }: { questions: Question[] }) {
  const kindName: Record<string, string> = { word: '字句', short: '短答', choice: '選択', text: '記述' };
  const rows = questions.flatMap((q) => {
    if (q.type === 'blanks')
      return partsOf(q).map((p) => ({
        key: p.key,
        label: `${q.label} ${p.label.replace('空欄 ', '')}`,
        kind: `空欄・${kindName[p.kind]}`,
        points: fmtPoint(p.points),
        partial: p.partialPoints === null ? '－' : fmtPoint(p.partialPoints),
        cond: p.keyPoints.join('／') || '正解または別解と一致',
      }));
    const p = partsOf(q)[0];
    return [
      {
        key: q.id,
        label: q.label,
        kind: `${kindName[q.type]}${q.type === 'text' && q.lines ? `（${q.lines}行）` : ''}${q.unordered ? `・順不同${q.unordered}つ` : ''}`,
        points: `${fmtPoint(q.points)}${q.unordered && q.pointsEach ? `（各${fmtPoint(q.pointsEach)}）` : ''}`,
        partial: p.partialPoints === null ? '－' : fmtPoint(p.partialPoints),
        cond: q.type === 'text' ? q.keyPoints.join('／') : '正解または別解と一致',
      },
    ];
  });
  const total = questions.reduce((s, q) => s + q.points, 0);
  return (
    <div class="table-scroll">
      <table class="grid score-table">
        <thead>
          <tr>
            <th scope="col">設問</th>
            <th scope="col">種類</th>
            <th scope="col" class="num">配点</th>
            <th scope="col" class="num">部分点</th>
            <th scope="col">○（満点）の条件</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.key}>
              <td class="nowrap">{r.label}</td>
              <td class="nowrap">{r.kind}</td>
              <td class="num">{r.points}</td>
              <td class="num">{r.partial}</td>
              <td>{r.cond}</td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <th scope="row" colSpan={2}>
              合計
            </th>
            <td class="num">{fmtPoint(total)}</td>
            <td colSpan={2}></td>
          </tr>
        </tfoot>
      </table>
    </div>
  );
}
