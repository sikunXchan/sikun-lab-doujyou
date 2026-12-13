// ブラウザ内の保存（IndexedDB）。受験記録と設定を分けて持つ。
import { createStore, del, get, set, values, setMany } from 'idb-keyval';
import { upgradeAttempt, type Attempt } from './attempt.ts';

const attemptsStore = typeof indexedDB !== 'undefined' ? createStore('shienshi-drill', 'attempts') : undefined;
const settingsStore = typeof indexedDB !== 'undefined' ? createStore('shienshi-drill-settings', 'settings') : undefined;

export async function getAttempt(id: string): Promise<Attempt | undefined> {
  const a = await get<Attempt>(id, attemptsStore);
  return a && upgradeAttempt(a);
}

export async function putAttempt(a: Attempt): Promise<void> {
  await set(a.id, a, attemptsStore);
}

export async function putAttempts(list: Attempt[]): Promise<void> {
  await setMany(
    list.map((a) => [a.id, a]),
    attemptsStore,
  );
}

export async function deleteAttempt(id: string): Promise<void> {
  await del(id, attemptsStore);
}

/** 提出した記録の一覧（新しい順）。以前の版が保存していた「途中の解答」は含めない */
export async function listAttempts(): Promise<Attempt[]> {
  const all = (await values<Attempt>(attemptsStore)).filter((a) => a.status === 'submitted').map(upgradeAttempt);
  return all.sort((a, b) => b.createdAt - a.createdAt);
}

export async function attemptsFor(problemId: string): Promise<Attempt[]> {
  return (await listAttempts()).filter((a) => a.problemId === problemId);
}

export interface Settings {
  lastExportAt?: number;
  exportReminderShownFor?: number; // 知らせたときの基準時刻（同じ期間に2回知らせない）
}

export async function getSettings(): Promise<Settings> {
  return (await get<Settings>('settings', settingsStore)) ?? {};
}

export async function updateSettings(patch: Partial<Settings>): Promise<Settings> {
  const next = { ...(await getSettings()), ...patch };
  await set('settings', next, settingsStore);
  return next;
}

/** 保存データを消されにくくする（iPhoneのSafari対策） */
export async function requestPersistence(): Promise<boolean | undefined> {
  try {
    if (!navigator.storage?.persist) return undefined;
    if (await navigator.storage.persisted()) return true;
    return await navigator.storage.persist();
  } catch {
    return undefined;
  }
}
