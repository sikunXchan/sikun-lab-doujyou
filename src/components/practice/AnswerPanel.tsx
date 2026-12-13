// 解答欄（右の列／スマホの「解答」タブ）
import { useEffect } from 'preact/hooks';
import type { AnswerValue } from '../../lib/attempt.ts';
import { blankKind, type Question } from '../../lib/schema.ts';
import { jumpToRef, refLabel, refSpeech } from '../../lib/nav.ts';
import { attempt, initPractice, useHydrated, notice, ready, saveState, setAnswer, type PracticeConfig } from './store.ts';
import { Count, LineInput, RuledArea } from './inputs.tsx';

interface Props extends PracticeConfig {
  questions: Question[];
}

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

export function subLabel(q: Question): string {
  const m = q.label.match(/(\(\d+\))$/);
  return m ? m[1] : q.label;
}

export default function AnswerPanel(props: Props) {
  const hydrated = useHydrated();
  useEffect(() => {
    initPractice(props);
  }, []);
  const a = hydrated ? attempt.value : null;
  const isReady = hydrated && ready.value;
  const save = hydrated ? saveState.value : 'idle';
  const ids = a?.questionIds ?? props.questionIds;
  const visible = props.questions.filter((q) => ids.includes(q.id));
  const review = a?.mode === 'review';

  return (
    <div class="answers">
      {hydrated && notice.value && (
        <p class="notice" role="status">
          {notice.value}
        </p>
      )}
      {review && (
        <p class="notice">
          復習モード：前回 × と △ だった {visible.length} 問だけを解きます。
        </p>
      )}
      {groupQuestions(visible).map((g) => (
        <section class="q-group" key={g.major} aria-labelledby={`g-${g.major}`}>
          <h2 class="q-group-title" id={`g-${g.major}`}>
            <span class="q-major">設問{g.major}</span>
            {g.group && <span class="q-group-text">{g.group}</span>}
          </h2>
          {g.items.map((q) => (
            <QuestionBlock key={q.id} q={q} value={a?.answers[q.id]} disabled={!isReady} />
          ))}
        </section>
      ))}
      <p class="save-state muted" aria-live="polite">
        {save === 'saving' ? '保存中…' : save === 'saved' ? '入力は自動で保存されています' : save === 'error' ? '保存できませんでした。ブラウザの設定を確認してください' : '入力は自動で保存されます'}
      </p>
    </div>
  );
}

function RefLinks(props: { refs: string[] }) {
  if (!props.refs.length) return null;
  return (
    <p class="q-refs">
      <span class="q-refs-label">本文の該当箇所へ：</span>
      {props.refs.map((r) => (
        <button type="button" class="ref-link" key={r} onClick={() => jumpToRef(r)} aria-label={`本文の${refSpeech(r)}へ`}>
          {refLabel(r)}
        </button>
      ))}
    </p>
  );
}

function QuestionBlock(props: { q: Question; value: AnswerValue | undefined; disabled: boolean }) {
  const { q } = props;
  const set = (v: AnswerValue) => setAnswer(q.id, v);
  const base = `ans-${q.id}`;
  const label = q.label;
  const refs = q.refs.length ? q.refs : (q.blanks ?? []).map((b) => `blank-${b.id}`);

  let body: preact.ComponentChildren;
  if (q.type === 'blanks') {
    const v = (props.value && typeof props.value === 'object' && !Array.isArray(props.value) ? props.value : {}) as Record<string, string>;
    body = (
      <div class="blanks">
        {q.blanks!.map((b) => {
          const kind = blankKind(b);
          const val = v[b.id] ?? '';
          const onInput = (s: string) => set({ ...v, [b.id]: s });
          const id = `${base}-${b.id}`;
          return (
            <div class="blank-row" key={b.id}>
              <div class="blank-head">
                <button type="button" class="blank-label" onClick={() => jumpToRef(`blank-${b.id}`)} aria-label={`本文の空欄${b.id}へ`}>
                  ［　{b.id}　］
                </button>
                <Count value={val} lines={kind === 'text' ? b.lines : undefined} />
              </div>
              {kind === 'text' ? (
                <RuledArea id={id} value={val} lines={b.lines ?? 1} label={`${label} 空欄${b.id}`} onInput={onInput} />
              ) : (
                <LineInput id={id} value={val} size={kind === 'short' ? 'short' : 'word'} label={`${label} 空欄${b.id}`} onInput={onInput} />
              )}
            </div>
          );
        })}
      </div>
    );
  } else if (q.type === 'choice') {
    const v = typeof props.value === 'string' ? props.value : '';
    body = (
      <div class="choices" role="radiogroup" aria-label={`${label}の解答群`}>
        {q.choices!.map((c) => (
          <label class="choice" key={c.key}>
            <input type="radio" name={base} value={c.key} checked={v === c.key} onChange={() => set(c.key)} />
            <span class="choice-key">{c.key}</span>
            <span class="choice-text">{c.text}</span>
          </label>
        ))}
      </div>
    );
  } else if (q.unordered) {
    const v = Array.isArray(props.value) ? props.value : [];
    body = (
      <div class="unordered">
        <p class="hint muted">順不同で{q.unordered}つ答える</p>
        {Array.from({ length: q.unordered }, (_, i) => {
          const val = v[i] ?? '';
          const onInput = (s: string) => {
            const next = Array.from({ length: q.unordered! }, (_, j) => v[j] ?? '');
            next[i] = s;
            set(next);
          };
          const id = `${base}-${i + 1}`;
          return (
            <div class="unordered-row" key={i}>
              <div class="blank-head">
                <span class="unordered-label">{i + 1}つ目</span>
                <Count value={val} lines={q.type === 'text' ? q.lines : undefined} />
              </div>
              {q.type === 'text' ? (
                <RuledArea id={id} value={val} lines={q.lines ?? 1} label={`${label} ${i + 1}つ目`} onInput={onInput} />
              ) : (
                <LineInput id={id} value={val} size={q.type === 'short' ? 'short' : 'word'} label={`${label} ${i + 1}つ目`} onInput={onInput} />
              )}
            </div>
          );
        })}
      </div>
    );
  } else {
    const v = typeof props.value === 'string' ? props.value : '';
    body = (
      <>
        <div class="blank-head end">
          <Count value={v} lines={q.type === 'text' ? q.lines : undefined} />
        </div>
        {q.type === 'text' ? (
          <RuledArea id={base} value={v} lines={q.lines ?? 1} label={label} onInput={set} />
        ) : (
          <LineInput id={base} value={v} size={q.type === 'short' ? 'short' : 'word'} label={label} onInput={set} />
        )}
      </>
    );
  }

  return (
    <section class="q" id={`q-${q.id}`} tabIndex={-1} aria-labelledby={`ql-${q.id}`}>
      <h3 class="q-label" id={`ql-${q.id}`}>
        <span class="visually-hidden">{q.label}</span>
        <span aria-hidden="true">{subLabel(q)}</span>
        <span class="q-points muted num">{q.points}点</span>
      </h3>
      {q.prompt && <p class="q-prompt">{q.prompt}</p>}
      <RefLinks refs={refs} />
      <fieldset class="q-field" disabled={props.disabled}>
        <legend class="visually-hidden">{q.label}の解答</legend>
        {body}
      </fieldset>
    </section>
  );
}
