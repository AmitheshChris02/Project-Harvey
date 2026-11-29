# Harvey Express backend plan for one invoice

Implementation draft for the backend, frontend and chaincode teams. Follow SteelCo's invoice from PDF upload to Tata's payment at maturity. Tata owes the invoice. An investor buying units from SteelCo makes a different payment. Citi verifies the asset and values it, and may separately act as a financier.

## Scope and current implementation

The unified Prisma migration has been applied to the local PostgreSQL database. Express implements PDF intake and extraction, draft review, fixture verification, the signing challenge, registration through the Drunix Gateway interface, and submission updates through SSE. Registration stores the business operation and ledger attempt in the unified schema. Express projects the asset after a valid commit or a matching ledger receipt. An unknown outcome stays pending reconciliation against the original operation.

A synthetic invoice passed the Express-to-Drunix smoke test against the local network and PostgreSQL. The test also exercised unsupported uploads, duplicate PDFs, access from another account, invalid draft data and stale draft revisions. Concurrent financing and the later lifecycle steps require separate integration tests.

The old-schema implementation is a reference for the remaining ports. Tata acknowledgement, Citi verification and valuation, SteelCo's valuation decision, offerings, holdings, buyer consent, delivery-versus-payment, maturity and payout still need to be integrated with the unified schema. The old branch exercised invoice and municipal bond workflows with the emulator. Verify the remaining operations and their organization-specific permissions against the live network as they are ported. Municipal bond intake needs its own Express routes and can use the same generic ledger operations.

Schema migration creates tables. The development seed sets up demo accounts and maps organizations to Drunix participant IDs. The external verification adapter uses synthetic fixture data. Live provider integration, KYC and OTP enrollment remain separate work.

| Identity | Demo authority |
| --- | --- |
| SteelCo | Review its drafts, sign registration, decide on Citi's valuation and manage its offerings. |
| Tata | Read invoices addressed to Tata and sign acknowledgement or dispute. Tata owes the invoice amount at maturity. |
| Citi | Verify the invoice and sign its valuation. If appointed paying agent, collect and distribute funds. Payout preparation and approval require distinct authorized ledger identities. |
| Test buyer | Browse eligible listings, sign and track purchases, view holdings and resell owned units. |
| Harvey | Relay signed actions, run workers, reconcile transactions and let authorized operators inspect failed or unknown operations. |
| External validator | Verify the source and sign the common statement through the adapter. The demo fixture uses a service identity. |

Reuse existing enrollments. Add the test buyer and any missing paying-agent relays or provider keys on Drunix before their respective flows. Match application accounts to enrolled ledger participant IDs. Keep private signing keys in their respective signing environments.

See the [invoice flow](invoice_flow.md) and the [implementation blueprint](../Trusted%20Asset%20%26%20Settlement%20Rail%20Backend%20and%20Drunix%20Implementation%20Blueprint.md) for business context.

## One invoice through the system

