// スマホでキーボードが出ているとき，入力中の行が隠れないようにスクロールする。
// 欄が自動で伸びると iOS Safari は追いかけてくれないため，カーソルの位置を測って合わせる。

const MARGIN = 24;

function caretTop(el: HTMLTextAreaElement): number {
  const mirror = document.createElement('div');
  const cs = getComputedStyle(el);
  for (const p of [
    'boxSizing',
    'width',
    'paddingTop',
    'paddingRight',
    'paddingBottom',
    'paddingLeft',
    'borderTopWidth',
    'borderRightWidth',
    'borderBottomWidth',
    'borderLeftWidth',
    'fontFamily',
    'fontSize',
    'fontWeight',
    'lineHeight',
    'letterSpacing',
    'wordBreak',
    'overflowWrap',
    'lineBreak',
  ] as const) {
    mirror.style[p] = cs[p];
  }
  mirror.style.position = 'absolute';
  mirror.style.visibility = 'hidden';
  mirror.style.whiteSpace = 'pre-wrap';
  mirror.style.top = '0';
  mirror.style.left = '-9999px';
  mirror.textContent = el.value.slice(0, el.selectionEnd ?? el.value.length);
  const marker = document.createElement('span');
  marker.textContent = '​';
  mirror.appendChild(marker);
  document.body.appendChild(mirror);
  const top = marker.offsetTop;
  mirror.remove();
  return top;
}

export function keepCaretVisible(el: HTMLTextAreaElement): void {
  const vv = window.visualViewport;
  if (!vv || !window.matchMedia('(max-width: 1023.98px)').matches) return;
  // キーボードが出ていないときは何もしない
  if (window.innerHeight - vv.height < 120) return;
  requestAnimationFrame(() => {
    const lh = parseFloat(getComputedStyle(el).lineHeight) || 32;
    const rect = el.getBoundingClientRect();
    const y = rect.top + caretTop(el);
    const visibleTop = vv.offsetTop + 56; // 上部の帯
    const visibleBottom = vv.offsetTop + vv.height - MARGIN;
    if (y + lh > visibleBottom) window.scrollBy(0, y + lh - visibleBottom);
    else if (y < visibleTop) window.scrollBy(0, y - visibleTop);
  });
}
