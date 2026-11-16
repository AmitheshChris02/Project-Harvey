# Project Harvey — Trusted Asset & Settlement Rail

A permissioned asset lifecycle and settlement platform built on NPCI Drunix (Hyperledger Fabric). One application, three role-based workspaces: Asset Marketplace, Citi Banking Operations, and Governance & Regulatory Oversight.

---

## Prerequisites

- [Node.js](https://nodejs.org/) v18+
- [npm](https://www.npmjs.com/) v9+
- [Git](https://git-scm.com/)
- [PostgreSQL](https://www.postgresql.org/) v15+
- [Docker](https://www.docker.com/) (for Drunix network)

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

## Frontend

```bash
cd frontend
npm install
npm run dev
```

Runs at **http://localhost:5174**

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

Edit `.env` and set your PostgreSQL connection string and other values:

```env
DATABASE_URL="postgresql://postgres:password@localhost:5432/tasr_dev"
PORT=3001
```

### 3. Run database migrations

```bash
npm run db:generate
npm run db:migrate
```

### 4. Start the dev server

```bash
npm run dev
```

Runs at **http://localhost:3001**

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
| `npm run db:migrate` | Run Prisma migrations |
| `npm run db:generate` | Regenerate Prisma client |
| `npm run db:studio` | Open Prisma Studio (DB GUI) |