| Step | Express workflow | Failure handling |
| --- | --- | --- |
| 1. Upload | Authorize SteelCo. Validate, hash and privately store the PDF. Persist the submission and extraction job together. | Reject malformed, oversized and unsupported files. Exact supplier/PDF duplicates reuse the authorized original. Add a database-backed supplier/digest uniqueness rule before enabling concurrent uploads. Clean up storage objects left unreferenced by a failed database write. |
| 2. Extract and review | Extract fields and show suggestions and issues. SteelCo edits the draft using its expected revision. Confirmation freezes a revision for source verification. | Unreadable documents and missing or invalid fields need correction. Retry transient extraction errors. Reject stale edits and ignore results for superseded revisions. |
| 3. Verify and sign | The adapter verifies the frozen particulars and establishes the reference, issuer and verified terms. Prepare the canonical statement. The issuer and SteelCo sign the exact same bytes. Save the immutable signed version and queue registration. | Mismatch returns to review. Retry provider outages. Block wrong-party, revoked-key and altered-payload signatures. New terms require new evidence and signatures. |
| 4. Register | Submit the verified statement to Drunix. Project the asset after valid commit and show Awaiting Tata acknowledgement. | Reconcile unknown outcomes by original transaction and operation IDs. Reject invalid endorsements, stale definitions and duplicate canonical references. Two applications submitting the same underlying claim must converge on one valid registration even if the PDFs differ. |
| 5. Acknowledge and value | Tata signs its decision. Citi verifies and signs the final valuation. SteelCo accepts or rejects that valuation. | Reject wrong actor, conflicting repeat or stale decision. A dispute or failed verification blocks valuation. A rejected valuation blocks the offering and preserves the history. |
| 6. Offer or resell | SteelCo opens a PUBLIC offering or names a financier for a SINGLE whole position. A holder can list owned units for resale. | Reject competing or invalid listings, ineligible invitees, stale valuation, insufficient free units or cutoff. Closing releases unreserved units and preserves valid reservations. |
| 7. Reserve purchase | Buyer signs exact quantity, amount and expiry. Institutional consent also includes the applicable seller approval. Wait for valid reservation before requesting funds. | No partial fill. A changed price or quantity requires fresh consent. Two buyers each requesting 200 of 300 units cannot both reserve. |
| 8. Hold, transfer and release | Provider places a durable hold. Submit its signed receipt to Drunix. After a valid ownership-transfer commit, release the funds and record the provider confirmation. | Insufficient funds, lost responses, reused receipts and rejected transfers require reconciliation. With an active hold, commit the cancellation fence before cancelling provider funds. After ownership moves, recover the release and show Payment release pending. |
| 9. Collect, pay and redeem | Commit the record-date holder snapshot, mark the invoice due, verify actual Tata collections, and prepare and approve payouts after full funding. Record each payout, close the payment and redeem. | Missing funds show outstanding or overdue. Reject mismatched or duplicate receipts. Collecting 40,000 against 100,000 leaves 60,000 outstanding and blocks payout. Reconcile failed or unknown payouts per holder. An already committed transfer determines entitlement even while seller payment release is pending. |

The three duplicate controls cover different records: exact upload bytes in Express, the underlying canonical claim in Drunix, and available or reserved units during trading. Financing conducted outside Drunix is outside the rail's coverage.

## Sale routes and delivery versus payment (DvP)

| SteelCo's route | Selection and scope |
| --- | --- |
| PUBLIC fixed price | SteelCo lists some or all units and retains the balance. Each buyer signs the exact listed terms. |
| SINGLE preferred institution | SteelCo offers the whole asset to one invited financier. The buyer and seller sign the exact purchase terms for the primary institutional sale. |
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
  routes/{auth,assets,settlements,operations,governance,transactions}.routes.ts
  routes/{submissions,offerings,servicing,workflow-events}.routes.ts
  controllers/{submission,attestation,offering,purchase,servicing}.controller.ts
  validators/{submission,attestation,offering,purchase,servicing}.validator.ts
  services/{submission,signature,verification,valuation,offering,purchase,servicing}.service.ts
  services/{eligibility,settlement}.service.ts
  services/workflow-view.service.ts       derive visible statuses, reasons and allowed actions
  repositories/{submission,evidence,offering,purchase,settlement,servicing,outbox}.repository.ts
  integrations/documents/{storage,extractor}.ts
  integrations/verification/{verification.port,fixture-verifier.adapter}.ts
  integrations/signing/{signer.port,demo-pem.adapter}.ts
  integrations/payments/{payment.port,simulator.adapter}.ts
  integrations/drunix/{gateway,identity,contract,transaction-tracker,events}.ts
  integrations/drunix/contracts/{asset,offering,settlement,servicing}.contract.ts
  workers/{main,extract,verify,ledger-submit,commit-reconcile,settle,maturity,collection,payout}.ts
  events/{workflow-events,workflow-notifier}.ts
  middleware/{authentication,authorization,error-handler}.ts
  utils/{audit,idempotency}.ts
  config/{prisma,permissions,swagger.spec}.ts
prisma/{schema.prisma,seed.ts,migrations/}
~~~

