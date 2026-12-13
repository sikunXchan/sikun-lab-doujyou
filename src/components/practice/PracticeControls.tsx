// 上部の帯：タイマー（残り 52:14），一時停止・再開，提出
import { useEffect, useRef, useState } from 'preact/hooks';
import { formatClock, isAnswered, remaining } from '../../lib/attempt.ts';
import { attempt, initPractice, useHydrated, now, pause, ready, start, submit, type PracticeConfig } from './store.ts';

export default function PracticeControls(props: PracticeConfig) {
  const hydrated = useHydrated();
  useEffect(() => {
    initPractice(props);
  }, []);
  const dialog = useRef<HTMLDialogElement>(null);
  const [submitting, setSubmitting] = useState(false);

  // hydrate はサーバーのHTMLと同じ状態（読み込み前）で描く。理由は store.ts の useHydrated
  const a = hydrated ? attempt.value : null;
  const isReady = hydrated && ready.value;
  void now.value; // 毎秒の再描画
  const timer = a?.timer;
  const rest = timer ? remaining(timer) : props.limitMs;
  const running = timer?.runningSince != null;
  const started = !!timer && (running || timer.elapsedMs > 0);
  const state = rest < 0 ? 'over' : rest <= 10 * 60_000 ? 'warn' : 'normal';
  const ids = a?.questionIds ?? props.questionIds;
  const unanswered = ids.filter((id) => !isAnswered(a?.answers[id])).length;

  const clockText = rest < 0 ? `超過 ${formatClock(-rest)}` : `残り ${formatClock(rest)}`;

  return (
    <div class="controls">
      <span
        class={`timer timer-${state}`}
        role="timer"
        aria-live="off"
        aria-label={`${clockText}${started && !running ? '（一時停止中）' : ''}`}
      >
        <span class="timer-text num">{clockText}</span>
        {started && !running && <span class="timer-paused">停止中</span>}
      </span>
      {!isReady ? null : running ? (
        <button type="button" class="btn" onClick={pause}>
          一時停止
        </button>
      ) : (
        <button type="button" class="btn" onClick={start}>
          {started ? '再開' : '開始'}
        </button>
      )}
      <button type="button" class="btn btn-ink" disabled={!isReady} onClick={() => dialog.current?.showModal()}>
        提出
      </button>
      <dialog ref={dialog} class="submit-dialog" aria-labelledby="submit-title">
        <h2 id="submit-title" class="dialog-title">提出しますか</h2>
        <p>提出すると解答は編集できなくなり，採点画面に移ります。解答と得点はこの端末に記録されます。</p>
        {unanswered > 0 && <p class="muted">未入力の小問が {unanswered} 問あります。</p>}
        {rest < 0 && <p class="muted">制限時間を {formatClock(-rest)} 超えています。採点結果に「時間外の解答あり」と残ります。</p>}
        <div class="dialog-actions">
          <button type="button" class="btn" onClick={() => dialog.current?.close()}>
            戻る
          </button>
          <button
            type="button"
            class="btn btn-ink"
            disabled={submitting}
            onClick={async () => {
              setSubmitting(true);
              if (!(await submit())) {
                setSubmitting(false);
                dialog.current?.close();
              }
            }}
          >
            提出する
          </button>
        </div>
      </dialog>
    </div>
  );
}
