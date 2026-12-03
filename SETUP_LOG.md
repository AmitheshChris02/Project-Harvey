# Project-Harvey Setup Log

**Date:** December 2, 2026  
**Branch:** feature/municipal-bonds-and-governance  
**Platform:** macOS (darwin)

---

## 1. Environment Check

```
OS: macOS
Platform: arm64
Homebrew: /opt/homebrew/bin/brew
Docker: 29.10.1 (installed)
Go: 1.27.4 (installed)
Node: v26.14.0 (installed)
npm: 11.21.3 (installed)
```

---

## 2. Dependencies Installation

### 2.1 Docker

**Command:** `brew install -y docker`

**Status:** ✅ Installed (v29.10.1)

### 2.2 Docker Compose

**Command:** `brew install -y docker-compose`

**Status:** ✅ Installed (v5.8.1)

### 2.3 Go

**Command:** `brew install -y go`

**Status:** ✅ Installed (v1.27.4)

### 2.4 Node.js

**Command:** `brew install -y node`

**Status:** ✅ Installed (v26.14.0)

---

## 3. Project Setup Steps

### 3.1 Git Repository Setup

- ✅ Branch switched to `feature/municipal-bonds-and-governance`
- ✅ Git submodules initialized (`git submodule update --init --recursive`)
- ✅ Drunix repository cloned

### 3.2 Drunix Setup

- [ ] Build Drunix binaries (`make peer orderer configtxgen configtxlator osnadmin cryptogen`)
- [ ] Pull Drunix Docker images
- [ ] Start test network (`./network.sh up createChannel -c harvey`)
- [ ] Deploy chaincode

### 3.3 Backend Setup

- [ ] Install Node dependencies (`npm install`)
- [ ] Start PostgreSQL Docker container
- [ ] Configure `.env` file
- [ ] Run Prisma migrations
- [ ] Run seed script

### 3.4 Frontend Setup

- [ ] Install Node dependencies (`npm install`)
- [ ] Configure `.env` file

---

## 4. Current Status

Building Drunix binaries...

---

## 5. Complete Setup Commands (Reference)

### 5.1 Initial Setup

```bash
# Navigate to project directory
cd /Users/compshar/Documents/projects/Project-Harvey

# Clone with submodules (one-time)
git clone --recurse-submodules https://github.com/AmitheshChris02/Project-Harvey.git
cd Project-Harvey

# Switch to feature branch
git checkout feature/municipal-bonds-and-governance

# Initialize submodules (if not done during clone)
git submodule update --init --recursive
```

### 5.2 Build Drunix

```bash
cd /Users/compshar/Documents/projects/Project-Harvey/drunix

# Build Drunix binaries
make peer orderer configtxgen configtxlator osnadmin cryptogen

# Verify binaries exist
ls -la build/bin/
```

### 5.3 Start Drunix Network

```bash
cd /Users/compshar/Documents/projects/Project-Harvey/drunix/drunix-network/test-network

# Set up environment
export PATH=$PATH:$(realpath ../bin)
export FABRIC_CFG_PATH=$(realpath ../config)

# Pull required Docker images
for component in orderer peer vscc ccenv baseos; do
  docker image inspect "npcioss/drunix-$component:1.0.0" >/dev/null 2>&1 ||
    docker pull "npcioss/drunix-$component:1.0.0"
done

# Create channel (starts network automatically)
./network.sh up createChannel -c harvey

# Verify network is running
docker ps --format '{{.Names}}'
```

### 5.4 Deploy Chaincode

```bash
cd /Users/compshar/Documents/projects/Project-Harvey/drunix/drunix-network/test-network

export PATH=$PATH:$(realpath ../bin)
export FABRIC_CFG_PATH=$(realpath ../config)
export HARVEY_REPO=/Users/compshar/Documents/projects/Project-Harvey

# Deploy chaincode
./network.sh deployCC -c harvey -ccn trusted-asset \
  -ccp "$HARVEY_REPO/chaincode/trusted-asset" -ccl go -ccv 1.0 -ccs 1

# Verify chaincode is deployed
source scripts/envVar.sh
setGlobals 1 0
peer lifecycle chaincode querycommitted -C harvey -n trusted-asset
```

### 5.5 Start Backend

```bash
cd /Users/compshar/Documents/projects/Project-Harvey/backend

# Install dependencies
npm install

# Create .env file
cp .env.example .env
# Edit .env with required values

# Start PostgreSQL Docker container
docker run -d --name harvey-postgres -p 55432:5432 \
  -e POSTGRES_USER=harvey -e POSTGRES_DB=harvey_dev \
  -e POSTGRES_PASSWORD=your_password postgres:16

# Run Prisma migrations
npx prisma migrate deploy

# Generate Prisma client
npx prisma generate

# Seed database
npm run db:seed

# Start backend
npm run dev
```

