// 記録のJSON書き出し・読み込み（端末の移し替え用）
import { z } from 'zod';
import { upgradeAttempt, type Attempt } from './attempt.ts';

const gradeSchema = z.object({
  checks: z.array(z.boolean()),
  mark: z.enum(['o', 'd', 'x']).nullable(),
  partial: z.number().nullable().optional(), // 旧形式（△の点を手で入れていたころ）。いまは使わない
  auto: z.boolean().optional(),
  ai: z.boolean().optional(),
});

const answerSchema = z.union([z.string(), z.array(z.string()), z.record(z.string(), z.string())]);

export const attemptSchema = z.object({
  id: z.string().min(1),
  problemId: z.string().min(1),
  mode: z.enum(['normal', 'review']),
  questionIds: z.array(z.string()),
  parentId: z.string().optional(),
  createdAt: z.number(),
  updatedAt: z.number(),
  status: z.enum(['in-progress', 'submitted']),
  answers: z.record(z.string(), answerSchema),
  overtimeQids: z.array(z.string()),
  timer: z.object({
    limitMs: z.number(),
    elapsedMs: z.number(),
    runningSince: z.number().nullable(),
    lastBeat: z.number().nullable(),
  }),
  submittedAt: z.number().optional(),
  durationMs: z.number().optional(),
  grades: z.record(z.string(), gradeSchema),
  gradedAt: z.number().optional(),
});

export const backupSchema = z.object({
  app: z.literal('shienshi-drill'),
  version: z.literal(1),
  exportedAt: z.number(),
  attempts: z.array(attemptSchema),
});

export type Backup = z.infer<typeof backupSchema>;

export function makeBackup(attempts: Attempt[], now = Date.now()): Backup {
  return { app: 'shienshi-drill', version: 1, exportedAt: now, attempts };
}

export function parseBackup(text: string): { ok: true; backup: Backup } | { ok: false; message: string } {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return { ok: false, message: 'JSONとして読めないファイルです。' };
  }
  const r = backupSchema.safeParse(json);
  if (!r.success) return { ok: false, message: 'このサイトで書き出した記録ではないか，形式が壊れています。' };
  return { ok: true, backup: { ...r.data, attempts: r.data.attempts.map(upgradeAttempt) } };
}

/** 取り込み：同じidは更新日時の新しいほうを残す */
export function mergeAttempts(current: Attempt[], incoming: Attempt[]): { merged: Attempt[]; added: number; updated: number } {
  const map = new Map(current.map((a) => [a.id, a]));
  let added = 0;
  let updated = 0;
  for (const a of incoming) {
    const cur = map.get(a.id);
    if (!cur) {
      map.set(a.id, a);
      added++;
    } else if (a.updatedAt > cur.updatedAt) {
      map.set(a.id, a);
      updated++;
    }
  }
  return { merged: [...map.values()], added, updated };
}

/** 書き出しを促すか（最後に書き出してから30日。書き出したことがなければ最初の記録から30日） */
export const EXPORT_REMIND_DAYS = 30;
export function shouldRemindExport(
  s: { lastExportAt?: number; exportReminderShownFor?: number },
  attempts: Pick<Attempt, 'createdAt'>[],
  now = Date.now(),
): { remind: boolean; base?: number } {
  if (attempts.length === 0) return { remind: false };
  const base = s.lastExportAt ?? Math.min(...attempts.map((a) => a.createdAt));
  if (now - base < EXPORT_REMIND_DAYS * 86400_000) return { remind: false };
  if (s.exportReminderShownFor === base) return { remind: false };
  return { remind: true, base };
}