Controllers authenticate, parse and authorize input, invoke one service and map its result to HTTP. Services enforce state transitions and create durable intents. Repositories own transactional writes. Adapters translate ports into provider requests. A worker never calls a controller. Invoice and bond workflows share services and select asset-specific verification rules through their adapters. Use a shared ledger tracker for synchronous proposal errors, asynchronous commit outcomes and replay. Gateway evaluates reads and submits writes. Express never writes directly to Drunix's YugabyteDB world state.

## PostgreSQL model and transaction boundaries

Use the [checked-in Prisma schema](../../prisma/schema.prisma). Use decimal strings for money and unit counts at HTTP boundaries. Preserve canonical bytes and signatures exactly. Use `AuditEvent` and business transaction events to retain actor and outcome histories.

| Prisma models | How the backend uses them |
| --- | --- |
| User, Organization, Role, Permission, RolePermission, UserRoleAssignment, LedgerParticipant, SigningIdentity | Application login, desk permissions, participant mapping by channel, and public signing-key metadata. |
| AssetSubmission, SubmissionDocument, SubmissionVersion | Intake and draft revision, private object metadata and file digest, and immutable reviewed and signed terms. The existing document digest index does not enforce supplier-wide uniqueness. That integrity change accompanies upload. |
| SignedEvidence, VerificationAttempt | Source verification outcome, provider attempt and exact evidence for the accepted submission version. |
| Asset, AssetAttestation, ValuationRecord, ValuationDecision | Confirmed asset projection, signed review gates, valuation and supplier decision. The asset has a confirmed reference, state and ledger version. |
| MarketplaceListing, MarketplaceOrder, PurchaseConsent, Holding | Project ledger offerings, track purchase attempts and reservation transaction IDs, preserve signed consent, and show owned and locked units. The listing carries the named invitee where applicable. |
| SettlementWorkflow, PaymentOperation, PaymentReceipt, SimulatorAccount, SimulatorEntry | Settlement keyed by purchase ID, retryable provider operations, signed receipts and separate simulator balances and postings. |
| ScheduledPayment, RecordDateSnapshot, SnapshotEntry, CollectionReceipt, PayoutBatch, PayoutItem | Scheduled obligation, holder cutoff, matched collection, approved batch and individual payout results. |
| BusinessTransaction, BusinessTransactionEvent, LedgerTransaction, OutboxMessage, AuditEvent, EventCheckpoint | Durable commands, retry history, ledger submission and final status, work queues, audit history and ledger replay position. |

Save workflow transitions, audit and outbox tasks atomically. Record the intended operation before contacting a provider or Drunix. Keep submission and payment progress distinct from confirmed projections. Check the original ledger transaction or receipt after an unknown result. Replay ledger events idempotently and update the projection and checkpoint together.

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

Each row specifies body → success. Named view extensions add fields to View. Commands returning Accepted use 202. GETs return 200. Routes are grouped by resource so an upload request need never wait for extraction or payment. Scope the reads to the actor and expose named actions for signed or committed records.

