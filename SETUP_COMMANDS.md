# Project-Harvey Setup Commands

This file contains all commands needed to set up, run, and tear down Project-Harvey.

---

## Prerequisites

Install via Homebrew:
```bash
brew install docker docker-compose go node
```

---

## 1. Clone and Setup

```bash
cd /Users/compshar/Documents/projects/Project-Harvey
git checkout feature/municipal-bonds-and-governance
git submodule update --init --recursive
```

---

## 2. Build Drunix

```bash
cd drunix
make peer orderer configtxgen configtxlator osnadmin cryptogen
```

---

## 3. Start Drunix Network

```bash
cd drunix/drunix-network/test-network

export PATH=$PATH:$(realpath ../bin)
export FABRIC_CFG_PATH=$(realpath ../config)

# Pull images
for component in orderer peer vscc ccenv baseos; do
  docker image inspect "npcioss/drunix-$component:1.0.0" >/dev/null 2>&1 ||
    docker pull "npcioss/drunix-$component:1.0.0"
done

# Create channel
./network.sh up createChannel -c harvey
```

---

## 4. Deploy Chaincode

```bash
export HARVEY_REPO=/Users/compshar/Documents/projects/Project-Harvey

./network.sh deployCC -c harvey -ccn trusted-asset \
  -ccp "$HARVEY_REPO/chaincode/trusted-asset" -ccl go -ccv 1.0 -ccs 1
```

---

## 5. Start Backend

```bash
cd backend

# Create .env from example
cp .env.example .env
# Edit .env with your configuration

# Start PostgreSQL
docker run -d --name harvey-postgres -p 55432:5432 \
  -e POSTGRES_USER=harvey -e POSTGRES_DB=harvey_dev \
  -e POSTGRES_PASSWORD=your_password postgres:16

# Run migrations
npx prisma migrate deploy
npx prisma generate

# Seed database
npm run db:seed

# Start backend
npm run dev
```

---

## 6. Start Frontend

```bash
cd frontend

# Create .env from example
cp .env.example .env
# Edit .env with your configuration

npm run dev
```

---

## 7. Teardown

### Stop Services

```bash
# Stop Drunix network
cd drunix/drunix-network/test-network
./network.sh down

# Stop PostgreSQL
docker stop harvey-postgres && docker rm harvey-postgres

# Kill backend/frontend (in their terminals, press Ctrl+C)
```

### Complete Cleanup

```bash
# Remove Docker volumes
docker volume prune -f

# Remove unused images
docker image prune -a -f

# Remove stopped containers
docker container prune -f
```

---

## Debug Dashboard

```
http://localhost:3001/api/debug/drunix
```
---

## Installation Requirements

### Docker Desktop

The Docker CLI alone is **not sufficient**. You need Docker Desktop (which includes the Docker daemon).

**Install Docker Desktop:**
```bash
# Via Homebrew Cask
brew install --cask docker

# Or download directly
# https://www.docker.com/products/docker-desktop/
```

**Start Docker Desktop:**
1. Open Docker.app from /Applications
2. Wait for the Docker icon in the status bar to show "Docker is running"
3. Verify: `docker info` (should show system info, not connection errors)

---

## Teardown Commands

### Stop Services

```bash
# Stop Drunix network
cd drunix/drunix-network/test-network
./network.sh down

# Stop PostgreSQL
docker stop harvey-postgres && docker rm harvey-postgres
```

### Stop Backend/Frontend

Press `Ctrl+C` in the terminal running each service, or:

```bash
# Kill backend process (find by port)
lsof -ti:3001 | xargs kill -9

# Kill frontend process (find by port)
lsof -ti:5174 | xargs kill -9
```

### Complete Cleanup

```bash
# Remove Docker volumes
docker volume prune -f

# Remove unused images
docker image prune -a -f

# Remove stopped containers
docker container prune -f
```

---

## Debug Dashboard

```
http://localhost:3001/api/debug/drunix
```
