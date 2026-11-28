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
    ping -n 6 127.0.0.1 >nul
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

:: ── 5. Ledger emulator (runs the real Go chaincode; state persists across restarts) ─
where go >nul 2>&1
if %errorlevel% neq 0 (
    if exist "C:\Program Files\Go\bin\go.exe" (
        set "PATH=%PATH%;C:\Program Files\Go\bin"
    ) else (
        echo  [ERROR] Go is required for the ledger emulator. Install it: winget install GoLang.Go
        pause
        exit /b 1
    )
)
echo [SETUP] Building the ledger emulator...
pushd tools\ledger-emulator
call go build -o bin\ledger-emulator.exe .
if %errorlevel% neq 0 (
    echo  [ERROR] Ledger emulator build failed.
    popd
    pause
    exit /b 1
)
popd
curl -s http://127.0.0.1:7545/identities >nul 2>&1
if %errorlevel% neq 0 (
    echo [SETUP] Starting the ledger emulator on port 7545...
    rem /D sets the working directory, so the paths below stay relative (the repo path contains spaces).
    start "Harvey ledger emulator" /min /D "%~dp0tools\ledger-emulator" cmd /c "set EMULATOR_PORT=7545&& set EMULATOR_STATE_FILE=.state\state.json&& bin\ledger-emulator.exe"
    for /l %%i in (1,1,30) do (
        curl -s http://127.0.0.1:7545/identities >nul 2>&1 && goto :emulator_ready
        ping -n 2 127.0.0.1 >nul
    )
    echo  [ERROR] The ledger emulator did not start.
    pause
    exit /b 1
)
:emulator_ready
echo [SETUP] Ledger emulator is up.

:: ── 6. Apply database migrations (never resets data) ──────────────────────
echo [SETUP] Applying database migrations...
cd backend
call npx prisma generate >nul 2>&1
call npx prisma migrate deploy
if %errorlevel% neq 0 (
    echo.
    echo  [ERROR] Migrations could not be applied. If this database was created with
    echo  "prisma db push" or by another branch, reset it once (this deletes its data):
    echo      cd backend ^&^& npx prisma migrate reset
    cd ..
    pause
    exit /b 1
)
echo [SETUP] Schema is up to date.

:: ── 7. Seed, dev keys and ledger trust setup (all idempotent) ──────────────
echo [SETUP] Running database seed...
call npm run keys:dev
call npm run db:seed
echo [SETUP] Bootstrapping the ledger (governance, participants, keys, definitions)...
call npm run ledger:bootstrap
if %errorlevel% neq 0 (
    echo  [ERROR] Ledger bootstrap failed. See the output above.
    cd ..
    pause
    exit /b 1
)
echo [SETUP] Seed and ledger bootstrap complete.
cd ..

echo.
echo  All set. Starting dev servers...
echo.

:: ── 8. Launch everything ──────────────────────────────────────────────────
npm run dev