| Method and path | Request → response |
| --- | --- |
| POST /auth/login, GET /me, GET /portfolio | Use seeded demo accounts. Return session, permitted actions and confirmed holdings. |
| POST /invoices/submissions | multipart field file → 202 {submissionId,status:"UPLOADED",statusUrl,eventsUrl,allowedActions}. |
| GET /invoices/submissions, GET /invoices/submissions/:id | No body → View + {draftFields,reviewIssues,versionId,assetId,verificationStatus}. This is the attestation screen's status read. |
| PATCH /invoices/submissions/:id/draft | {expectedRevision,fields} → updated View and issues. Allowlisted corrections only. Invalidate earlier signing challenges. |
| POST /invoices/submissions/:id/verify | {expectedRevision} → Accepted. Freeze the reviewed revision and queue source verification. |
| POST /invoices/submissions/:id/challenges | {expectedRevision,keyId} → Challenge after the verifier establishes the final statement. |
| POST /invoices/submissions/:id/attest | Approval → Accepted. Verify signature, store immutable signed version and queue registration. |
| GET /assets/:assetId | No body → View + {faceValueMinor,currency,payer,valuation,holdingSummary,maturity}. Redact evidence by role. |
| POST /assets/:assetId/challenges | {action,expectedLedgerVersion,keyId,terms} → Challenge for one of the next three signed writes. |
| POST /assets/:assetId/attestations | Approval → Accepted. Signed terms contain gateCode, decision, documentHash and optional evidenceHash/reasonCode. |
| POST /assets/:assetId/valuations | Approval → Accepted. Terms contain amountMinor,currency,custodianAttestationId and optional calculationHash. |
| POST /assets/:assetId/valuation-decisions | Approval → Accepted. Terms contain valuationId, ACCEPTED or REJECTED and optional reasonCode. |
| POST /assets/:id/offering-challenges, POST /assets/:id/offerings | {valuationId,mode,totalUnits,offeredUnits,closesAt,inviteeId?,keyId} → Challenge; Approval → Accepted. |
| POST /assets/:id/resale-listings | Signed holder approval → Accepted for a fixed-price public or named-institution resale. |
| GET /offerings, GET /offerings/:id | Scoped filters/cursor → {items,nextCursor} or View + {assetId,mode,availableUnits,unitPriceMinor,currency,expiresAt}. |
| POST /offerings/:id/purchases | {units,keyId} → 201 {purchaseId,challenge}. Freeze exact public checkout terms before the wallet signs. |
| POST /purchases/:id/confirm | Approval → Accepted. If confirmed available units later fall short, return reason INSUFFICIENT_UNITS in operation status. |
| POST /offerings/:id/purchases for SINGLE | {totalMinor,currency,expiresAt,keyId} → purchase ID and buyer challenge for the full supply. Collect the named buyer and applicable seller approvals over those terms before confirming. |
| POST /offerings/:id/close, POST /settlements/:id/cancel | Owner approval closes an offering. Buyer approval starts the reservation cancellation. The worker reconciles the provider and completes cancellation after the required evidence is available. |
| GET /settlements/:id | No body → View + {purchaseId,units,totalMinor,currency,reservationStatus,paymentStatus,ownershipStatus}. |
| GET /operations/:id, GET /workflow-events | Operation → {operationId,status,subjectId,reasonCode?,result?}. Bearer-authenticated SSE stream filtered to authorized subjects. |
| GET /assets/:id/servicing | No body → View + {dueDate,collectionStatus,matchedMinor,outstandingMinor,payoutStatus,ownEntitlementMinor?}. |
| POST /operations/collections, POST /operations/payouts/:id/approvals | Proposed operator-only simulated collection {assetId,reference,amountMinor,currency,payerId} → Accepted; distinct authorized checker submits {decision,approval} → Accepted. Bank evidence must come from provider reconciliation. |

A signed command uses the server-stored challenge bytes. Compare all signed terms with the current subject. Session credentials authorize access and the participant signature authorizes the business action. For status reads the UI renders allowedActions supplied by Express. Use 400 malformed, 401 unauthenticated, 403 unauthorized, 404 invisible/missing resource, 409 duplicate/stale/conflicting state, 413 oversized PDF, 415 unsupported file, 422 invalid terms/signature, 503 temporarily unavailable before durable acceptance. Return intake failure synchronously only if known before acceptance. Subsequent failures appear in the operation view and SSE.

Example after valid registration:

~~~json
{"id":"asset-7","status":"AWAITING_PAYER_ACKNOWLEDGEMENT","revision":"1","allowedActions":[{"code":"REVIEW_PAYER_ACK","method":"POST","href":"/api/assets/asset-7/challenges"}]}
~~~

That action is visible to the authorized Tata signer. SteelCo sees the same confirmed state with its own permitted actions. Example SSE data: {"eventId":"evt-81","subjectId":"asset-7","revision":"1","status":"AWAITING_PAYER_ACKNOWLEDGEMENT"}. Publish only after local commit. Refresh the current view on reconnect.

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

