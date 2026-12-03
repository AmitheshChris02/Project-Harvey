# Flow 4 – Scheduled payment (coupon/maturity) servicing & payout
Trigger: scheduled-payment rows created at schedule acceptance enqueue SNAPSHOT and DUE jobs with `dedupeKey` (`servicing.service.ts:62-79`). Jobs: `JOBS` `servicing.service.ts:23`; handlers `:372-375`.
1. `runSnapshot` → ledger `TakeRecordDateSnapshot` (`:90-135`, call :101) → `RecordDateSnapshot/SnapshotEntry`.
2. `runDue` → ledger `MarkPaymentDue` (:130) → enqueue COLLECTION check (:148).
3. Funding evidence: Citi ops `POST /api/operations/collections/:assetId/:paymentId/receipts` (`operations:servicing`) → `recordCollection` verifies signed receipt, ledger `RecordPayerFunding` (:162-200); or `runCollectionCheck` polls `PaymentPort.collectionReceipt(s)` (:210-235).
4. `runPrepare` → `PreparePayoutBatch` (:240-257, call :243) → `PayoutBatch/Item`.
5. Human approval: `POST /api/operations/payout-batches/:a/:p/approval` (`operations:payout-approve`, digest) → `approveBatch` → `ApprovePayoutBatch` (:259-289), enqueues PAYOUT per item.
6. `runPayout` → payment provider pays holder, ledger `RecordPayoutStatus` (:291-325); failures → `…/retry` endpoint (`retryFailedPayouts` :326).
7. `runClose` → `CloseScheduledPayment` (:342); when no open payments → `runRedeem` → `RedeemAsset` (:358-370) at maturity.
```mermaid
sequenceDiagram
  participant W as Worker
  participant FAB as Fabric [external]
  participant PAY as Payment simulator
  participant OPS as Citi Ops SPA
  participant API
  W->>FAB: TakeRecordDateSnapshot
  W->>FAB: MarkPaymentDue
  OPS->>API: POST collections receipts
  API->>FAB: RecordPayerFunding
  W->>FAB: PreparePayoutBatch
  OPS->>API: POST payout-batches approval
  API->>FAB: ApprovePayoutBatch
  W->>PAY: pay holders
  W->>FAB: RecordPayoutStatus
  W->>FAB: CloseScheduledPayment
  W->>FAB: RedeemAsset
```
[Unknown] exact scheduling trigger time source (`nextAttemptAt` set from payment dates presumably; not verified). Money movement is simulated.
