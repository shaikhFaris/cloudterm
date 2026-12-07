import { randomUUID } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import { db } from 'shared/db/drizzle';
import { getRunningLabCount } from 'shared/db/lab-count';
import { enqueueLab } from 'shared/redis/lab-jobs';
import { findActiveLab, findOwnedLabStatus, insertWorkspace, lockLabOwner } from './lab-repository';
import { findLabRequest, rememberLabRequest } from './lab-idempotency';
import { ApiError } from 'shared/utils/ApiError';

export const getLabStatus = async (userId: string, labId: string) => {
  const lab = await findOwnedLabStatus(userId, labId);
  if (!lab) throw new ApiError(404, 'Lab not found.');
  return lab;
};

export const getActiveLab = (userId: string) => findActiveLab(userId);

async function readLabQueueCounts() {
  const { labQueue } = await import('shared/redis/Queue');
  const { waiting = 0, delayed = 0, prioritized = 0, active = 0 } =
    await labQueue.getJobCounts('waiting', 'delayed', 'prioritized', 'active');

  return { queuedLabs: waiting + delayed + prioritized, pendingLabs: active };
}

let queueCountsRead: ReturnType<typeof readLabQueueCounts> | undefined;

export async function getLabQueueCounts() {
  // Share an unfinished Redis read across dashboard requests, including during reconnects.
  queueCountsRead ??= readLabQueueCounts().finally(() => { queueCountsRead = undefined; });
  const deadline = new AbortController();
  try {
    return await Promise.race([
      queueCountsRead,
      delay(2_000, null, { signal: deadline.signal, ref: false }),
    ]);
  } finally {
    deadline.abort();
  }
}

export async function getLabActivity() {
  const [queue, running] = await Promise.allSettled([getLabQueueCounts(), getRunningLabCount()]);
  return {
    queue: queue.status === 'fulfilled' ? queue.value : null,
    running: running.status === 'fulfilled' ? running.value : null,
  };
}

export const createLab = async (userId: string, idempotencyKey: string) => {
  const lab = await db.transaction(async (tx) => {
    // Serialize creates across tabs and gateway instances, even after Redis expiry.
    if (!await lockLabOwner(tx, userId)) throw new ApiError(401, 'User not authenticated.');
    const previousId = await findLabRequest(userId, idempotencyKey);
    if (previousId) {
      const previousLab = await findOwnedLabStatus(userId, previousId, tx);
      if (previousLab) return previousLab;
    }

    const active = await findActiveLab(userId, tx);
    if (active) {
      await rememberLabRequest(userId, idempotencyKey, active.labId);
      return active;
    }

    // Reuse a reservation left by an aborted transaction rather than changing IDs.
    const workspace = await insertWorkspace(tx, userId, previousId ?? randomUUID());
    if (!workspace) throw new ApiError(500, 'Unable to create lab.');
    await rememberLabRequest(userId, idempotencyKey, workspace.id);
    return { labId: workspace.id, status: workspace.status };
  });

  // Commit first so a fast worker can see the row. The manager also dispatches
  // queued rows to recover a crash or Redis outage at this boundary.
  if (lab.status === 'queued') {
    try {
      await enqueueLab(userId, lab.labId);
    } catch {
      throw new ApiError(503, 'Your lab is queued. Please retry to check its progress.');
    }
  }
  return { ...lab, jobId: lab.labId };
};
