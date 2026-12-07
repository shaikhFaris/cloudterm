import { saveRunningLabCount } from 'shared/db/lab-count';
import { k8sApi } from './k8s';
import { NAMESPACE } from './k8sConfig';
import { isPodReady, requestTimeout } from './pod-lifecycle';

export async function refreshRunningLabCount(): Promise<void> {
  // Capture when the poll starts so a slow request cannot overwrite a newer poll.
  const observedAt = new Date();
  const { items } = await k8sApi.listNamespacedPod(
    {
      namespace: NAMESPACE,
      labelSelector: 'app=cloudterm,workspaceId',
      fieldSelector: 'status.phase=Running',
    },
    requestTimeout(),
  );
  await saveRunningLabCount(items.filter(isPodReady).length, observedAt);
}

export async function startLabCountWorker(intervalMs = 5_000): Promise<void> {
  while (true) {
    try {
      await refreshRunningLabCount();
    } catch (error) {
      console.error('Failed to refresh the running lab count:', error);
    }
    await Bun.sleep(intervalMs);
  }
}
