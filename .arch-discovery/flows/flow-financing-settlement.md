# Flow 3 – Financing/offering → purchase → DvP settlement
1. Originator `POST /api/assets/:assetId/financing-requests` (`financing:request`; honours `Idempotency-Key`) — `post-valuation.routes.ts:164`, `financing.service.ts:110-211`. Institutions respond/list via `GET /api/financing-requests` (`:194`). [Direct-offer response path not traced → Unknown].
2. Seller opens offering: `openOffering` → `executeAssetAction` → sign as participant (`harvey.asset-action.v1`) → `submit AssetContract:OpenOffering` (relay) → projection `MarketplaceListing` — `financing.service.ts:211-260`, `asset-action.service.ts:45-107`. Idempotency key `type:assetId:ledgerVersion` (`asset-action.service.ts:49`).
3. Buyer browses `GET /api/marketplace/listings` (`post-valuation.routes.ts:182`, `financing.service.ts:436`).
4. Buyer `POST /api/offerings/:id/purchases` {units}: checks listing/eligibility, builds `PurchaseInstruction`, signs it as buyer (`PUBLIC_PURCHASE_DOMAIN`), tx writes `MarketplaceOrder`, `PurchaseConsent`, `SettlementWorkflow`, outbox `SETTLEMENT_ADVANCE` — `financing.service.ts:485-534`.
5. Worker `runSettlement` loops (≤12 steps/job) over states (`settlement.service.ts:182-207`, `step()`):
   CREATED → `PaymentPort.placeHold` (simulator) → HELD → ledger `ReserveUnits` (transient purchaseConsent envelope [+sellerApproval]) → RESERVED → ledger `TransferReservedUnits` → TRANSFERRED → `releaseToSeller` → RELEASED → ledger `ConfirmPaymentReleased` (receipt hash proof) → COMPLETED. Fail branches: hold failed → FUNDS_HOLD_FAILED; reservation rejected → `BeginReservationCancellation` → CANCELLATION_PENDING → `cancelHold` + `CancelReservation` → CANCELLED; ambiguity → NEEDS_INVESTIGATION; ledger UNKNOWN → job retry (`RETRY_MS`). Lines: reserve :96, transfer :116, fence :133, cancel :144, confirm :164. [CREATED/HELD/RESERVED bodies partly read; transfer step body read by name only.]
6. After each ledger commit, `projectInventory` reads ledger (QueryContract: ReadOffering/ReadHolding/ReadAsset [Inferred]) and upserts `MarketplaceListing`, `Holding`, `Asset` (`settlement.service.ts` ~:60-75). Order status mapped (`ORDER_STATUS` :172-175).
7. Seller `POST /api/assets/:id/offerings/:id/close` → `CloseOffering` (`post-valuation.routes.ts:226`, `financing.service.ts:260`). Secondary: `POST /api/me/holdings/:assetId/sell-orders` → `CreateResaleListing` (`financing.service.ts:611-646`).
```mermaid
sequenceDiagram
  participant B as Buyer SPA
  participant API
  participant PG as PostgreSQL
  participant W as Settlement worker
  participant PAY as PaymentPort (simulator, in-process)
  participant FAB as Fabric [external]
  B->>API: POST /api/offerings/:id/purchases
  API->>PG: Order+PurchaseConsent(buyer-signed)+SettlementWorkflow+Outbox
  API-->>B: purchaseId, statusUrl
  W->>PAY: placeHold
  W->>FAB: ReserveUnits
  W->>FAB: TransferReservedUnits
  W->>PAY: releaseToSeller
  W->>FAB: ConfirmPaymentReleased
  W->>PG: Holding/Listing projection, state COMPLETED
  B->>API: GET /api/purchases/:id
```
Consistency: DvP is an orchestrated saga (hold → reserve → transfer → release → confirm), not atomic; compensation via cancel path.
