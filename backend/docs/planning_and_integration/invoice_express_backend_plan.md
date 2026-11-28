# Harvey Express backend plan for one invoice

Implementation draft for the backend, frontend and chaincode teams. Follow SteelCo's invoice from PDF upload to Tata's payment at maturity. Tata owes the invoice. An investor buying units from SteelCo makes a different payment. Citi verifies the asset and values it, and may separately act as a financier.

## Scope and current implementation

The [invoice decisions](invoice_flow.md), [upload UML](invoice_upload.puml) and [implementation blueprint](../Trusted%20Asset%20%26%20Settlement%20Rail%20Backend%20and%20Drunix%20Implementation%20Blueprint.md) supply the business rules. This document proposes Express interfaces. Examples use shortened IDs for readability.

| Available in this checkout | Integration work |
| --- | --- |
| Express mounts auth, invoices, assets, marketplace, settlements, transactions, governance and operations under /api. Prisma schema, migrations and seed exist. | Extend the existing layers. Seed identities are development fixtures. Require verified organization membership, KYC and governed role assignment before allowing financial actions. The current register handler accepts a role from its caller. |
| Legacy invoice creation, acknowledgement, dispute, verification and offer routes exist. | Introduce the submission resource for PDFs. Route legacy writes through the same workflow after compatibility mapping. Prevent legacy create/offer handlers from bypassing signatures or valid commits. Keep existing clients on their existing response shapes during transition. |
| The local Go module implements RegisterAsset, registration lookup, asset reads and governance/key setup. | Existing Express Gateway connection is a stub. Configure TLS, enrolled service identities, authorized endorsers and commit-status access against the local Drunix deployment. Validate transient data visibility before submitting proofs. |
| Public fixed-price consent and the settlement order are agreed. | Later Go operations and all new HTTP shapes below are design contracts. Preferred-institution consent, provider protocol, endorsement policy, recovery/UI details and maturity policy need team review. Primary auctions are deferred. |

## One invoice through the system

| Step | Owner and durable outcome | Negative outcome |
| --- | --- | --- |
| 1. Upload | SteelCo submits a PDF. Stream with a configured size limit, inspect file type, hash exact bytes and store privately. Commit submission, metadata, audit and extraction outbox job. Return submission ID immediately. | Audit malformed/oversize files and duplicate attempts. Unique supplier + PDF digest resolves concurrent uploads. Return the authorized original submission link on duplicate. Clean orphaned private uploads after failed DB writes. |
| 2. Extract and review | Extraction worker saves draft fields and field-level issues. SteelCo reviews supplier, payer, document number, type, year, value, currency and dates. A draft revision protects simultaneous edits. | Missing fields await correction. Temporary worker errors retry. Refreshing the screen reads current state without starting extraction again. |
| 3. Sign and verify | Allocate stable operation, asset and version IDs before signing. Verify SteelCo's signature, save immutable version, reserve claim fingerprint and queue source verification atomically. Verifier adapter returns original signed evidence. Compare it with that version. | Reject stale draft, invalid signature or duplicate underlying claim. Mismatch goes to review. Expired/invalid issuer proof cannot register an asset. Late replies for superseded versions cannot advance the current submission. |
| 4. Register | Registration worker submits proof. Only valid commit creates the local asset projection and “Awaiting Tata acknowledgement”. | Track invalid and unknown outcomes separately. Reconcile unknown transactions before another submission. |
| 5. Verify and value | Tata signs acknowledgement or dispute. Following acknowledgement, Citi signs pass/fail. After a pass Citi signs its final amount. SteelCo signs accept/reject. Each action advances on valid ledger commit. | Dispute or failed verification blocks valuation. Rejection returns the workflow to SteelCo with history and ownership intact. Only acceptance enables offering. |
| 6. Open sale | SteelCo chooses PUBLIC fixed price or SINGLE whole position for one invited financier. First committed offering fixes supply. Lock listed units against the owner's holding. | Reject competing active offerings, invalid split, insufficient free units or stale valuation. Closing releases unallocated units and preserves active reservations. |
| 7. Select buyer | Public buyer reviews and signs exact terms. First valid reservation wins. SINGLE proposal: invitee submits signed whole-position quote and SteelCo signs acceptance of those terms. Bind both proofs to reservation. | No partial fill of signed instructions. Changed price or quantity requires new consent. Expired invitation or rejected quote cannot start settlement. |
| 8. Settle purchase | After reservation commit, obtain durable buyer funds hold. Verify signed hold in transfer transaction. Move the reserved asset units from seller to buyer atomically on Drunix. Release funds to SteelCo and record signed release confirmation. | Before transfer, cancel only after resolving in-flight operations and proving hold absent/released. After transfer show payment release pending until confirmed. Investigate unresolved cases with funds protected. |
| 9. Service maturity | Proposed workflow: freeze new transfers at cutoff, reconcile inflight settlements, commit immutable holder snapshot, match Tata's incoming funds, approve entitlements, pay holders and redeem. Include SteelCo's retained units. | No funds means awaiting collection. Partial/late or unmatched collection opens a case. Retry individual payout items. Keep redemption blocked until obligations and discrepancies are resolved under approved policy. |

