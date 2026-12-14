// 問題と解答をテキストで共有するボタン。コピー・ファイル保存・（スマホなら）ほかのアプリへ送る を選ぶ。
import { useEffect, useRef, useState } from 'preact/hooks';

interface Props {
  label: string;
  text: () => string; // 押したときに作る
  fileName: string; // 拡張子なし
}

export default function ShareTextButton(props: Props) {
  const [open, setOpen] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [canShare, setCanShare] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => setCanShare(typeof navigator.share === 'function'), []);

  useEffect(() => {
    if (!open) return;
    const close = (e: Event) => {
      if (e instanceof KeyboardEvent ? e.key === 'Escape' : !box.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', close);
    document.addEventListener('keydown', close);
    return () => {
      document.removeEventListener('pointerdown', close);
      document.removeEventListener('keydown', close);
    };
  }, [open]);

  const done = (m: string) => {
    setMsg(m);
    setOpen(false);
  };
  const copy = async () => {
    const t = props.text();
    try {
      await navigator.clipboard.writeText(t);
      done(`コピーしました（${t.length.toLocaleString()}字）`);
    } catch {
      done('コピーできませんでした。ファイルで保存してください');
    }
  };
  const file = () => new File([props.text()], `${props.fileName}.md`, { type: 'text/markdown' });
  const save = () => {
    const url = URL.createObjectURL(file());
    const a = document.createElement('a');
    a.href = url;
    a.download = `${props.fileName}.md`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    done('ファイルを保存しました');
  };
  const send = async () => {
    setOpen(false);
    try {
      const f = file();
      if (navigator.canShare?.({ files: [f] })) await navigator.share({ files: [f], title: props.fileName });
      else await navigator.share({ text: props.text() });
    } catch (e) {
      if ((e as Error).name !== 'AbortError') setMsg('送れませんでした。コピーかファイルの保存を使ってください');
    }
  };

  return (
    <div class="share" ref={box}>
      <button type="button" class="btn" aria-expanded={open} aria-haspopup="true" onClick={() => (setMsg(null), setOpen((v) => !v))}>
        {props.label}
      </button>
      {open && (
        <div class="share-menu" role="group" aria-label={props.label}>
          <button type="button" class="share-item" onClick={copy}>
            テキストをコピー
          </button>
          <button type="button" class="share-item" onClick={save}>
            ファイルで保存（.md）
          </button>
          {canShare && (
            <button type="button" class="share-item" onClick={send}>
              ほかのアプリへ送る
            </button>
          )}
        </div>
      )}
      <span class="share-msg muted" role="status">
        {msg}
      </span>
    </div>
  );
}
