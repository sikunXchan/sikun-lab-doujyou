// 演習画面の静的な部分（本文）の動き：
// 2列の幅の調整，スマホのタブ，本文→設問の移動，文字の大きさ，図の拡大，キーボード表示中の扱い，マーカー
import { currentTab, isMobile, jumpToQuestion, setTab, type Tab } from '../../lib/nav.ts';
import { initMarker } from './marker.ts';

const SPLIT_KEY = 'shienshi-drill:split';
const SIZE_KEY = 'shienshi-drill:body-size';

function initSplit() {
  const ws = document.getElementById('workspace');
  const div = document.getElementById('divider');
  if (!ws || !div) return;
  const apply = (pct: number) => {
    const v = Math.min(75, Math.max(35, pct));
    ws.style.setProperty('--split', `${v}%`);
    div.setAttribute('aria-valuenow', String(Math.round(v)));
    return v;
  };
  let current = apply(Number(localStorage.getItem(SPLIT_KEY)) || 60);
  const save = () => localStorage.setItem(SPLIT_KEY, String(Math.round(current)));

  div.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    div.setPointerCapture(e.pointerId);
    div.classList.add('is-dragging');
    const rect = ws.getBoundingClientRect();
    const move = (ev: PointerEvent) => {
      current = apply(((ev.clientX - rect.left) / rect.width) * 100);
    };
    const up = () => {
      div.classList.remove('is-dragging');
      div.removeEventListener('pointermove', move);
      div.removeEventListener('pointerup', up);
      div.removeEventListener('pointercancel', up);
      save();
    };
    div.addEventListener('pointermove', move);
    div.addEventListener('pointerup', up);
    div.addEventListener('pointercancel', up);
  });
  div.addEventListener('keydown', (e) => {
    const step = e.shiftKey ? 10 : 2;
    if (e.key === 'ArrowLeft') current = apply(current - step);
    else if (e.key === 'ArrowRight') current = apply(current + step);
    else if (e.key === 'Home') current = apply(60);
    else return;
    e.preventDefault();
    save();
  });
  div.addEventListener('dblclick', () => {
    current = apply(60);
    save();
  });
}

function initTabs() {
  document.documentElement.dataset.tab = 'body';
  document.querySelectorAll<HTMLButtonElement>('[data-tab-button]').forEach((b) => {
    b.addEventListener('click', () => setTab(b.dataset.tabButton as Tab));
  });
  const tablist = document.querySelector('[role="tablist"]');
  tablist?.addEventListener('keydown', (e) => {
    const k = (e as KeyboardEvent).key;
    if (k !== 'ArrowLeft' && k !== 'ArrowRight') return;
    const next: Tab = currentTab() === 'body' ? 'answer' : 'body';
    setTab(next);
    document.querySelector<HTMLElement>(`[data-tab-button="${next}"]`)?.focus();
  });
}

function initRefs() {
  const body = document.getElementById('pane-body');
  body?.addEventListener('click', (e) => {
    const t = e.target as HTMLElement;
    const ref = t.closest<HTMLElement>('.u, .blank');
    if (!ref || !ref.dataset.to) return;
    // 文字を選んだ（マーカーを引こうとした）ときは移動しない
    if (!window.getSelection()?.isCollapsed) return;
    e.preventDefault();
    jumpToQuestion(ref.dataset.to);
  });
}

function initFontSize() {
  const article = document.querySelector<HTMLElement>('.body-text');
  const buttons = document.querySelectorAll<HTMLButtonElement>('[data-size-button]');
  if (!article) return;
  const apply = (s: string) => {
    article.dataset.size = s;
    buttons.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.sizeButton === s)));
  };
  apply(localStorage.getItem(SIZE_KEY) || 'm');
  buttons.forEach((b) =>
    b.addEventListener('click', () => {
      apply(b.dataset.sizeButton!);
      localStorage.setItem(SIZE_KEY, b.dataset.sizeButton!);
    }),
  );
}

function initZoom() {
  const dialog = document.getElementById('zoom') as HTMLDialogElement | null;
  if (!dialog) return;
  const body = dialog.querySelector<HTMLElement>('.zoom-body')!;
  const title = dialog.querySelector<HTMLElement>('.zoom-title')!;
  let zoom = 1;
  let opener: HTMLElement | null = null;
  const setZoom = (z: number) => {
    zoom = Math.min(4, Math.max(1, z));
    body.style.setProperty('--zoom', String(zoom));
  };
  const open = (frame: HTMLElement) => {
    const svg = frame.querySelector('svg');
    if (!svg) return;
    opener = frame;
    body.replaceChildren(svg.cloneNode(true));
    title.textContent = frame.dataset.zoomTitle ?? '';
    setZoom(isMobile() ? 1.6 : 1);
    dialog.showModal();
  };
  document.addEventListener('click', (e) => {
    const f = (e.target as HTMLElement).closest<HTMLElement>('[data-zoom]');
    if (f) open(f);
  });
  document.addEventListener('keydown', (e) => {
    const f = (e.target as HTMLElement).closest?.<HTMLElement>('[data-zoom]');
    if (f && (e.key === 'Enter' || e.key === ' ')) {
      e.preventDefault();
      open(f);
    }
  });
  dialog.querySelector('[data-zoom-in]')?.addEventListener('click', () => setZoom(zoom + 0.5));
  dialog.querySelector('[data-zoom-out]')?.addEventListener('click', () => setZoom(zoom - 0.5));
  dialog.querySelector('[data-zoom-close]')?.addEventListener('click', () => dialog.close());
  dialog.addEventListener('close', () => opener?.focus());

  // 2本指のピンチで拡大・縮小
  const pts = new Map<number, { x: number; y: number }>();
  let startDist = 0;
  let startZoom = 1;
  const dist = () => {
    const [a, b] = [...pts.values()];
    return Math.hypot(a.x - b.x, a.y - b.y);
  };
  body.addEventListener('pointerdown', (e) => {
    if (e.pointerType !== 'touch') return;
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pts.size === 2) {
      startDist = dist();
      startZoom = zoom;
    }
  });
  body.addEventListener('pointermove', (e) => {
    if (!pts.has(e.pointerId)) return;
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pts.size === 2 && startDist > 0) setZoom(startZoom * (dist() / startDist));
  });
  const end = (e: PointerEvent) => {
    pts.delete(e.pointerId);
    if (pts.size < 2) startDist = 0;
  };
  body.addEventListener('pointerup', end);
  body.addEventListener('pointercancel', end);
  // iOS Safari のページ全体のピンチ（gesture）を図の拡大に回す
  body.addEventListener('gesturestart', (e) => e.preventDefault());
}

function initKeyboard() {
  // スマホでキーボードが出ている間（入力欄にフォーカスがある間）は下のタブを隠す
  const isField = (el: EventTarget | null) =>
    el instanceof HTMLElement && (el.tagName === 'TEXTAREA' || (el.tagName === 'INPUT' && (el as HTMLInputElement).type === 'text'));
  document.addEventListener('focusin', (e) => {
    if (isMobile() && isField(e.target)) document.documentElement.classList.add('kbd');
  });
  document.addEventListener('focusout', (e) => {
    if (isField(e.target)) document.documentElement.classList.remove('kbd');
  });
}

initSplit();
initTabs();
initRefs();
initFontSize();
initZoom();
initKeyboard();
initMarker();
