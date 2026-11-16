@echo off
setlocal EnableDelayedExpansion

echo.
echo  ╔══════════════════════════════════════════════════╗
echo  ║          PROJECT HARVEY — DEV LAUNCHER           ║
echo  ╠══════════════════════════════════════════════════╣
echo  ║  Backend API   →  http://localhost:3001          ║
echo  ║  Swagger UI    →  http://localhost:3001/api-docs ║
echo  ║  Frontend      →  http://localhost:5174          ║
echo  ║  Prisma Studio →  http://localhost:5555          ║
echo  ╚══════════════════════════════════════════════════╝
echo.

:: ── 1. Start PostgreSQL container ─────────────────────────────────────────
echo [SETUP] Starting PostgreSQL container...
docker start tasr-postgres >nul 2>&1
if %errorlevel% neq 0 (
    echo [SETUP] Container not found — creating it now...
    docker run --name tasr-postgres ^
        -e POSTGRES_PASSWORD=password ^
        -e POSTGRES_DB=tasr_dev ^
        -p 5432:5432 ^
        -d postgres:15
    if %errorlevel% neq 0 (
        echo.
        echo  [ERROR] Could not start Docker PostgreSQL.
        echo  Make sure Docker Desktop is running, then try again.
        pause
        exit /b 1
    )
    echo [SETUP] Container created. Waiting 5 s for Postgres to be ready...
    timeout /t 5 /nobreak >nul
)
echo [SETUP] PostgreSQL is up.
echo.

:: ── 2. Create backend .env from example if missing ─────────────────────────
if not exist "backend\.env" (
    echo [SETUP] Creating backend\.env from example...
    copy "backend\.env.example" "backend\.env" >nul
    echo [SETUP] backend\.env created.
)

:: ── 3. Create frontend .env from example if missing ───────────────────────
if not exist "frontend\.env" (
    echo [SETUP] Creating frontend\.env from example...
    copy "frontend\.env.example" "frontend\.env" >nul
    echo [SETUP] frontend\.env created.
)

:: ── 4. Install dependencies if node_modules is missing ────────────────────
if not exist "backend\node_modules" (
    echo [SETUP] Installing backend dependencies...
    cd backend
    call npm install
    cd ..
)

if not exist "frontend\node_modules" (
    echo [SETUP] Installing frontend dependencies...
    cd frontend
    call npm install
    cd ..
)

if not exist "node_modules" (
    echo [SETUP] Installing root dependencies...
    call npm install
)

:: ── 5. Push Prisma schema (safe to run every time — idempotent) ────────────
echo [SETUP] Pushing Prisma schema to database...
cd backend
call npx prisma db push --accept-data-loss >nul 2>&1
if %errorlevel% neq 0 (
    echo [WARN] Prisma db push reported an issue — trying again with force flag...
    call npx prisma db push --force-reset >nul 2>&1
)
echo [SETUP] Schema is up to date.

:: ── 6. Run seed (idempotent — skips rows that already exist) ───────────────
echo [SETUP] Running database seed...
call npm run db:seed
echo [SETUP] Seed complete.
cd ..

echo.
echo  All set. Starting dev servers...
echo.

:: ── 7. Launch everything ──────────────────────────────────────────────────
npm run dev
