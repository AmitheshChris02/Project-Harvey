# Flow 5 – Governance / regulator read views (this branch's feature)
Trigger: REGULATOR_OBSERVER / NETWORK_ADMIN opens `/governance` (`router.tsx:59-62`, `GovernancePage.tsx`).
1. SPA → `GET /api/governance/{network|organizations|transactions|audit|compliance}` with JWT (`governance.routes.ts:8-13`; perms `governance:*`, `permissions.ts:40-49`).
2. `GovernanceController` reads ONLY PostgreSQL via Prisma (LedgerParticipant, Asset groupBy, LedgerTransaction, Organization, AuditEvent top 200, SettlementWorkflow, assets in states REGISTRATION_REJECTED/DISPUTED/VALUATION_*) — `governance.controller.ts:6-83`. No ledger call [Verified: no gateway usage in file].
3. Response JSON to SPA. Similar read-only ops views: `operations.controller.ts:9-75`.
```mermaid
sequenceDiagram
  SPA->>API: GET /api/governance/network (JWT)
  API->>API: authenticate + authorize governance:network
  API->>PostgreSQL: Prisma reads
  API-->>SPA: JSON
```
Note: on-chain governance (GovernanceContract) is only invoked by setup tooling/`AssignPaymentSchedule`; the "Governance" UI is a read model of the DB projection, not of chaincode [Inferred].
