'use client';

import z from 'zod';
import { api } from './api-client';

const labSchema = z.object({
  labId: z.uuid(),
  status: z.enum(['queued', 'running', 'deleted']),
  expiresAt: z.iso.datetime({ offset: true }).nullable().optional(),
});
export type Lab = z.infer<typeof labSchema>;

const runningLabCountSchema = z.object({
  runningLabs: z.number().int().nonnegative(),
  observedAt: z.iso.datetime({ offset: true }),
}).nullable();

const labActivitySchema = z.object({
  queue: z.object({
    queuedLabs: z.number().int().nonnegative(),
    pendingLabs: z.number().int().nonnegative(),
  }).nullable(),
  running: runningLabCountSchema,
});
export type LabActivity = z.infer<typeof labActivitySchema>;

export async function createLab(idempotencyKey: string): Promise<Lab> {
  const { data } = await api.post('/labs/create', {}, { headers: { 'Idempotency-Key': idempotencyKey } });
  return labSchema.parse(data);
}

export async function getActiveLab(signal?: AbortSignal): Promise<Lab | null> {
  const { data } = await api.get('/labs/active', { signal });
  return data === null ? null : labSchema.parse(data);
}

export async function getRunningLabCount(signal?: AbortSignal) {
  const { data } = await api.get('/labs/running-count', { signal });
  return runningLabCountSchema.parse(data);
}

export async function getLabActivity(signal?: AbortSignal): Promise<LabActivity> {
  const { data } = await api.get('/labs/activity', { signal });
  return labActivitySchema.parse(data);
}

export async function getLabStatus(labId: string, signal?: AbortSignal): Promise<Lab> {
  const id = z.uuid().parse(labId);
  const { data } = await api.get(`/labs/${id}/status`, { signal });
  const lab = labSchema.parse(data);
  if (lab.labId !== id) throw new Error('Unexpected lab status response.');
  return lab;
}

export function labPollInterval(lab?: Lab | null): number | false {
  if (!lab || lab.status === 'deleted') return false;
  return lab.status === 'queued' ? 2_000 : 5_000;
}