**Post-registration Go calls.** Use the `AssetContract:` prefix for writes and `QueryContract:` for reads. B means `{operationId,assetId,expectedLedgerVersion}`. W means `{operationId,assetId,ledgerVersion,state,recordId}`. Payment ID means `{assetId,paymentId}`. Use the JSON field names in the Go models. The signed asset action uses domain `harvey.asset-action.v1`, a zero byte and compact Go-order JSON of `{channelId,action,keyId,request}`. Send its key ID and signature in the transient `actionApproval` entry.

| Function | Public argument, transient input and reply |
| --- | --- |
| RecordVerification | B + `{gateCode,decision,documentHash,evidenceHash?,reasonCode?}` and actor approval. Returns W. |
| AnchorValuation | B + `{valuationId,custodianAttestationId,amountMinor,currency,calculationHash?}` and Citi approval. Returns W. |
| RecordValuationDecision | B + `{valuationId,decision,reasonCode?}` and SteelCo approval. Returns W. |
| OpenOffering / CloseOffering | B + `{offeringId,valuationId?,mode,totalUnits,offeredUnits,closesAt,inviteeId?}` or B + `{offeringId}` and owner approval. Returns W. |
| CreateResaleListing | B + `{offeringId,sellerId,mode,units,unitPriceMinor?,dealTotalMinor?,inviteeId?,closesAt}` and seller approval. Returns W. |
| ReserveUnits | One purchase ID argument and `purchaseConsent` transient envelope. Include `sellerApproval` for the primary institutional sale. Returns `{purchaseId,consentDigest,reservationTxId}`. |
| BeginReservationCancellation | `{settlementId,reasonCode}` and buyer approval. Returns the settlement in cancellation pending. |
| CancelReservation / TransferReservedUnits / ConfirmPaymentReleased | `{settlementId,proofHash}` and a `paymentReceipt` transient envelope for the applicable purpose. Returns the settlement. Read it with `ReadSettlement(settlementId)`. |
| TakeRecordDateSnapshot / MarkPaymentDue | Payment ID. Returns the snapshot or scheduled payment. |
| RecordPayerFunding / RecordPayoutStatus | `{assetId,paymentId,proofHash}` and a `servicingReceipt` transient envelope. Returns the scheduled payment or payout batch. |
| PreparePayoutBatch / ApprovePayoutBatch | Payment ID. Approval also takes the batch digest as a separate argument. Returns the payout batch. |
| CloseScheduledPayment / RedeemAsset | Payment ID or asset ID, respectively. Returns the closed payment or redeemed asset. |


A successful proposal returns function output. Record the Gateway txId before losing the ability to query its outcome. Only VALID commit advances confirmed state. INVALID preserves the last valid projection. UNKNOWN queues reconciliation using original txId and stable operation/receipt. An absent receipt alone cannot prove failure. The committing peer invokes endorsement validation and checks read versions; competing reservations can both simulate successfully and only one commit. Record the winner before calling the simulator.

## Signing and identity

Harvey uses Ed25519 signatures for business actions. The Drunix Gateway caller uses an enrolled network certificate to relay the transaction. Chaincode checks both the caller's relay authority and the signature from the participant who approved the action.

- **Demo signing.** Reuse the enrolled Ed25519 PEM keys for SteelCo, Tata, Citi custody, Citi valuation and the external verifier. A local demo signer loads the corresponding file only for an authorized action. Keep private keys outside PostgreSQL, Git, the public API and the transaction. Generate and enroll the test buyer's public key with a proof of possession before checkout.
- **Browser signing.** Use Web Crypto Ed25519 in a supported browser. Keep the non-exportable private key in IndexedDB, enroll the raw public key with proof of possession, and return only the key ID and signature after signing a server-prepared challenge. Harvey handles this without a browser wallet extension. User enrollment and device recovery belong to the later KYC work.
- **Citi routing.** Use the Org2 Gateway identity already enrolled as Citi's registrar for the demo. An Org1 Gateway identity can relay Citi's actions only if it is independently authorized as an additional relay. Confirm the caller identity before wiring these actions.
- **Citi verification and valuation.** For `RecordVerification`, Citi's custody signer signs the request. For `AnchorValuation`, use Citi's separate valuation signer. The Gateway sends the request as a normal argument and UTF-8 JSON `{keyId,signatureBase64}` in the proposal's `actionApproval` transient entry. The chaincode reads the expected key ID from the asset's pinned definition, finds the enrolled public key on Drunix, checks its owner and revocation status, reconstructs the canonical bytes, and verifies the signature. The same signed terms bind the channel, action, key ID, request and expected ledger version. Publish the result only after valid commit.