## Sale routes and delivery versus payment (DvP)

| SteelCo's route | Selection and scope |
| --- | --- |
| PUBLIC fixed price | SteelCo lists some or all units and retains the balance. Each buyer signs the exact listed terms. |
| SINGLE preferred institution | SteelCo offers the whole asset to one invited financier. The proposed quote and acceptance flow awaits approval. |
| AUCTION best institutional quote (deferred) | SteelCo would offer the whole asset to eligible institutions for competing quotes. Winner selection and consent rules remain open. Enable this route only after those decisions. |

The settlement worker uses the payment port. The simulator implements that port today in the design; a future provider adapter must offer equivalent hold, lookup, release and cancellation guarantees. Two distinct Drunix confirmations control the timing:

1. After a **valid reservation commit** for this buyer and quantity, call placeHold. Lock the amount against the buyer's available funds. The buyer's posted balance stays unchanged and the seller receives nothing.
2. Submit TransferReservedUnits with the signed hold receipt. Wait for a **valid ownership-transfer commit** for this settlement. An endorsement, submission acknowledgement or timeout leaves the hold in place while Harvey checks commit status.
3. Call releaseToSeller to post the buyer debit and seller credit once. Record the provider's signed release on Drunix before displaying Settled. Recover lost responses through getStatus using the same settlement ID.

## Express code layout

Paths below are relative to backend/. Braces enumerate separate files. Existing entry points stay in place. The worker process runs independently of the web server.

~~~text
src/
  app.ts, server.ts                       mount routers, configure middleware and HTTP lifecycle
  routes/{auth,invoices,assets,marketplace,settlements,operations}.routes.ts
  routes/{submissions,offerings,servicing}.routes.ts
  controllers/{submission,attestation,offering,purchase,servicing}.controller.ts
  validators/{submission,attestation,offering,purchase,servicing}.validator.ts
  services/{submission,signature,verification,valuation,offering,purchase,servicing}.service.ts
  services/{eligibility,settlement}.service.ts
  services/workflow-view.service.ts       derive visible statuses, reasons and allowed actions
  repositories/{submission,evidence,offering,purchase,settlement,servicing,outbox}.repository.ts
  integrations/documents/{storage,extractor}.ts
  integrations/verification/{verification.port,fixture-verifier.adapter}.ts
  integrations/payments/{payment.port,simulator.adapter}.ts
  integrations/drunix/{gateway,identity,contract,transaction-tracker,events}.ts
  integrations/drunix/contracts/{asset,offering,settlement,servicing}.contract.ts
  workers/{main,extract,verify,ledger-submit,commit-reconcile,settle,maturity,collection,payout}.ts
  middleware/{authentication,authorization,error-handler}.ts
  utils/{audit,idempotency}.ts
  config/{prisma,permissions,swagger.spec}.ts
prisma/{schema.prisma,seed.ts,migrations/}
~~~

