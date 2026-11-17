# Trusted Asset & Settlement Rail — Asset Marketplace

React/Vite/TypeScript frontend for the permissioned-ledger asset marketplace: app shell, login, router, workspace switcher and the Asset Marketplace workspace.

## Run
```bash
npm install
cp .env.example .env
npm run dev
```
Sign in with a demo account from the root README. `.env.example` sets `VITE_USE_MOCK=false` and `VITE_API_BASE_URL=http://localhost:3001` (the Express API). Set `VITE_USE_MOCK=true` to run against the in-memory mock layer without a backend.

## Structure (per architecture_plan.md §11)
```text
src/
  app/            App.tsx (providers), router.tsx (routes), providers.tsx (auth)
  layouts/        WorkspaceLayout.tsx — shell, sidebar, header, workspace switcher
  pages/auth/     LoginPage.tsx — sign in / register
  pages/marketplace/  Overview, Explore, AssetDetails, Requests, Originate, Portfolio, Transactions, Documents
  pages/PlaceholderPage.tsx — Operations / Governance workspaces (owned by other teams)
  components/ui/            Button, Card, Badge, Modal… and Overlays (toasts, amount dialog)
  components/data-display/  Ledger status, stepper, asset rows/cards, holdings table
  components/navigation/    Guard (permission gate), workspace labels/paths
  services/       api-client.ts (all backend calls), auth-client.ts, mock/
```

## Important architecture notes
- Browser code calls only `src/services/api-client.ts`; it never connects to Drunix and never handles private keys.
- The JWT and user profile are kept in localStorage; a 401 from the API signs the user out. Mock state is in-memory and resets on refresh.
- Users land in their `defaultWorkspace`; the header switcher lists their `allowedWorkspaces`, and other workspaces show a 403.
- Settlement is explicitly simulated. No atomic delivery-versus-payment claim is made.
- Backend authorization remains authoritative; frontend role gating is for user experience only.
- Ledger attestations record who attested. They do not independently prove delivery.
- Invoice purchase is an outright receivable sale. Pledge is a separate collateral action and does not transfer ownership.
- Bond ownership is represented by per-holder unit balances.

This is a demonstration frontend. Connect real OIDC, API contracts, document storage, risk checks and backend authorization before production use.