### 5.6 Start Frontend

```bash
cd /Users/compshar/Documents/projects/Project-Harvey/frontend

# Install dependencies
npm install

# Create .env file
cp .env.example .env
# Edit .env with required values

# Start frontend
npm run dev
```

---

## 6. Teardown Commands

### 6.1 Stop Drunix Network

```bash
cd /Users/compshar/Documents/projects/Project-Harvey/drunix/drunix-network/test-network

# Stop and clean up network
./network.sh down

# Stop PostgreSQL
docker stop harvey-postgres && docker rm harvey-postgres
```

### 6.2 Stop Backend/Frontend

Press `Ctrl+C` in the terminal running each service, or:

```bash
# Kill backend process (find by port)
lsof -ti:3001 | xargs kill -9

# Kill frontend process (find by port)
lsof -ti:5174 | xargs kill -9
```

### 6.3 Complete Cleanup

```bash
# Remove Docker volumes
docker volume prune -f

# Remove unused images
docker image prune -a -f

# Remove stopped containers
docker container prune -f
```

---

## 7. Debug Dashboard

Access the Drunix ledger records at:
```
http://localhost:3001/api/debug/drunix
```
### Docker Desktop

**Status:** ✅ Installed (v29.10.1)

**Socket Location:** `/Users/compshar/.docker/run/docker.sock`

---

## 3. Project Setup Steps

### 3.1 Git Repository Setup

- ✅ Branch switched to `feature/municipal-bonds-and-governance`
- ✅ Git submodules initialized (`git submodule update --init --recursive`)
- ✅ Drunix repository cloned

### 3.2 Drunix Setup

- ✅ Build Drunix binaries (`make peer orderer configtxgen configtxlator osnadmin cryptogen`)
- [ ] Pull Drunix Docker images
- [ ] Start test network (`./network.sh up createChannel -c harvey`)
- [ ] Deploy chaincode
### 3.2 Drunix Setup

- ✅ Build Drunix binaries (`make peer orderer configtxgen configtxlator osnadmin cryptogen`)
- ✅ Pull Drunix Docker images (including ccenv and baseos)
- ✅ Tag images with 1.0 version
- ✅ Start test network (`./network.sh up createChannel -c harvey`)
- ✅ Deploy chaincode (`./network.sh deployCC`)
- ✅ Approve chaincode for both Org1 and Org2
- ✅ Commit chaincode to channel

**Network Status:**
- 11 containers running
- Channel 'harvey' created
- Chaincode 'trusted-asset' committed

---

## 4. Backend Setup Steps

- [ ] Install Node dependencies (`npm install`)
- [ ] Start PostgreSQL Docker container
- [ ] Configure `.env` file
- [ ] Run Prisma migrations
- [ ] Run seed script
- [x] Install Node dependencies (`npm install`)
- [x] Start PostgreSQL Docker container
- [x] Configure `.env` file
- [x] Run Prisma migrations
- [x] Run seed script

**PostgreSQL Status:** Running on port 55432  
**Seed Status:** Completed (demo accounts seeded)

---

## 5. Backend/Frontend Running Status

- [ ] Start backend server
- [ ] Start frontend server
- [x] Install Node dependencies (`npm install`)
- [x] Start PostgreSQL Docker container
- [x] Configure `.env` file
- [x] Run Prisma migrations
- [x] Run seed script

**PostgreSQL Status:** Running on port 55432  
**Seed Status:** Completed (demo accounts seeded)

---

## 5. Backend/Frontend Running Status

- [x] Start backend server (running on port 3001)
- [x] Start worker (running)
- [x] Install frontend dependencies (`--legacy-peer-deps`)
- [x] Start frontend server (running on port 5173)

**Services Running:**
- Backend: http://localhost:3001
- Frontend: http://localhost:5173
- Swagger: http://localhost:3001/api-docs/
- Drunix: 11 containers
- PostgreSQL: port 55432

---

## 6. Current Status

**ALL SERVICES RUNNING SUCCESSFULLY**

**Total time:** ~2 hours

**Breakdown:**
- Dependencies installation: ~15 minutes
- Drunix network setup: ~45 minutes (Docker image pulls)
- Chaincode deployment: ~15 minutes
- Backend setup: ~10 minutes
- Frontend setup: ~10 minutes