Controllers authenticate, parse and authorize input, invoke one service and map its result to HTTP. Services enforce state transitions and create durable intents. Repositories own transactional writes. Adapters translate ports into provider requests. A worker never calls a controller. Integrate the existing invoice and marketplace services as compatibility callers. Use a shared ledger tracker for synchronous proposal errors, asynchronous commit outcomes and replay. Gateway evaluates reads and submits writes. Express never writes directly to Drunix's YugabyteDB world state.

## PostgreSQL model and transaction boundaries

Use existing text participant/user/asset identifiers, UUIDs for new workflow entities, timestamptz for instants, date for invoice dates, bigint for units/minor currency amounts, bytea for SHA-256 and signatures. Use decimal strings for large integers on HTTP. Every workflow table has createdAt, createdBy, updatedAt, updatedBy. Backfill legacy tables before enforcing non-null audit fields. Preserve immutable rows including evidence and audit entries.

| Table or group | Keys, essential data and invariants |
| --- | --- |
| Existing User, Organization, Role, Permission and assignments | Derive organization and desk permissions from approved membership. Proposed admission record stores organization, KYC status, decision actor/time and private evidence reference. SigningIdentity maps keyId to actor, organization, purpose, algorithm, public key, validity and revocation. Retain key history. |
| AssetSubmission, SubmissionDocument | Submission UUID, supplier FK, status, draftFields/reviewIssues JSONB, revision, currentVersionId and confirmed assetId. Document FK to submission and supplier, unique (supplier, sha256), private storage key, size, MIME and filename. |
| SubmissionVersion, ClaimIdentity | Unique (submissionId, version), document FK, attributes, definition version, signed canonical bytes/ref, claim and attribute hashes, keyId/signature/time. Primary key (type, fingerprint) binds one claim to one submission. |
| SignedEvidence, VerificationAttempt | Version FK, evidence format, issuer/key, private original and digest, simulated flag. Attempt tracks job, attempt number, status, timing and reason. Link pass to the evidence actually verified. |
| Existing Asset, proposed AssetAttestation, ValuationRecord, ValuationDecision | Project confirmed assetId, version, state, document and claim hashes, amounts and currency. Each signed action references asset, actor/key, gate or valuation, decision, evidence digest and stable ledger operation. One final decision per current valuation. |
| Offering, Holding, OfferingInvite, institutional Quote (proposal) | Offering UUID, asset/owner/valuation, mode, fixed supply, listed/free units, price, currency, expiry and status. Unique active offering per asset. Holding PK (asset, participant), owned and reserved units. Invite PK (offering, participant). Quote holds invite, price, units, expiry and signed proof. |
| PurchaseConsent, Reservation, existing SettlementWorkflow | Consent keyed by purchase UUID, parties, offering, units, unit price, total, currency, expiry, canonical payload, digest, signature and state. One reservation and one settlement per purchase. Store tx references and confirmed state. Detailed consent types in invoice_flow.md. |
| PaymentHold and simulator accounts/entries | Unique (provider, settlement), immutable terms digest, amount/currency, provider ref/state, signed receipts and last reconciliation. Simulator owns account balances and unique financial postings per operation. Hold, release and cancel each commit once in simulator storage. |
| ScheduleEvent, RecordDateSnapshot, SnapshotEntry | Event FK to asset, cutoff, due date, status. One committed snapshot per event, with total units, ledger reference and unique holder entries. |
| CollectionReceipt, PayoutBatch, PayoutItem | Unique (provider, receiptRef), expected payer/asset, matched amount, currency, evidence and status. Batch references snapshot and funding. Unique (batch, holder), entitlement, paid amount, status, provider reference. Track cumulative distributions across installments. |
| BusinessTransaction, BusinessTransactionEvent, LedgerTransaction | Stable operation ID, scoped idempotency key, immutable request digest, subject, cached response and attempt history. Ledger attempts store function, channel/txId, submission time, outcome, code and commit coordinate. Unique channel/txId and operation/attempt. |
| OutboxMessage, AuditEvent, EventCheckpoint, Discrepancy | Outbox dedupe key, subject/version, lease, retry time/count and error. Audit actor, subject, request ID, transition, reason and time. Checkpoint channel/block/event for replay. Discrepancy records unknown money movements, mismatch, owner and resolution evidence. |

