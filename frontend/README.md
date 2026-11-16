# Trusted Asset & Settlement Rail — Asset Marketplace

Frontend-only React/Vite/TypeScript demo for a permissioned-ledger asset marketplace.

## Run
```bash
npm install
cp .env.example .env
npm run dev
```
Open the local URL and choose a demo identity. `VITE_USE_MOCK=true` is the default. Set it to `false` and configure `VITE_API_BASE_URL` to use the Express REST API.

## Important architecture notes
- Browser code calls only `src/services/api-client.ts`; it never connects to Drunix and never handles private keys.
- Mock state is in-memory and resets on refresh. Only the selected demo identity is remembered in localStorage.
- Settlement is explicitly simulated. No atomic delivery-versus-payment claim is made.
- Backend authorization remains authoritative; frontend role gating is for user experience only.
- Ledger attestations record who attested. They do not independently prove delivery.
- Invoice purchase is an outright receivable sale. Pledge is a separate collateral action and does not transfer ownership.
- Bond ownership is represented by per-holder unit balances.

This is a demonstration frontend. Connect real OIDC, API contracts, document storage, risk checks and backend authorization before production use.
