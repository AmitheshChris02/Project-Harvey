# Project Harvey — Trusted Asset & Settlement Rail

A permissioned asset lifecycle and settlement platform built on NPCI Drunix (Hyperledger Fabric). One application, three role-based workspaces: Asset Marketplace, Citi Banking Operations, and Governance & Regulatory Oversight.

---

## Prerequisites

| Tool | Version | Why |
|------|---------|-----|
| [Node.js](https://nodejs.org/) | v18+ | Backend + Frontend |
| [npm](https://www.npmjs.com/) | v9+ | Package manager |
| [Docker Desktop](https://www.docker.com/) | Latest | PostgreSQL container |
| [Git](https://git-scm.com/) | Any | Clone with submodules |

---

## Quick start (Windows)

```bat
git clone --recurse-submodules https://github.com/AmitheshChris02/Project-Harvey.git
cd Project-Harvey
start.bat
```

`start.bat` handles everything automatically on first run and every subsequent run:

1. Starts (or creates) the PostgreSQL Docker container
2. Copies `.env.example` → `.env` for both backend and frontend if missing
3. Runs `npm install` for all packages if `node_modules` is missing
4. Runs `prisma db push` to create/sync the database schema
5. Runs the seed script — creates all demo users, one invoice, and one bond
6. Launches all four dev servers (backend, frontend, Prisma Studio, browser opener)

> **If Docker is not running**, start Docker Desktop first, then run `start.bat`.

---

## What opens automatically

| URL | What |
|-----|------|
| http://localhost:5174 | Frontend (React UI) |
| http://localhost:3001/api-docs | Swagger UI |
| http://localhost:5555 | Prisma Studio (live DB viewer) |

---

## Demo login credentials

All seeded accounts use the password **`Password123`**.

| Role | Email | What you can do |
|------|-------|-----------------|
| ORIGINATOR | steelco@tasr.demo | Register invoices, request purchase |
| OBLIGOR | tata@tasr.demo | Acknowledge or dispute invoices |
| VERIFIER | verifier@tasr.demo | Verify invoices (Marketplace → Purchase Requests) |
| CITI_BUYER | citi@tasr.demo | Make financing offers |
| BANK_FINANCIER | hdfc@tasr.demo | Make financing offers |
| MUNICIPAL_ISSUER | chennai@tasr.demo | Originate and issue bonds |
| PUBLIC_INVESTOR | priya@tasr.demo | Buy and sell bond units |
| CITI_OPERATIONS | citiops@tasr.demo | Operations workspace |
| NETWORK_ADMIN | admin@tasr.demo | Governance workspace |

---

## Seeded demo data

One entry per asset type is seeded — enough to walk through every workflow. Create more from the UI.

| Asset | ID | State |
|-------|----|-------|
| Invoice — SteelCo → Tata Motors, ₹72.5 L | `INV-2026-0143` | PENDING acknowledgement |
| Municipal Bond — Chennai Municipal | `MUN-CHN-2041` | ACTIVE, 62,000 / 1,000,000 units issued |
| Bond listing (secondary market) | — | 20 units @ ₹5,100 (Priya's holding) |

---

## Full invoice lifecycle (test sequence)

```
1. steelco@tasr.demo  (ORIGINATOR)
   → Explore → INV-2026-0143 → "Request Citi Purchase"

2. tata@tasr.demo  (OBLIGOR)
   → Requests → Review → "Acknowledge invoice"

3. verifier@tasr.demo  (VERIFIER)   ← Swagger only for now
   POST /api/invoices/INV-2026-0143/verify  { "outcome": "VERIFIED" }

4. citi@tasr.demo  (CITI_BUYER)
   → Requests → Make offer (e.g. ₹70,00,000)

5. steelco@tasr.demo  (ORIGINATOR)
   → Requests → Accept offer  →  invoice settles to Citibank
```

---

## Bond lifecycle

```
1. chennai@tasr.demo  (MUNICIPAL_ISSUER)
   → Originate → fill bond form → Submit

2. priya@tasr.demo  (PUBLIC_INVESTOR)
   → Explore → MUN-CHN-2041 → Buy Units
   → Portfolio → view holding, create secondary listing
```

---

## Swagger API testing

1. Open http://localhost:3001/api-docs
2. Use `POST /api/auth/login` with any demo credential above
3. Copy the `token` value from the response
4. Click **Authorize** (top right) → paste `Bearer <token>`
5. Add `Idempotency-Key: any-unique-string` header to every POST

---

## Project structure

```
Project-Harvey/
  frontend/          React + Vite + TypeScript
  backend/           Node.js + Express + Prisma + TypeScript
    prisma/
      schema.prisma  Database schema
      seed.ts        Demo data seed script
    src/
      controllers/   Request handlers
      services/      Business logic
      repositories/  Prisma queries
      utils/
        asset-shaper.ts   Converts DB records to frontend shape
  scripts/
    open-browser.js  Auto-opens browser tabs on startup
  start.bat          One-command launcher
```

---

## Manual setup (if not using start.bat)

```bash
# 1. Start Postgres
docker run --name tasr-postgres -e POSTGRES_PASSWORD=password -e POSTGRES_DB=tasr_dev -p 5432:5432 -d postgres:15

# 2. Install
cd backend && npm install
cd ../frontend && npm install
cd ..

# 3. Configure
cp backend/.env.example backend/.env
cp frontend/.env.example frontend/.env

# 4. Schema + seed
cd backend
npx prisma db push
npm run db:seed
cd ..

# 5. Run
npm run dev
```

---

## Troubleshooting

**Port 3001 in use:**
```bat
for /f "tokens=5" %a in ('netstat -aon ^| findstr :3001') do taskkill /F /PID %a
```

**Docker container already exists:**
```bat
docker start tasr-postgres
```

**`localhost` DB connection refused on Windows:**
`backend/.env` must use `127.0.0.1` not `localhost` in `DATABASE_URL`.

**Frontend shows blank / API errors:**
Check that `frontend/.env` has `VITE_USE_MOCK=false` and `VITE_API_BASE_URL=http://localhost:3001`.

**Seed runs twice / duplicate key errors:**
The seed is idempotent — it skips rows that already exist. Safe to run multiple times.