Keep InvoiceDetail/MarketplaceListing as legacy projections during migration. A listing or cached holding cannot authorize a transfer. For exact submission, signing and offering columns use the [invoice data dictionary](invoice_flow.md). Apply migrations in dependency order, backfill identifiers and validate uniqueness before switching writes. Keep ledger ownership and payment-provider postings independently reconcilable.

## HTTP contract for the frontend

Proposed paths below are relative to /api. Existing auth endpoints use their current shapes. Authenticate every non-public request, check resource ownership and role, and derive actor IDs server-side. UUID Idempotency-Key on financial and workflow commands scopes a retry to actor, action and request digest. Return the prior result for an identical replay and 409 for changed terms. Dates use YYYY-MM-DD and timestamps UTC RFC3339.

~~~ts
type Action = { code: string; method: "GET"|"POST"|"PATCH"; href: string };
type View = { id: string; status: string; revision: string; reasonCode?: string;
              allowedActions: Action[] };
type Accepted = { operationId: string; status: "PENDING"; statusUrl: string };
type Challenge = { challengeId: string; keyId: string; domain: string;
                   payloadBase64: string; display: object };
type Approval = { challengeId: string; keyId: string; signatureBase64: string };
type ErrorBody = { error: { code: string; message: string; requestId: string;
                            fieldIssues?: {field:string; code:string}[]; existingUrl?:string } };
~~~

Each row specifies body → success. Named view extensions add fields to View. Commands returning Accepted use 202. GETs return 200. Routes are grouped by resource so an upload request need never wait for extraction or payment.

| Method and path | Request → response |
| --- | --- |
| POST /auth/register, POST /auth/login, GET /me | Existing signup/login/session. Proposed activation requires admission and governance-approved role. Wallet enrollment submits public key and proof of possession through an authorized registrar. |
| POST /invoices/submissions | multipart field file → 202 {submissionId,status:"UPLOADED",statusUrl,eventsUrl,allowedActions}. |
| GET /invoices/submissions/:id | No body → View + {draftFields,reviewIssues,versionId,assetId,verificationStatus}. This is the attestation screen's status read. |
| PATCH /invoices/submissions/:id/draft | {expectedRevision,fields} → updated View and issues. Allowlisted corrections only. Invalidate earlier signing challenges. |
| POST /invoices/submissions/:id/challenges | {expectedRevision,keyId} → Challenge for frozen registration bytes. |
| POST /invoices/submissions/:id/attest | Approval → Accepted. Store immutable version and queue verification. |
| GET /invoices/:assetId | No body → View + {faceValueMinor,currency,payer,valuation,holdingSummary,maturity}. Redact evidence by role. |
| POST /invoices/:assetId/challenges | {action,expectedLedgerVersion,keyId,terms} → Challenge for one of the next three signed writes. |
| POST /invoices/:assetId/attestations | Approval → Accepted. Signed terms contain gateCode, decision, documentHash and optional evidenceHash/reasonCode. |
| POST /invoices/:assetId/valuations | Approval → Accepted. Terms contain amountMinor,currency,valuedAt,custodianAttestationId and optional calculationHash. |
| POST /invoices/:assetId/valuation-decisions | Approval → Accepted. Terms contain valuationId, ACCEPTED or REJECTED and optional reasonCode. |
| POST /assets/:id/offering-challenges, POST /assets/:id/offerings | {valuationId,mode,totalUnits,offeredUnits,closesAt,inviteeId?,keyId} → Challenge; Approval → Accepted. |
| GET /offerings, GET /offerings/:id | Scoped filters/cursor → {items,nextCursor} or View + {assetId,mode,availableUnits,unitPriceMinor,currency,expiresAt}. |
| POST /offerings/:id/purchases | {units,keyId} → 201 {purchaseId,challenge}. Freeze exact public checkout terms before the wallet signs. |
| POST /purchases/:id/confirm | Approval → Accepted. If confirmed available units later fall short, return reason INSUFFICIENT_UNITS in operation status. |
| POST /offerings/:id/quotes, POST /quotes/:id/decision | Proposed SINGLE: challenge then approval for {units,totalMinor,currency,expiresAt} or {quoteId,decision}. Use POST on the corresponding /challenges subresource to prepare either command. Each signed command → Accepted. |
| POST /offerings/:id/close, POST /settlements/:id/cancel | {expectedRevision,reasonCode,approval} → Accepted. Obtain Approval via the corresponding /challenges subresource. Recheck cancellability under lock. |
| GET /settlements/:id | No body → View + {purchaseId,units,totalMinor,currency,reservationStatus,paymentStatus,ownershipStatus}. |
| GET /operations/:id, GET /workflow-events | Operation → {operationId,status,subjectId,reasonCode?,result?}. SSE stream filtered to authorized subjects, accepts Last-Event-ID. |
| GET /assets/:id/servicing | No body → View + {dueDate,collectionStatus,matchedMinor,outstandingMinor,payoutStatus,ownEntitlementMinor?}. |
| POST /operations/collections, POST /operations/payouts/:id/approvals | Proposed operator-only simulated collection {assetId,reference,amountMinor,currency,payerId} → Accepted; distinct authorized checker submits {decision,approval} → Accepted. Bank evidence must come from provider reconciliation. |

