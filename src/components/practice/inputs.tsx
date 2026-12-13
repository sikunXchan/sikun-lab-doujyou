// 解答欄の部品
import { useLayoutEffect, useRef } from 'preact/hooks';
import { charCount } from '../../lib/attempt.ts';
import { keepCaretVisible } from './caret.ts';

/** 記述式：答案用紙のような罫線入りの欄。指定行数を超えた分は罫線の外に続く */
export function RuledArea(props: { id: string; value: string; lines: number; label: string; onInput: (v: string) => void }) {
  const ref = useRef<HTMLTextAreaElement>(null);
  const fit = () => {
    const el = ref.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight}px`;
  };
  useLayoutEffect(fit, [props.value]);
  useLayoutEffect(() => {
    // 幅が変わると折り返しが変わるので高さを合わせ直す
    const ro = new ResizeObserver(fit);
    if (ref.current) ro.observe(ref.current);
    return () => ro.disconnect();
  }, []);
  return (
    <div class="ruled" style={{ '--lines': props.lines }}>
      <textarea
        ref={ref}
        id={props.id}
        class="ruled-input"
        rows={props.lines}
        value={props.value}
        aria-label={props.label}
        spellcheck={false}
        autocomplete="off"
        onInput={(e) => {
          const el = e.currentTarget;
          props.onInput(el.value);
          fit();
          keepCaretVisible(el);
        }}
        onFocus={(e) => keepCaretVisible(e.currentTarget)}
      />
    </div>
  );
}

/** 字句・短答：1行の欄 */
export function LineInput(props: {
  id: string;
  value: string;
  label: string;
  size: 'word' | 'short';
  onInput: (v: string) => void;
}) {
  return (
    <div class={`line line-${props.size}`}>
      <input
        id={props.id}
        class="line-input"
        type="text"
        value={props.value}
        aria-label={props.label}
        spellcheck={false}
        autocomplete="off"
        enterKeyHint="next"
        onInput={(e) => props.onInput(e.currentTarget.value)}
      />
    </div>
  );
}

export function Count(props: { value: string; lines?: number }) {
  return (
    <span class="count num" aria-hidden="true">
      {props.lines ? `解答欄 ${props.lines}行　` : ''}
      {charCount(props.value)}字
    </span>
  );
}
