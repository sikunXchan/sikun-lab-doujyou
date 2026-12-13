// 本文 ⇔ 設問の移動。PCは2列，スマホはタブ切り替え。
// スマホではページ全体をスクロールするので，タブごとのスクロール位置を覚えて戻す。

export type Tab = 'body' | 'answer';

const MOBILE_QUERY = '(max-width: 1023.98px)';
const scrollPos: Record<Tab, number> = { body: 0, answer: 0 };

export function isMobile(): boolean {
  return window.matchMedia(MOBILE_QUERY).matches;
}

export function currentTab(): Tab {
  return (document.documentElement.dataset.tab as Tab) || 'body';
}

/** タブを切り替える。restore=false なら直後に別の位置へ移動する前提で位置を戻さない */
export function setTab(tab: Tab, restore = true): void {
  const prev = currentTab();
  if (prev === tab) return;
  if (isMobile()) scrollPos[prev] = window.scrollY;
  document.documentElement.dataset.tab = tab;
  document.querySelectorAll<HTMLElement>('[data-tab-button]').forEach((b) => {
    b.setAttribute('aria-selected', String(b.dataset.tabButton === tab));
  });
  if (isMobile() && restore) window.scrollTo(0, scrollPos[tab]);
  window.dispatchEvent(new CustomEvent('tabchange', { detail: tab }));
}

/** 移動先を2秒だけ薄い藍で示す */
export function flash(el: Element): void {
  el.classList.remove('is-flash');
  // 再描画させて，連続で押してもアニメーションを最初からにする
  void (el as HTMLElement).offsetWidth;
  el.classList.add('is-flash');
  window.setTimeout(() => el.classList.remove('is-flash'), 2000);
}

function scrollToEl(el: HTMLElement) {
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  el.scrollIntoView({ block: 'center', behavior: reduce ? 'auto' : 'smooth' });
}

/** 本文の下線・空欄・図表から設問へ */
export function jumpToQuestion(qid: string): void {
  const el = document.getElementById(`q-${qid}`);
  if (!el) return;
  setTab('answer', false);
  scrollToEl(el);
  flash(el);
  const focusTarget = el.querySelector<HTMLElement>('input, textarea, [role="radio"]') ?? el;
  focusTarget.focus({ preventScroll: true });
}

/** 設問から本文の該当箇所へ */
export function jumpToRef(ref: string): void {
  const el = document.getElementById(`ref-${ref}`);
  if (!el) return;
  setTab('body', false);
  scrollToEl(el);
  flash(el);
  const focusTarget = el.querySelector<HTMLElement>('a, button') ?? el;
  if (!focusTarget.hasAttribute('tabindex') && focusTarget === el) el.setAttribute('tabindex', '-1');
  focusTarget.focus({ preventScroll: true });
}

/** 参照名から画面に出す名前 */
const CIRCLED = '①②③④⑤⑥⑦⑧⑨⑩⑪⑫⑬⑭⑮⑯⑰⑱⑲⑳';
export function circled(n: number): string {
  return CIRCLED[n - 1] ?? `(${n})`;
}
export function refLabel(ref: string): string {
  let m: RegExpMatchArray | null;
  if ((m = ref.match(/^u(\d+)$/))) return `下線${circled(Number(m[1]))}`;
  if ((m = ref.match(/^blank-([a-z])$/))) return `空欄${m[1]}`;
  if ((m = ref.match(/^fig(\d+)$/))) return `図${m[1]}`;
  if ((m = ref.match(/^table(\d+)$/))) return `表${m[1]}`;
  return ref;
}
export function refSpeech(ref: string): string {
  const m = ref.match(/^u(\d+)$/);
  return m ? `下線${m[1]}` : refLabel(ref);
}
