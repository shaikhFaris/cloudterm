# Workspace lifecycle

The API gateway creates the workspace row as `queued` and submits its ID and
owner to BullMQ. The manager updates that row; it never inserts another workspace.
The gateway commits the row before submitting the job. A dispatcher checks up to
100 oldest queued rows every ten seconds and submits them using the workspace UUID
as the BullMQ job ID. Duplicate submissions are deduplicated while a job exists;
replayed jobs also check the persisted workspace state before provisioning.
This recovers a gateway crash or queue outage between commit and submission.

- `queued`: provisioning is pending, the pod is not ready, or another attempt is scheduled.
- `running`: Kubernetes reports phase `Running` and condition `Ready=True` with no deletion timestamp.
- `deleted`: the pod has been confirmed absent. The existing three database states are retained.

Provisioning checks ownership, reuses a matching pod on a 409 retry, waits for
readiness, and conditionally updates only active rows. A late completion cannot
revive a deleted workspace. The terminal has an exec readiness probe checking that
`/workspace` exists and is writable. Readiness waits are bounded to 60 seconds,
with one-second polling and a ten-second cap on individual Kubernetes requests.
`ACTIVE_DEADLINE_SECONDS` configures the pod lifetime.

Failed provisioning is returned to the job processor as an error so BullMQ retries
instead of falsely completing the job. New jobs use three attempts with exponential
backoff starting at one second. After the final failed attempt, the row becomes
`deleted` only if the manager confirms that no pod remains.

## Lab pod quota

The `cloudterm-labs` namespace has a Kubernetes `ResourceQuota` for 20 non-terminal
pods. Change `spec.hard.pods` in `k8s/lab-namespace.yaml` to adjust the cap.
When the quota blocks a new pod, the worker delays that job for five seconds and
leaves the lab `queued` without spending a provisioning attempt.

The local deployment script applies the namespace, quota, and RBAC before the
manager Deployment. For other deployments, apply `k8s/lab-namespace.yaml` first.
The manager runs in `cloudterm` as `cloudterm-worker`. `K8S_NAMESPACE` selects the
lab namespace. For local token creation, `K8S_SA_NAMESPACE` selects the service
account's namespace and defaults to `cloudterm`.

When upgrading a deployment that creates labs in `cloudterm`, let those sessions
finish before switching the manager to `cloudterm-labs`.

The BullMQ worker provisions up to two labs concurrently per manager replica.
A separate loop counts Ready lab pods every five seconds and saves the last
successful observation to PostgreSQL. The gateway serves this snapshot for
display. Apply the shared database migrations before rolling out the manager and
gateway.

## Cleanup and reconciliation

Every ten seconds, cleanup lists managed pods in the configured namespace. Terminal
or terminating pods are deleted with a UID precondition, then polled for up to
30 seconds until Kubernetes returns 404. Only then is their matching row marked
`deleted`. A failed deletion or an API outage never marks a live pod deleted.
Running rows whose pods are missing from the list are checked individually before
being marked deleted. This repairs manual deletions and database failures that
occurred after pod removal. Each cleanup is idempotent and independent failures
are logged without blocking other pods.

Database and queue operations are separate systems; queued rows provide durable
dispatch intent, without introducing a separate lifecycle event log. Reconciliation
uses polling, so status is eventually consistent. Exhausted job errors remain in
BullMQ; a distinct `failed` application status would require a schema change.

Run `bun test packages/k8s-manager/tests` from the repository root. Tests mock the
Kubernetes API and database operations; they do not create pods or mutate a database.
