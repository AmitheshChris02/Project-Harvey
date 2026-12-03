# Phase 1 – Scoping
Source: `origin/feature/municipal-bonds-and-governance` @ a6e51d3c (read via `git archive` snapshot in the agent scratch dir; working tree is on `main` and was NOT switched/modified). Paths below are repo-relative.

## Directory map [Verified: git ls-tree, 377 files]
| Dir | Purpose |
|---|---|
| `backend/` | Express+TS API, Prisma/Postgres, BullMQ-dep'd (but see note), outbox worker, Fabric Gateway client (`backend/package.json`, `backend/src/server.ts:1-12`) |
| `frontend/` | React 18 + Vite + Tailwind + TanStack Query SPA (`frontend/package.json`) |
| `chaincode/trusted-asset/` | Go Hyperledger Fabric chaincode ("trusted-asset"; contracts: Asset, Governance, Offering, Settlement, Servicing, Identity...) (`chaincode/trusted-asset/main.go`, `contract/*.go`) |
| `tools/ledger-emulator/` | Go HTTP ledger emulator for dev (`LEDGER_MODE=emulator`, default URL http://127.0.0.1:7545) (`backend/src/integrations/drunix/gateway.ts:17-19`) |
| `drunix/` | git submodule https://github.com/npci/drunix.git (Fabric network) – content NOT in repo (`.gitmodules:1-3`) [Verified]; contents [Unknown] |
| `scripts/` | shell/node helpers: chain-setup.sh, harvey-chain.sh, smoke-test.sh, open-browser.js, etc. |
| `backend/prisma/` | schema.prisma (≈40 models), 8 migrations, seed.ts, seed-demo.ts |
| `backend/docs/` | design docs + PlantUML (docs, not runtime) |
| root `*.md`, `*.png` | plans/overview docs and architecture images (not analysed in detail) |

## Stack [Verified]
- Backend: Node/TS, Express 4, Prisma 5 + `pg`, `jose` (JWT), zod, helmet, cors, morgan, express-rate-limit (dep only – see Phase 5), `@hyperledger/fabric-gateway` 1.13 + `@grpc/grpc-js`, `ioredis`+`bullmq` (declared deps; usage not found yet – see Unknown), busboy, pdf-parse (`backend/package.json`). Scripts: dev=`tsx watch src/server.ts`, worker, test (jest), test:integration.
- Frontend: React, react-router-dom 6, @tanstack/react-query, react-hook-form, zod, recharts, vite 5, vitest.
- Chaincode: Go (`chaincode/trusted-asset/go.mod`).
- Runtime versions (node/go): [Unknown] pinned? not checked in package.json engines.
- Root `package.json:4-6`: `npm run dev` runs backend, worker, frontend, prisma studio, browser concurrently.

## Deployment/infra artifacts
- Dockerfile / docker-compose / Helm / K8s / CI (.github): none found in snapshot [Verified by find]. IaC: none.
- Shell scripts for Fabric network bring-up (`scripts/chain-setup.sh`, `scripts/harvey-chain.sh`, `scripts/fix-orderer.sh`, `scripts/fix-yugabyte.sh`) [Inferred: Drunix network incl. YugabyteDB]; not read.

## Entry points [Verified]
- API: `backend/src/server.ts:4-12` listen on PORT (default 3001); starts worker loop in same process (`startWorker()`).
- Standalone worker: `backend/src/workers/main.ts:56-63` (`npm run worker`), guarded to avoid double loop.
- Route registration: `backend/src/app.ts:30-46`.
- Frontend: `frontend/src/main.tsx`, `frontend/src/app/router.tsx`.
- Chaincode: `chaincode/trusted-asset/main.go`.
- Scripts: `backend/scripts/run-worker-once.ts`, `clear-db.ts`, `prisma/seed*.ts`.

## Topology classification
Monorepo, multiple deployables (no root workspace manager): React SPA, Express API (+embedded/standalone outbox worker), Go Fabric chaincode, Go ledger-emulator (dev). [Verified/Inferred: "deployables" is inferred – no deploy artifacts].
Note: the user-supplied branch exists only as a remote ref; current checkout is `main`.
