# Project Harvey — Trusted Asset & Settlement Rail

A permissioned asset lifecycle and settlement platform built on NPCI Drunix (Hyperledger Fabric). One application, three role-based workspaces: Asset Marketplace, Citi Banking Operations, and Governance & Regulatory Oversight.

---

## Prerequisites

- [Node.js](https://nodejs.org/) v18+
- [npm](https://www.npmjs.com/) v9+
- [Git](https://git-scm.com/)
- [Docker Desktop](https://www.docker.com/) (for PostgreSQL and Drunix network)

---

## Clone

```bash
git clone --recurse-submodules https://github.com/AmitheshChris02/Project-Harvey.git
cd Project-Harvey
```

> `--recurse-submodules` is required to also pull the pinned Drunix network inside the `drunix/` folder.

If you already cloned without it:

```bash
git submodule update --init --recursive
```

---

## Database (PostgreSQL via Docker)

Start a PostgreSQL container:

```bash
docker run --name tasr-postgres \
  -e POSTGRES_PASSWORD=password \
  -e POSTGRES_DB=tasr_dev \
  -p 5432:5432 \
  -d postgres:15
```

> If the container already exists from a previous run, just start it:
> ```bash
> docker start tasr-postgres
> ```

---

## Backend

### 1. Install dependencies

```bash
cd backend
npm install
```

### 2. Configure environment

```bash
cp .env.example .env
```

The default `.env` is pre-configured for the Docker PostgreSQL above:

```env
DATABASE_URL="postgresql://postgres:password@127.0.0.1:5432/tasr_dev"
PORT=3001
JWT_SECRET=tasr-dev-jwt-secret-change-in-production
```

> Use `127.0.0.1` instead of `localhost` — required for Docker on Windows.

### 3. Push schema to database

```bash
npm run db:push
```

> This creates all tables from the Prisma schema without requiring migration files.
> Use this for local development. For production use `npm run db:migrate`.

### 4. Generate Prisma client

```bash
npm run db:generate
```

### 5. Start the dev server

```bash
npm run dev
```

Runs at **http://localhost:3001**

---

## Frontend

```bash
cd frontend
npm install
npm run dev
```

Runs at **http://localhost:5174**

---

## Prisma Studio (DB GUI in browser)

```bash
cd backend
npm run db:studio
```

Opens at **http://localhost:5555** — browse and inspect all tables live.

---

## Authentication

The app uses JWT-based authentication with role-based access control.

### Register
Go to **http://localhost:5174** → **Create account**

| Field | Description |
|-------|-------------|
| Name | Your full name |
| Email | Unique email address |
| Password | Min. 8 characters |
| Role | Select from the 9 available roles |
| Organisation | Your organisation name (e.g. SteelCo, Tata Motors) |

### Roles and workspaces

| Role | Default workspace |
|------|------------------|
| ORIGINATOR | Marketplace |
| OBLIGOR | Marketplace |
| BANK_FINANCIER | Marketplace |
| CITI_BUYER | Marketplace |
| MUNICIPAL_ISSUER | Marketplace |
| PUBLIC_INVESTOR | Marketplace |
| CITI_OPERATIONS | Operations |
| REGULATOR_OBSERVER | Governance |
| NETWORK_ADMIN | Governance |

---

## Project Structure

```
Project-Harvey/
  frontend/       # React + Vite + TypeScript — three RBAC workspaces
  backend/        # Node.js + Express + TypeScript — API, business logic, Drunix adapter
  drunix/         # NPCI Drunix network (git submodule — pinned revision)
```

---

## Drunix Network (Phase 0)

The `drunix/` folder contains the full NPCI Drunix source pinned at a specific commit. To start the test network locally, follow the instructions in:

```
drunix/drunix-network/test-network/README.md
```

Once the network is running, update the Drunix-related variables in `backend/.env` with the actual peer endpoint, TLS cert paths, MSP ID and key paths.

---

## Available Scripts

### Frontend

| Script | Description |
|--------|-------------|
| `npm run dev` | Start dev server |
| `npm run build` | Production build |

### Backend

| Script | Description |
|--------|-------------|
| `npm run dev` | Start with hot reload (tsx watch) |
| `npm run build` | Compile TypeScript to `dist/` |
| `npm run start` | Run compiled production build |
| `npm run db:push` | Push Prisma schema to DB (dev) |
| `npm run db:migrate` | Run Prisma migrations (production) |
| `npm run db:generate` | Regenerate Prisma client |
| `npm run db:studio` | Open Prisma Studio at localhost:5555 |

---

## Troubleshooting

**Port 3001 already in use:**
```bash
# Windows
for /f "tokens=5" %a in ('netstat -aon ^| findstr :3001') do taskkill /F /PID %a
```

**Docker container already exists:**
```bash
docker start tasr-postgres
```

**Prisma advisory lock timeout:**
Use `npm run db:push` instead of `npm run db:migrate` for local development.

**Database connection timeout on Windows:**
Make sure `DATABASE_URL` uses `127.0.0.1` not `localhost`.