A signed command uses the server-stored challenge bytes. Compare all signed terms with the current subject. Session credentials authorize access and the wallet signature authorizes the business action. For status reads the UI renders allowedActions supplied by Express. Use 400 malformed, 401 unauthenticated, 403 unauthorized, 404 invisible/missing resource, 409 duplicate/stale/conflicting state, 413 oversized PDF, 415 unsupported file, 422 invalid terms/signature, 503 temporarily unavailable before durable acceptance. Return intake failure synchronously only if known before acceptance. Subsequent failures appear in the operation view and SSE.

Example after valid registration:

~~~json
{"id":"asset-7","status":"AWAITING_PAYER_ACKNOWLEDGEMENT","revision":"1","allowedActions":[{"code":"REVIEW_PAYER_ACK","method":"POST","href":"/api/invoices/asset-7/challenges"}]}
~~~

That action is visible to the authorized Tata signer. SteelCo sees the same confirmed state with its own permitted actions. Example SSE data: {"eventId":"evt-81","subjectId":"asset-7","revision":"1","status":"AWAITING_PAYER_ACKNOWLEDGEMENT"}. Publish only after local commit. Reconnect resumes by durable cursor; if retention expired, refetch the current view.

## Express ↔ Drunix wire contract

Registration below follows the current Go JSON tags. Field lists describe objects; all fields are strings unless marked otherwise. IDs in proof bytes must equal the preallocated IDs in the submitted request. Public hashing uses lowercase SHA-256 hex. Private PDFs and banking details stay outside public arguments.

~~~text
AssetContract.RegisterAsset(one JSON argument)
  {operationId,assetId,assetTypeCode:"INVOICE",definitionVersion:number,submissionVersionId,
   originatorOrgId,counterpartyOrgId,claimFingerprint,documentHash,attributesHash,
   faceValueMinor,currency,issueDate,maturityDate,sourceEvidence:{issuerId,keyId,format,hash}}
  transient["registrationProof"] = UTF8 JSON {
    supplierApproval:{keyId,signatureBase64},signedSubmissionBase64,issuerSignedEvidenceBase64}
  proposed result = {operationId,assetId,ledgerVersion,state,recordId}
QueryContract.ReadRegistrationResult({submitterScope,operationId}) → {found:boolean,result?}
QueryContract.ReadAsset(assetId) → current Asset
~~~

Invoices and municipal bonds both use `HARVEY_RAIL_STATEMENT_V1`. The approved definition pins an evidence issuer and claim namespace. The issuer verifies the underlying source documents before signing.

