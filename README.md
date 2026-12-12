# CloudTerm

CloudTerm gives each user a temporary Ubuntu terminal in the browser. Sign in with GitHub, click **Start new lab**, and use Bash, Python, Git, or the bundled editors in a Kubernetes pod. A countdown shows how much time is left, and CloudTerm removes the pod when the session ends.

The project explores what it takes to turn a browser click into a real shell. It covers durable job submission, safe retries, pod readiness, live terminal I/O, and cleanup after a timeout or failed provisioning attempt.

- [Architecture](#architecture)
- [Lab lifecycle](#lab-lifecycle)
- [Workspace isolation](#workspace-isolation)
- [Run locally](#run-locally)
- [License](#license)

## Architecture

```mermaid
flowchart TB
    Browser["Browser · xterm.js"]
    Web["Next.js · Dashboard"]
    Gateway["API gateway · Express and Socket.IO"]
    Database[("PostgreSQL · Sessions and lab state")]
    Queue[("Redis · BullMQ")]
    Manager["Kubernetes manager · Worker and terminal bridge"]
    API["Kubernetes API"]
    Lab["Ubuntu lab pod"]

    Browser <-->|"Dashboard and REST"| Web
    Web <-->|"REST and OAuth callback"| Gateway
    Browser <-->|"Terminal WebSocket"| Gateway
    Gateway <-->|"Sessions and lab records"| Database
    Gateway -->|"Submit lab jobs"| Queue
    Queue -->|"Deliver jobs"| Manager
    Gateway <-->|"Terminal stream"| Manager
    Manager <-->|"Recover jobs and record lab state"| Database
    Manager <-->|"Pod lifecycle and exec"| API
    API <--> Lab
```

| Component | Responsibility |
| --- | --- |
| [Web](packages/web) | Next.js dashboard, GitHub sign-in UI, lab activity, countdown, and xterm.js terminal. Next.js forwards REST requests to the gateway. |
| [API gateway](packages/api-gateway) | Handles GitHub OAuth and sessions, checks workspace ownership, submits lab jobs, and relays browser terminal traffic. |
| [Kubernetes manager](packages/k8s-manager) | Runs the BullMQ worker, provisions lab pods, opens exec sessions, and reconciles Kubernetes with the database. |
| [Shared package](packages/shared) | Drizzle schema and migrations, queue helpers, and the terminal message types. |
| [Container images](docker) and [cluster manifests](k8s) | Build the Ubuntu lab, gateway, and manager images. Define Kubernetes services, the lab namespace, quota, and permissions. |

The browser opens a Socket.IO connection directly to the gateway. The gateway verifies the session, lab ownership, and expiry. It forwards input and terminal resize events to the manager, which opens a Kubernetes exec stream into the pod and sends shell output back. The lab pod needs no public IP or Kubernetes Service.

## Lab lifecycle

PostgreSQL records each workspace as `queued`, `running`, or `deleted`.

1. **Request.** The gateway locks the user's database row and either returns the existing active workspace or creates a queued row. Idempotency keys let a retry recover the same workspace.
2. **Dispatch.** The gateway commits the workspace row and submits a BullMQ job with the workspace UUID as its job ID. The manager also scans queued rows and resubmits missing jobs. This recovers a crash or Redis outage between the database commit and the queue submission. The BullMQ worker provisions pods in both cases.
3. **Provision.** Each manager replica processes up to two jobs concurrently. A retry can reuse a matching pod after checking its ownership. The manager waits for the pod to be Running and Ready before updating the workspace to `running`. When the lab quota is full, the worker delays the job without spending a provisioning attempt.
4. **Expire and clean up.** The pod has a five-minute lifetime by default. Cleanup removes terminated pods and marks workspaces `deleted` after confirming that their pods are gone. It also checks for pods that disappeared outside the normal cleanup path.

The dashboard's **Queued** and **Pending** figures come from BullMQ. Queued counts jobs waiting, delayed, or prioritized. Pending counts active jobs, including jobs waiting for a pod to become ready. **Running** comes from a database snapshot of Ready lab pods that the manager refreshes every five seconds. This keeps dashboard polling off the Kubernetes API. The figures are sampled separately and can briefly overlap.

Kubernetes enforces the default **20-pod cap** through the [lab namespace quota](k8s/lab-namespace.yaml). The running count is for display. [The manager README](packages/k8s-manager/README.md) covers retry, readiness, and reconciliation details.

## Workspace isolation

- The GKE setup runs lab pods with gVisor and requires a digest-pinned lab image. Local kind uses the default container runtime and the `RuntimeDefault` seccomp profile.
- Lab containers run as UID/GID `10001`, drop Linux capabilities, block privilege escalation, and receive no Kubernetes service account token.
- The lab namespace includes a deny-all ingress and egress NetworkPolicy for lab pods. On clusters that enforce it, lab commands can work with local files and tools, while downloads and remote Git operations are blocked. The terminal uses Kubernetes exec.
- Kubernetes applies CPU, memory, and ephemeral storage limits and a pod deadline. Lab files are ephemeral and disappear when the pod is deleted.

The [GKE configuration](gke) and [Kubernetes manifests](k8s) live in this repository. This README covers trusted local development. The GKE deployment walkthrough is planned as a separate article.

## Run locally

This setup runs PostgreSQL, Redis, and the manager in a local kind cluster. The gateway and Next.js run on your machine. Use a Bash shell and have Git, Bun 1.3.14 or newer, Node.js, a running Docker engine, kind, and kubectl installed. The first lab image build downloads Ubuntu packages and shell tools.

### 1. Configure GitHub sign-in

Clone the repository, install dependencies, and copy the environment templates.

```sh
git clone https://github.com/shaikhFaris/cloudterm.git
cd cloudterm
bun install --frozen-lockfile
cp .env.example .env
cp packages/web/.env.example packages/web/.env.local
```

Create a **GitHub OAuth App** with homepage `http://localhost:3000` and authorization callback `http://localhost:3000/api/v1/auth/github/callback`. Copy its client ID and client secret into the root `.env`.

Replace both JWT signing secrets with different random values and set `SHARED_KEY` to a third random value of at least 32 characters. Generate each value with the following command.

```sh
bun -p 'require("node:crypto").randomBytes(32).toString("hex")'
```

Keep the local database, frontend, and OAuth URLs from `.env.example`. Add the local Redis and manager addresses to the root `.env`.

```dotenv
REDIS_HOST=127.0.0.1
K8S_MANAGER_URL=http://127.0.0.1:3501
```

Use `localhost` for both browser-facing URLs so the browser sends the session cookies to the gateway's WebSocket endpoint.

### 2. Start the local cluster and its dependencies

The checked-in manager deploy script targets the default kind cluster named `kind`. These commands assume a fresh local cluster.

```sh
kind create cluster --name kind
kubectl --context kind-kind create namespace cloudterm
kubectl --context kind-kind create namespace cloudterm-api-gateway
kubectl --context kind-kind -n cloudterm create serviceaccount cloudterm-worker

kubectl --context kind-kind -n cloudterm run postgres --image=postgres:17 --port=5432 \
  --env=POSTGRES_USER=postgres --env=POSTGRES_PASSWORD=pass123 --env=POSTGRES_DB=mydb
kubectl --context kind-kind -n cloudterm expose pod postgres --port=5432

kubectl --context kind-kind apply -f k8s/redis-deployment.yaml -f k8s/redis-service.yaml
kubectl --context kind-kind -n cloudterm-api-gateway rollout status deployment/redis --timeout=180s
kubectl --context kind-kind -n cloudterm wait --for=condition=Ready pod/postgres --timeout=180s
kubectl --context kind-kind -n cloudterm exec postgres -- pg_isready -h 127.0.0.1
```

Once PostgreSQL accepts connections, keep the two port-forwards open in separate terminals.

```sh
kubectl --context kind-kind -n cloudterm port-forward svc/postgres 5431:5432
kubectl --context kind-kind -n cloudterm-api-gateway port-forward svc/redis 6379:6379
```

Run the database migrations from `packages/shared/db`, then return to the repository root.

```sh
cd packages/shared/db
bun --env-file=../../../.env x drizzle-kit migrate
cd ../../..
```

### 3. Deploy the manager and start the web app

The manager uses Kubernetes Service addresses to reach PostgreSQL and Redis. It shares the gateway's `SHARED_KEY` to authenticate the internal terminal connection. Create the Secret and deploy the manager from the repository root.

```sh
kubectl --context kind-kind -n cloudterm create secret generic cloudterm-secrets \
  --from-literal=DB_URL=postgresql://postgres:pass123@postgres.cloudterm.svc.cluster.local:5432/mydb \
  --from-literal=REDIS_HOST=redis.cloudterm-api-gateway.svc.cluster.local \
  --from-literal=SHARED_KEY="$(bun -p 'process.env.SHARED_KEY')"
bun run deploy:k8s-manager
kubectl --context kind-kind -n cloudterm apply -f k8s/k8s-manager-service.yaml
kubectl --context kind-kind -n cloudterm rollout status deployment/k8s-manager-deployment --timeout=180s
```

Enter an image tag such as `local` and confirm when prompted. The deploy script builds and loads the manager and lab images into kind, then applies the lab namespace, quota, permissions, and manager Deployment.

Start each process in a separate terminal from the repository root and keep it running.

| Process | Command |
| --- | --- |
| Manager port-forward | `kubectl --context kind-kind -n cloudterm port-forward svc/k8s-manager-service 3501:3501` |
| Gateway | `bun run dev:api-gateway` |
| Web | `cd packages/web && bun run dev` |

Open [the local login page](http://localhost:3000/login), sign in, and start a lab. Wait for **Shell connected** and run `whoami`. It should print `learner`. Keep the lab open until the countdown ends to test expiry and cleanup.

### Troubleshooting

| Symptom | What to check |
| --- | --- |
| GitHub rejects the callback | Match the OAuth App callback to `GITHUB_CALLBACK_URL` in the root `.env`, including the hostname, port, and path. The browser callback goes through Next.js on port 3000. |
| Sign-in fails with PostgreSQL code `42P01` | Run the shared migrations against the same database URL the gateway uses. |
| Lab stays queued | Check the Redis port-forward, manager logs, and events in `cloudterm-labs`. A full quota delays provisioning. |
| Running count is unavailable | Check that the manager can reach PostgreSQL and list lab pods. The count is unavailable until a successful sample is saved. |
| Lab runs but the shell fails | Check `http://localhost:3500/healthz`, the manager port-forward, and matching `SHARED_KEY` values. Check that `NEXT_PUBLIC_GATEWAY_URL` uses `localhost` and that `FRONTEND_ORIGIN` matches the page origin. |

```sh
kubectl --context kind-kind -n cloudterm logs deployment/k8s-manager-deployment --tail=100
kubectl --context kind-kind -n cloudterm-labs get pods
kubectl --context kind-kind -n cloudterm-labs get events --sort-by=.lastTimestamp
```

## License

CloudTerm is open source under the [Apache License 2.0](LICENSE).
