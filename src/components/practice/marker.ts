// 問題文のマーカー。本文の文字を選ぶと小さな帯が出て「マーカー」で線を引ける。
// 引いた所をタップすると「消す／全部消す」。解答と同じく保存はしない（ページを閉じると消える）。

const MARK_CLASS = 'hl';
let seq = 0;

/** range の中の文字（テキストノード）を，本文の中だけ集める */
function textNodesIn(range: Range, root: HTMLElement): Text[] {
  const base = range.commonAncestorContainer;
  const start = base.nodeType === Node.TEXT_NODE ? base.parentNode! : base;
  const walker = document.createTreeWalker(start, NodeFilter.SHOW_TEXT, {
    acceptNode(n) {
      const t = n as Text;
      const el = t.parentElement;
      if (!el || !root.contains(t) || !range.intersectsNode(t)) return NodeFilter.FILTER_REJECT;
      if (!t.data.trim()) return NodeFilter.FILTER_REJECT; // 表の行のあいだの空白など
      if (el.closest('svg, .u-mark, .marker-bar')) return NodeFilter.FILTER_REJECT; // 図の中の文字，下線の番号
      return NodeFilter.FILTER_ACCEPT;
    },
  });
  const nodes: Text[] = [];
  for (let n = walker.nextNode(); n; n = walker.nextNode()) nodes.push(n as Text);
  return nodes;
}

/** 選んだ範囲にマーカーを引く。引いた数を返す */
export function addMarker(range: Range, root: HTMLElement): number {
  const id = String(++seq);
  let count = 0;
  for (const node of textNodesIn(range, root)) {
    if (node.parentElement?.closest(`mark.${MARK_CLASS}`)) continue; // もう引いてある
    const s = node === range.startContainer ? range.startOffset : 0;
    const e = node === range.endContainer ? range.endOffset : node.length;
    if (s >= e) continue;
    let target = node;
    if (e < target.length) target.splitText(e);
    if (s > 0) target = target.splitText(s);
    if (!target.data.trim()) continue;
    const mark = document.createElement('mark');
    mark.className = MARK_CLASS;
    mark.dataset.hl = id;
    target.parentNode!.insertBefore(mark, target);
    mark.appendChild(target);
    count++;
  }
  return count;
}

function unwrap(mark: HTMLElement) {
  const parent = mark.parentNode;
  if (!parent) return;
  while (mark.firstChild) parent.insertBefore(mark.firstChild, mark);
  parent.removeChild(mark);
  parent.normalize();
}

/** 同じときに引いたひとまとまりを消す */
export function removeMarker(mark: HTMLElement, root: HTMLElement) {
  const id = mark.dataset.hl;
  root.querySelectorAll<HTMLElement>(`mark.${MARK_CLASS}[data-hl="${id}"]`).forEach(unwrap);
}

/** 範囲に掛かるマーカーを消す */
export function removeMarkersIn(range: Range, root: HTMLElement): number {
  const marks = [...root.querySelectorAll<HTMLElement>(`mark.${MARK_CLASS}`)].filter((m) => range.intersectsNode(m));
  marks.forEach(unwrap);
  return marks.length;
}

export function removeAllMarkers(root: HTMLElement) {
  root.querySelectorAll<HTMLElement>(`mark.${MARK_CLASS}`).forEach(unwrap);
}

function hasMarkersIn(range: Range, root: HTMLElement) {
  return [...root.querySelectorAll(`mark.${MARK_CLASS}`)].some((m) => range.intersectsNode(m));
}

