# Discovery Progress
Last updated: 2026-12-01T22:16+05:30   |   Last writer: Claude Sonnet 5.5 (Medium) via Antigravity

## HANDOFF SUMMARY
- COMPLETE. Final document: `.arch-discovery/ARCHITECTURE.md` (assembled from findings/ and flows/).
- System: Project Harvey/TASR – tokenised invoice & municipal-bond rail: React SPA -> Express API (Postgres/Prisma, outbox worker) -> Hyperledger Fabric ("Drunix") chaincode `trusted-asset` (or Go emulator).
- Branch analysed: origin/feature/municipal-bonds-and-governance @ a6e51d3c via `git archive` snapshot (working tree stayed on `main`; no tracked repo files modified).
- Optional follow-ups: chaincode internals, SSE handler, debug route auth, frontend feature-level API mapping.

## Phase checklist
- [x] Phase 1 Scoping
- [x] Phase 2 Component inventory
- [x] Phase 3 API surface and integrations
- [x] Phase 4 End-to-end flows (5/5)
- [x] Phase 5 Cross-cutting concerns
- [x] Phase 6 Final document assembly

## Flows identified
| Flow | Status | File | Last step traced |
|---|---|---|---|
| Invoice origination -> registration | done | flows/flow-invoice-origination.md | RegisterAsset projection |
| Municipal bond issuance | done | flows/flow-bond-issuance.md | schedule projection |
| Financing -> purchase -> DvP | done (some step bodies read by name) | flows/flow-financing-settlement.md | ConfirmPaymentReleased |
| Servicing & payout | done (signature-level) | flows/flow-servicing-payout.md | RedeemAsset |
| Governance read views | done | flows/flow-governance.md | controller |
Skipped: auth/KYC/notifications/portfolio internals, direct-offer invoice path, chaincode internals.

## Unknowns: see ARCHITECTURE.md section 10.

## Work log
- 22:11 start; snapshot created | tree, app, routes, permissions | phase-1
- 22:12-22:14 | workers, services, gateway, bonds/post-valuation routes, auth, error handler | phase-2/3, flows
- 22:16 | Phase 5, assembly | ARCHITECTURE.md
