import { describe, expect, it } from 'vitest';
import { createAttempt, upgradeAttempt } from '../src/lib/attempt.ts';
import { makeBackup, mergeAttempts, parseBackup, shouldRemindExport } from '../src/lib/backup.ts';

describe('書き出し・読み込み', () => {
  it('書き出したものを読み込める', () => {
    const a = createAttempt('01/q1', ['1-1'], 1000);
    const r = parseBackup(JSON.stringify(makeBackup([a])));
    expect(r.ok && r.backup.attempts[0].id).toBe(a.id);
  });
  it('形式の違うファイルは断る', () => {
    expect(parseBackup('{"app":"other"}').ok).toBe(false);
    expect(parseBackup('not json').ok).toBe(false);
  });
  it('同じidは更新日時の新しいほうを残す', () => {
    const a = createAttempt('01/q1', [], 1, { now: 1 });
    const newer = { ...a, updatedAt: 99 };
    const b = createAttempt('01/q1', [], 1);
    const r = mergeAttempts([a], [newer, b]);
    expect(r.added).toBe(1);
    expect(r.updated).toBe(1);
    expect(r.merged.find((x) => x.id === a.id)?.updatedAt).toBe(99);
  });
  it('最後の書き出しから30日で一度だけ知らせる', () => {
    const day = 86400_000;
    const at = [{ createdAt: 0 }];
    expect(shouldRemindExport({}, at, 29 * day).remind).toBe(false);
    const r = shouldRemindExport({}, at, 31 * day);
    expect(r.remind).toBe(true);
    expect(shouldRemindExport({ exportReminderShownFor: r.base }, at, 40 * day).remind).toBe(false);
    expect(shouldRemindExport({ lastExportAt: 35 * day }, at, 40 * day).remind).toBe(false);
    expect(shouldRemindExport({}, [], 99 * day).remind).toBe(false);
  });
});

describe('シリーズ導入前の記録', () => {
  it('"01/q1" の記録を "scenario/01/q1" として読む', () => {
    const old = { ...createAttempt('01/q1', ['1-1'], 60_000), updatedAt: 1 };
    const r = parseBackup(JSON.stringify(makeBackup([old], 2)));
    expect(r.ok && r.backup.attempts[0].problemId).toBe('scenario/01/q1');
  });
  it('いまの形のidはそのまま', () => {
    expect(upgradeAttempt({ problemId: 'scenario/01/q1' }).problemId).toBe('scenario/01/q1');
    expect(upgradeAttempt({ problemId: 'network/02/q3' }).problemId).toBe('network/02/q3');
  });
});