1. Build the `RegistrationStatement` using the field order and JSON tags in `model/rail.go`. Set `request.sourceEvidence` to the configured issuer ID, key ID and format, with only `hash` empty. Include the verified reference, namespace, fixed unit terms where applicable, and schedule if supplied.
2. The originator and issuer sign the same compact JSON bytes with Ed25519. Prefix the originator bytes with `harvey.rail-originator.v1` and the issuer bytes with `harvey.rail-statement.v1`, followed by a zero byte in each case.
3. Wrap the issuer statement bytes and signature in a `SignedEvidenceEnvelope` using standard padded Base64. Set the submitted request's `sourceEvidence.hash` to the lowercase SHA-256 hex digest of that envelope.
4. Send the request as one JSON argument. Put the originator key and signature in `supplierApproval`, the shared statement bytes in `signedSubmissionBase64`, and the issuer envelope in `issuerSignedEvidenceBase64`, using Base64 for the encoded proof values. Pass the resulting proof JSON through the proposal's `registrationProof` transient entry to authorized endorsers.

Chaincode checks the signed statement and reserves the resolved canonical reference and asset ID in the same transaction. Asset-specific source validation and claim fingerprint calculation happen upstream. The canonical ledger reference, including any governance-approved alias, is the duplicate check across asset labels and applications.

**Proposed post-registration calls.** For asset writes, B = {operationId,assetId,expectedLedgerVersion}. Each row extends B unless a different argument is shown. W = {operationId,assetId,ledgerVersion,state,recordId}. Place signature/evidence bytes in restricted transient input and bind their digest and signer to the signed operation. Finalize byte encoding and contract namespaces in cross-language fixtures before integration.

| Function | Public argument and transient evidence → proposed result |
| --- | --- |
| RecordVerification | B + {attestationId,gateCode,decision,documentHash,evidenceHash?,reasonCode?,signedAt}; actor approval → W. |
| AnchorValuation | B + {valuationId,custodianAttestationId,amountMinor,currency,valuedAt,calculationHash?,signedAt}; Citi approval → W. |
| RecordValuationDecision | B + {decisionId,valuationId,decision,reasonCode?,signedAt}; SteelCo approval → W. |
| OpenOffering / CloseOffering | B + {offeringId,valuationId,mode,totalUnits,offeredUnits,expiresAt,inviteeId?} or B + {offeringId,reasonCode}; owner approval → W. Derive public price from accepted valuation and allowed split. |
| ReserveUnits (PUBLIC) | Single purchaseId argument; transient signed purchase instruction and signature → {purchaseId,consentDigest,reservationTxId}. Instruction binds channelId,purchaseId,offeringId,assetId,buyerId,sellerId,units,unitPriceMinor,totalMinor,currency,expiresAt,keyId. Domain harvey.public-purchase.v1. Check shared offering balance. SINGLE needs a separately approved pair of quote and acceptance proofs. |
| CancelReservation | {operationId,settlementId,expectedState,reasonCode}; cancellation authority and provider outcome evidence when needed → W. |
| TransferReservedUnits | {operationId,settlementId,holdRef,holdReceiptHash}; signed funds-hold receipt → W. Consume reservation and move holdings once. |
| ConfirmPaymentReleased | {operationId,settlementId,releaseRef,releaseReceiptHash}; signed release receipt → W. ReadSettlement(settlementId) → {settlementId,assetId,state,units,buyerId,sellerId,totalMinor,currency,reservationTxId}. |
| MarkMatured / TakeRecordDateSnapshot | B + {scheduleEventId,cutoff} → W with event/snapshot ID. Read the immutable holder entries by snapshot and cursor. |
| RecordPayerFunding / ComputeEntitlements | B + {scheduleEventId,collectionRef,amountMinor,currency,evidenceHash} + signed collection proof, or B + {snapshotId,fundingId,batchId,policyVersion} → W. |
| RecordPayoutStatus / RedeemAsset | B + {batchId,itemId,status,amountMinor,receiptHash} + payout evidence, or B + {scheduleEventId,finalBatchId} + required approvals → W. Check funding, prior distributions and closure conditions. |