## PDF extraction jobs and live updates

The upload route returns `202` with a submission ID. Durable file storage makes the accepted PDF available to the worker. In one PostgreSQL transaction, save the submission, document metadata and extraction `OutboxMessage`. Keep only IDs and the private object reference in the job. A worker claims the job with a lease, extracts fields outside the database transaction, and writes the resulting draft and status together. Use stable job keys and revision checks so retry or late delivery cannot overwrite a newer draft.

The worker may check PostgreSQL for due jobs. The frontend opens one authenticated SSE stream with `fetch()` and the existing bearer header. A PostgreSQL notification can wake the SSE process across worker and web processes after a committed change. Send only an authorized subject ID, revision and status. The screen then fetches the current submission once to render the extracted fields. On reconnect, re-read the current view because the notification is a wake-up signal and PostgreSQL holds the saved state. Fetch the initial view after opening the stream so work that finished before subscription is visible. The browser needs no recurring status requests.


## Worker and adapter contracts

Commit state change + audit + outbox together. Claim due jobs with row locks/leases, release the DB transaction before network I/O, and atomically persist the outcome plus next job. Dedupe jobs by operation/stage. Recover expired leases on restart. Kafka is an optional transport after outbox commit; duplicate delivery must produce the same effect. Use bounded retries for transient errors, then an operator-visible discrepancy. Keep SSE and browser polling outside worker execution.

| Boundary | Proposed request → response and recovery |
| --- | --- |
| Extractor | {documentRef,documentHash} → {fields,issues,extractorVersion}. Verify object digest. |
| External verifier | {jobId,submissionId,revision,attributes,documentHash} → {status:MATCH or MISMATCH or UNAVAILABLE,issuerId,keyId,format,verifiedReference?,sourceEvidence?,reasonCode?}. Pin the result to that revision and obtain the issuer signature over the final statement. Queue registration after both signatures pass. |
| Payment simulator | placeHold({settlementId,buyerId,sellerId,totalMinor,currency,termsDigest}); getStatus({settlementId}); releaseToSeller({settlementId,holdRef,transferTxId}); cancelHold({settlementId,holdRef,reasonCode}). Proposed result {state,providerRef,receipt?}. Signed receipt binds version, purpose, provider/key, settlement, parties, amount, currency, hold ref, provider operation ref and time. Simulator controls signer. Use stable provider idempotency keys. Future adapter must demonstrate equivalent hold and recovery guarantees. |
| Settlement recovery | Persist intent before each call. Timeout → getStatus with same settlement ID. Require terminal provider evidence before releasing a reservation after a hold failure. Before cancelling an active hold, serialize against any submitted transfer and establish its final outcome. After valid transfer retry release only. Persist provider receipt before submitting ledger confirmation. |
| Collection and payout | Fetch incoming receipts by cursor, dedupe provider refs and match reference, payer, currency and amount. Allocate against committed snapshot only. Propose integer proportional entitlements, explicit residual, maker/checker approval and stable per-holder payout key. Unknown payout → query provider before retry. Partial funding blocks payout until fully funded. |
| Authorization | SteelCo signs submission, valuation decision and offering; Tata signs payer decision; Citi's assigned desks sign verification/valuation; investor signs purchase; provider signs money evidence. Authorized service relays proofs. Governance enrolls keys, regulator observes. Team must approve endorsement organizations per operation and separate custody, purchase and payout approval duties. |

