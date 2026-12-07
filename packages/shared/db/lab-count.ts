import { eq, lt } from 'drizzle-orm';
import { db } from './drizzle';
import { labCountTable } from './schema/schema';

const RUNNING_LAB_COUNT_ID = 1;

export async function saveRunningLabCount(runningLabs: number, observedAt: Date): Promise<void> {
  await db.insert(labCountTable)
    .values({ id: RUNNING_LAB_COUNT_ID, runningLabs, observedAt })
    .onConflictDoUpdate({
      target: labCountTable.id,
      set: { runningLabs, observedAt },
      setWhere: lt(labCountTable.observedAt, observedAt),
    });
}

export async function getRunningLabCount() {
  const [snapshot] = await db
    .select({ runningLabs: labCountTable.runningLabs, observedAt: labCountTable.observedAt })
    .from(labCountTable)
    .where(eq(labCountTable.id, RUNNING_LAB_COUNT_ID));
  return snapshot ?? null;
}