A successful proposal returns function output. Record the Gateway txId before losing the ability to query its outcome. Only VALID commit advances confirmed state. INVALID preserves the last valid projection. UNKNOWN queues reconciliation using original txId and stable operation/receipt. An absent receipt alone cannot prove failure. The committing peer invokes endorsement validation and checks read versions; competing reservations can both simulate successfully and only one commit. Record the winner before calling the simulator.

## Worker and adapter contracts

Commit state change + audit + outbox together. Claim due jobs with row locks/leases, release the DB transaction before network I/O, and atomically persist the outcome plus next job. Dedupe jobs by operation/stage. Recover expired leases on restart. Kafka is an optional transport after outbox commit; duplicate delivery must produce the same effect. Use bounded retries for transient errors, then an operator-visible discrepancy. Keep SSE and browser polling outside worker execution.

| Boundary | Proposed request → response and recovery |
| --- | --- |
| Extractor | {documentRef,documentHash} → {fields,issues,extractorVersion}. Verify object digest. |
| External verifier | {jobId,submissionVersionId,attributes,documentHash} → {status:MATCH or MISMATCH or UNAVAILABLE,issuerId,keyId,format,originalEnvelope?,reasonCode?}. Independently verify evidence before queuing registration. |
| Payment simulator | placeHold({settlementId,buyerId,sellerId,totalMinor,currency,termsDigest}); getStatus({settlementId}); releaseToSeller({settlementId,holdRef,transferTxId}); cancelHold({settlementId,holdRef,reasonCode}). Proposed result {state,providerRef,receipt?}. Signed receipt binds version, purpose, provider/key, settlement, parties, amount, currency, hold ref, provider operation ref and time. Simulator controls signer. Use stable provider idempotency keys. Future adapter must demonstrate equivalent hold and recovery guarantees. |
| Settlement recovery | Persist intent before each call. Timeout → getStatus with same settlement ID. A definitive hold failure releases reservation. Before cancelling an active hold, serialize against any submitted transfer and establish its final outcome. After valid transfer retry release only. Persist provider receipt before submitting ledger confirmation. |
| Collection and payout | Fetch incoming receipts by cursor, dedupe provider refs and match reference, payer, currency and amount. Allocate against committed snapshot only. Propose integer proportional entitlements, explicit residual, maker/checker approval and stable per-holder payout key. Unknown payout → query provider before retry. Partial funding stays pending policy approval. |
| Authorization | SteelCo signs submission, valuation decision and offering; Tata signs payer decision; Citi's assigned desks sign verification/valuation; investor signs purchase; provider signs money evidence. Authorized service relays proofs. Governance enrolls keys, regulator observes. Team must approve endorsement organizations per operation and separate custody, purchase and payout approval duties. |

## Implementation order and acceptance checks

1. Deliver upload, extraction, immutable review and SSE with real Postgres and private storage. Race identical PDFs, retry an upload after response loss, and verify audit and cleanup.
2. Wire wallet signatures, verifier fixture and registration to the local Drunix network. Check Go/TypeScript canonical bytes, duplicate PDF versus duplicate claim, revoked key, wrong issuer, stale version, VALID/INVALID/UNKNOWN and replay after worker crash.
3. Implement signed payer, custodian, valuation and supplier decisions with scoped reads. Demonstrate dispute, failed verification and rejected valuation. Confirm a ledger event replay cannot create a second workflow job.
4. Deliver PUBLIC offering and buyer consent end to end. Test two buyers racing for 200 of 300 units, a replayed signed purchase, tampered price, expired approval and a buyer attempting to access another buyer's evidence. Enable SINGLE after its consent policy is approved.
5. Exercise hold, transfer, release and restart at each boundary. Demonstrate one financial posting and one ownership change per purchase, including lost provider replies. Confirm aggregate holdings equal fixed supply.
6. Exercise maturity with retained units, overdue and partial collection, a failed payout item and rounding residual. Reconcile snapshot totals, cash received, distributions and remaining obligation before redemption.

Before finalizing integrations, settle four team decisions: provider receipt/recovery guarantees; business signers and network endorsement policy; durable worker and frontend transition contracts; and maturity cutoff, partial payment, residual and closure policy. The proposed interfaces above give each discussion a concrete starting point.