export function initMarker() {
  const root = document.querySelector<HTMLElement>('.pane-body .body-text');
  if (!root) return;

  const bar = document.createElement('div');
  bar.className = 'marker-bar';
  bar.setAttribute('role', 'toolbar');
  bar.setAttribute('aria-label', 'マーカー');
  bar.hidden = true;
  document.body.appendChild(bar);

  // 帯のボタンを押しても選択が外れないようにする
  bar.addEventListener('pointerdown', (e) => e.preventDefault());
  bar.addEventListener('mousedown', (e) => e.preventDefault());

  let range: Range | null = null; // 選んでいる範囲
  let tapped: HTMLElement | null = null; // タップしたマーカー

  const button = (label: string, onClick: () => void) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = label;
    b.addEventListener('click', onClick);
    return b;
  };
  const hide = () => {
    bar.hidden = true;
    range = null;
    tapped = null;
  };
  const coarse = window.matchMedia('(pointer: coarse)');
  const docked = () => coarse.matches;
  const place = () => {
    if (bar.hidden) return;
    const r = (tapped ?? range)?.getBoundingClientRect();
    if (!r || (r.width === 0 && r.height === 0)) return hide();
    const bw = bar.offsetWidth;
    const bh = bar.offsetHeight;
    const tabbar = document.querySelector<HTMLElement>('.tabbar');
    // タブ（問題文／解答）は position: fixed なので offsetParent では見えているか分からない。位置で測る
    const tr = tabbar?.getBoundingClientRect();
    const bottomLimit = (tr && tr.height > 0 ? Math.min(tr.top, window.innerHeight) : window.innerHeight) - 8;
    if (docked()) {
      // スマホ：OSのメニュー（コピー・調べる…）は選択の上にも下にも出るので，帯は画面の下（タブの上）に固定する
      bar.classList.add('docked');
      bar.style.top = `${bottomLimit - bh - 4}px`;
      bar.style.left = `${(window.innerWidth - bw) / 2}px`;
      return;
    }
    bar.classList.remove('docked');
    let top = r.bottom + 10;
    if (top + bh > bottomLimit) top = r.top - bh - 10;
    top = Math.max(8, Math.min(top, bottomLimit - bh));
    const left = Math.max(8, Math.min(r.left + r.width / 2 - bw / 2, window.innerWidth - bw - 8));
    bar.style.top = `${top}px`;
    bar.style.left = `${left}px`;
  };
  const show = (buttons: HTMLButtonElement[]) => {
    bar.replaceChildren(...buttons);
    bar.hidden = false;
    place();
  };
  const clearSelection = () => window.getSelection()?.removeAllRanges();

  const onSelection = () => {
    const sel = window.getSelection();
    if (!sel || sel.isCollapsed || sel.rangeCount === 0) {
      if (!tapped) hide();
      return;
    }
    const r = sel.getRangeAt(0);
    if (!root.contains(r.commonAncestorContainer) && !r.intersectsNode(root)) return hide();
    if (!textNodesIn(r, root).length) return hide();
    tapped = null;
    range = r.cloneRange();
    const buttons = [
      button('マーカー', () => {
        if (range) addMarker(range, root);
        clearSelection();
        hide();
      }),
    ];
    if (hasMarkersIn(r, root))
      buttons.push(
        button('消す', () => {
          if (range) removeMarkersIn(range, root);
          clearSelection();
          hide();
        }),
      );
    show(buttons);
  };

  let timer: number | undefined;
  document.addEventListener('selectionchange', () => {
    window.clearTimeout(timer);
    timer = window.setTimeout(onSelection, 200);
  });

  // 引いた所をタップしたら「消す／全部消す」（下線・空欄の中は設問への移動を優先する）
  root.addEventListener('click', (e) => {
    const m = (e.target as HTMLElement).closest<HTMLElement>(`mark.${MARK_CLASS}`);
    if (!m || m.closest('.u, .blank')) return;
    if (!window.getSelection()?.isCollapsed) return;
    tapped = m;
    range = null;
    show([
      button('消す', () => {
        if (tapped) removeMarker(tapped, root);
        hide();
      }),
      button('全部消す', () => {
        removeAllMarkers(root);
        hide();
      }),
    ]);
  });
  document.addEventListener('pointerdown', (e) => {
    if (tapped && !bar.contains(e.target as Node) && !(e.target as HTMLElement).closest?.(`mark.${MARK_CLASS}`)) hide();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !bar.hidden) hide();
  });
  document.addEventListener('scroll', () => requestAnimationFrame(place), true);
  window.addEventListener('resize', () => requestAnimationFrame(place));
}
