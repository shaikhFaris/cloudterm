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
`/home/learner` exists and is writable. Readiness waits are bounded to 60 seconds,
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

The local deployment script applies the namespace, quota, NetworkPolicy, and RBAC
before the manager Deployment. For other deployments, apply `k8s/lab-namespace.yaml` first.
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

## Lab isolation on GKE

The GKE deployment uses `LAB_RUNTIME=gvisor` and requires `LAB_IMAGE` to be pinned
by SHA-256 digest. The lab image runs as UID and GID `10001` with requests of
256 MiB and a limit of 1 GiB for ephemeral storage. Kubernetes enforces that storage
limit through kubelet measurement and eviction.

For GKE Standard, create a dedicated Sandbox node pool with the checked-in kubelet
configuration. The kubelet PID limit is 1,024 per pod on that pool.

```sh
gcloud container node-pools create cloudterm-labs \
  --cluster="$CLUSTER" --location="$LOCATION" \
  --image-type=cos_containerd --sandbox=type=gvisor \
  --system-config-from-file=gke/lab-node-config.yaml
```

GKE Autopilot provides gVisor and manages its own node settings. Verify network
policy enforcement before rolling out workspaces. GKE Dataplane V2 enforces it by
default. Apply `k8s/lab-namespace.yaml` before starting the manager. Its policy denies
ingress and egress for `app: cloudterm` pods in `cloudterm-labs`. Check for other
policies that allow workspace traffic because Kubernetes combines allow rules.
Terminal access uses `pods/exec` through the Kubernetes API. DNS, HTTP downloads,
and remote Git operations from a lab are blocked by the policy.

Build with `docker build --pull -f docker/Dockerfile.lab -t "$LAB_IMAGE_TAG" docker`,
scan with Trivy, and push to a registry your sandbox nodes can pull from. Set
`LAB_IMAGE_DIGEST` to the full registry reference ending in `@sha256:<digest>`.

```sh
kubectl -n cloudterm create configmap cloudterm-lab-image \
  --from-literal=image="$LAB_IMAGE_DIGEST" --dry-run=client -o yaml | kubectl apply -f -
```

Set the manager image in `k8s/k8s-manager-deployment.yaml` and apply the manifest.
Restart `deployment/k8s-manager-deployment` after changing only the ConfigMap so
its environment reloads. Let existing labs finish before offering new sessions
under the updated settings. Verify a fresh lab uses `gvisor` and the intended image,
its browser shell opens, and peer, metadata, and external network access are blocked.
The lab image workflow rebuilds weekly and fails for fixable high and critical findings.

`bun run deploy:k8s-manager` builds and loads both images for trusted local work on
`kind-kind`. It selects `LAB_RUNTIME=kind` and applies `RuntimeDefault` seccomp to
lab containers. A directly launched local manager also needs `LAB_RUNTIME=kind`
and `LAB_IMAGE` set to the image loaded into kind.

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
