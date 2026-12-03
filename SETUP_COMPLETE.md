# Project-Harvey Setup Complete

**Date:** December 2, 2026  
**Branch:** feature/municipal-bonds-and-governance  
**Platform:** macOS (darwin)

---

## Status Summary

| Component | Status | Details |
|-----------|--------|---------|
| **Dependencies** | ✅ | Go 1.27.4, Docker 29.10.1, Node 26.14.0, npm 11.21.3 |
| **Git Branch** | ✅ | feature/municipal-bonds-and-governance |
| **Drunix Network** | ✅ | 11 containers running |
| **Chaincode** | ✅ | trusted-asset deployed on channel 'harvey' |
| **PostgreSQL** | ✅ | Running on port 55432 |
| **Backend** | ✅ | Running on http://localhost:3001 |
| **Frontend** | ✅ | Running on http://localhost:5173 |

---

## URLs

| Service | URL |
|---------|-----|
| **Frontend (React UI)** | http://localhost:5173 |
| **Backend API (Swagger)** | http://localhost:3001/api-docs |
| **Prisma Studio** | http://localhost:5555 (run `npm run db:studio`) |
| **Drunix Debug Dashboard** | http://localhost:3001/api/debug/drunix |

---

## Demo Login Credentials

All seeded accounts use the password **`Password123`**.

| Role | Email | What you can do |
|------|-------|-----------------|
| ORIGINATOR | steelco@tasr.demo | Register invoices, request purchase |
| OBLIGOR | tata@tasr.demo | Acknowledge or dispute invoices |
| VERIFIER | verifier@tasr.demo | Verify invoices |
| CITI_BUYER | citi@tasr.demo | Make financing offers |
| BANK_FINANCIER | hdfc@tasr.demo | Make financing offers |
| MUNICIPAL_ISSUER | chennai@tasr.demo | Originate and issue bonds |
| PUBLIC_INVESTOR | priya@tasr.demo | Buy and sell bond units |
| CITI_OPERATIONS | citiops@tasr.demo | Operations workspace |
| NETWORK_ADMIN | admin@tasr.demo | Governance workspace |

---

## Seeded Demo Data

| Asset | ID | State |
|-------|----|-------|
| Invoice — SteelCo → Tata Motors | `INV-2026-0143` | PENDING acknowledgement |
| Municipal Bond — Chennai Municipal | `MUN-CHN-2041` | ACTIVE, 62,000 / 1,000,000 units issued |
| Bond listing (secondary market) | — | 20 units @ ₹5,100 (Priya's holding) |

---

## Quick Commands Reference

### Start Services (if stopped)

```bash
# Start backend
cd /Users/compshar/Documents/projects/Project-Harvey/backend
npm run dev

# Start worker (in separate terminal)
npm run worker

# Start frontend (in separate terminal)
cd /Users/compshar/Documents/projects/Project-Harvey/frontend
npm run dev
```

### Stop Services

Press `Ctrl+C` in each terminal running the services.

### Restart Drunix Network

```bash
cd /Users/compshar/Documents/projects/Project-Harvey/drunix/drunix-network/test-network
./network.sh down
./network.sh up createChannel -c harvey
```

### Deploy Chaincode (if needed)

```bash
export PATH=$PATH:$(realpath ../../build/bin)
export FABRIC_CFG_PATH=$(realpath ../config)

./network.sh deployCC -c harvey -ccn trusted-asset \
  -ccp /Users/compshar/Documents/projects/Project-Harvey/chaincode/trusted-asset \
  -ccl go -ccv 1.0 -ccs 1
```

### Run Prisma Commands

```bash
cd /Users/compshar/Documents/projects/Project-Harvey/backend

# Push schema changes
npx prisma db push

# Create migration
npx prisma migrate dev --name <migration_name>

# Run migrations
npx prisma migrate deploy

# Open Prisma Studio
npx prisma studio

# Seed database
npm run db:seed
```

---

## Troubleshooting

### Backend won't start

Check `.env` file exists with correct `DATABASE_URL`:
```
DATABASE_URL="postgresql://harvey:Password123@127.0.0.1:55432/harvey_dev?schema=public"
```

### Frontend shows API errors

Check `VITE_API_BASE_URL=http://localhost:3001` in `.env`.

### Drunix network won't start

Check Docker is running:
```bash
docker info
docker ps
```

### Chaincode not responding

Check chaincode is committed:
```bash
export PATH=$PATH:$(realpath ../../build/bin)
export FABRIC_CFG_PATH=$(realpath ../config)
source scripts/envVar.sh
setGlobals 1 0
peer lifecycle chaincode querycommitted -C harvey -n trusted-asset
```

---

## Project Structure

```
Project-Harvey/
├── backend/           # Node.js + Express + Prisma + TypeScript
│   ├── prisma/        # Database schema + migrations
│   ├── src/           # Backend source code
│   └── .env.example   # Environment template
├── frontend/          # React + Vite + TypeScript
│   └── src/           # Frontend source code
├── chaincode/         # Go chaincode (trusted-asset)
├── drunix/            # Drunix repository (git submodule)
│   └── drunix-network/test-network/
├── scripts/           # Helper scripts
└── SETUP_COMMANDS.md  # Complete setup/teardown reference
```

---

## Notes

- The Drunix Docker socket is at `/Users/compshar/.docker/run/docker.sock`
- Docker config updated to use empty `credsStore` for compatibility
- All services started via `npm run dev` in root and backend/frontend directories
- Backend auto-starts the worker process alongside the API server