## Implementation phases and handoff

| Phase | Scope | Status |
| --- | --- | --- |
| 1 | Seeded demo login, private invoice upload, exact-file deduplication, durable PDF extraction, draft review and SSE updates | Implemented |
| 2 | Verify a frozen draft with the fixture adapter, collect signatures over the shared statement and register via Gateway | Planned |
| 3 | Tata acknowledgement or dispute, Citi review and valuation, SteelCo valuation decision | Planned |
| 4 | Offerings, resale, signed purchase and valid reservation | Planned |
| 5 | Provider fund hold, Drunix transfer, payment release and cancellation reconciliation | Planned |
| 6 | Holder snapshot, payer collections, approvals, payouts and redemption | Planned |

### Phase 1 handoff

The local smoke test confirmed seeded login, one submission and extraction job from two concurrent identical uploads, rejection of a non-PDF, role-scoped reads, extraction after worker startup, SSE notification, and invalid or stale draft edit rejection. The worker extracted an amount of 10000000 paise from the synthetic invoice.

- PostgreSQL migration `20261128172000_invoice_intake` adds the submission's channel and a unique supplier-document key derived from channel, participant and PDF digest. Keep canonical claim deduplication at ledger registration in phase 2.
- The seed creates five human demo accounts. The external verifier remains a service identity. The application seed reads registrar identities from the environment and maps the already enrolled SteelCo, Tata and Citi participants. The test buyer still needs ledger enrollment before checkout.
- From `backend/`, use `npm run dev` for the HTTP server and `npm run worker` in a second terminal. Configure the same `DATABASE_URL` and `PRIVATE_DOCUMENT_DIR` for both. The demo uses a local private directory and text extraction. Image-only PDFs need OCR or manual review.
- Upload one PDF as multipart `file`, up to 10 MiB. An accepted upload returns `202`. A duplicate returns `409 DUPLICATE_PDF` and the original submission URL. The list and detail endpoints are scoped to the enrolled originator. Draft edits take an expected integer revision.
- Read the Bearer-authenticated `GET /api/workflow-events` stream with fetch. The worker uses PostgreSQL notifications after commit and Express sends `submission.updated` with subject ID, revision and status. The frontend reads the updated submission. Re-fetch the current submission after opening or reconnecting to the stream.
- Phase 1 ends at draft review. It produces no registration proof or asset write on Drunix. Phase 2 starts by queuing verification for a frozen revision, then preparing the final canonical signing bytes.
## Implementation order and acceptance checks

1. Deliver upload, extraction, immutable review and SSE with real Postgres and private storage. Race identical PDFs, retry an upload after response loss, and verify audit and cleanup.
2. Wire wallet signatures, verifier fixture and registration to the local Drunix network. Check Go/TypeScript canonical bytes, duplicate PDF versus duplicate claim, revoked key, wrong issuer, stale version, VALID/INVALID/UNKNOWN and replay after worker crash.
3. Implement signed payer, custodian, valuation and supplier decisions with scoped reads. Demonstrate dispute, failed verification and rejected valuation. Confirm a ledger event replay cannot create a second workflow job.
4. Deliver PUBLIC offering and buyer consent end to end. Test two buyers racing for 200 of 300 units, a replayed signed purchase, tampered price, expired approval and a buyer attempting to access another buyer's evidence. Exercise SINGLE through the named financier and seller consent path.
5. Exercise hold, transfer, release and restart at each boundary. Demonstrate one financial posting and one ownership change per purchase, including lost provider replies. Confirm aggregate holdings equal fixed supply.
6. Exercise maturity with retained units, overdue and partial collection, a failed payout item and rounding residual. Reconcile snapshot totals, cash received, distributions and remaining obligation before redemption.

Before finalizing integrations, settle four team decisions: provider receipt/recovery guarantees; business signers and network endorsement policy; durable worker and frontend transition contracts; and maturity cutoff, partial payment, residual and closure policy. The proposed interfaces above give each discussion a concrete starting point.
