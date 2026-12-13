// 問題・結果を共有するボタン。
// スマホなど共有シートがある端末ではそれを開き，ない端末ではリンクのコピー・X・LINE を選べるようにする。
import { useEffect, useRef, useState } from 'preact/hooks';

interface Props {
  path: string; // 共有するページ（サイト内のパス）。URL は開いているサイトのものを使う
  text: string; // URL の前に付ける文
  label?: string; // ボタンの文字
}

export default function ShareButton(props: Props) {
  const [open, setOpen] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const url = () => new URL(props.path, location.origin).href;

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

  const share = async () => {
    setMsg(null);
    const data = { title: 'しくん道場', text: props.text, url: url() };
    if (typeof navigator.share === 'function' && (!navigator.canShare || navigator.canShare(data))) {
      try {
        await navigator.share(data);
        return;
      } catch (e) {
        if ((e as Error).name === 'AbortError') return; // 共有シートを閉じただけ
      }
    }
    setOpen((v) => !v);
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url());
      setMsg('リンクをコピーしました');
    } catch {
      setMsg('コピーできませんでした。アドレス欄のURLをコピーしてください');
    }
    setOpen(false);
  };

  const enc = encodeURIComponent;
  return (
    <div class="share" ref={box}>
      <button type="button" class="btn" aria-expanded={open} aria-haspopup="true" onClick={share}>
        {props.label ?? '共有'}
      </button>
      {open && (
        <div class="share-menu" role="group" aria-label="共有のしかた">
          <button type="button" class="share-item" onClick={copy}>
            リンクをコピー
          </button>
          <a class="share-item" href={`https://x.com/intent/post?text=${enc(props.text)}&url=${enc(url())}`} target="_blank" rel="noopener noreferrer" onClick={() => setOpen(false)}>
            Xでポスト
          </a>
          <a class="share-item" href={`https://line.me/R/share?text=${enc(`${props.text}\n${url()}`)}`} target="_blank" rel="noopener noreferrer" onClick={() => setOpen(false)}>
            LINEで送る
          </a>
        </div>
      )}
      <span class="share-msg muted" role="status">
        {msg}
      </span>
    </div>
  );
}
