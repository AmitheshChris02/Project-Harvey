# Invoice intake through valuation decision

**Status:** Planning draft with proposed PostgreSQL and Drunix contracts

This flow starts when an authorized supplier uploads an invoice PDF. It ends when Drunix confirms the supplier's acceptance or rejection of Citi's final valuation. SteelCo is the supplier and Tata is the buyer in the demo.

## High-level flow

1. **Upload and fingerprint the PDF.** Express checks that the signed-in user can submit for the supplier, validates the file, and calculates a hash from the uploaded bytes. Harvey checks for an exact duplicate within the supplier's submissions before extracting fields. An exact duplicate is blocked and recorded in the audit trail. If the original is still processing, the user can follow that submission. A database uniqueness check protects against simultaneous uploads. Harvey keeps the accepted PDF in private document storage.
2. **Extract and review invoice details.** Harvey populates the invoice number, supplier, buyer, amount, currency, invoice date, and due date. The backend checks required fields, organization identities, a positive amount, and consistent dates. The supplier reviews uncertain fields and signs the submission, binding their approval to the reviewed details and PDF hash. Changing the signed details or document requires a new signature and verification result.
3. **Check the underlying claim.** Harvey derives a stable claim identifier so a second PDF of the same invoice cannot create another claim. The PDF hash identifies the exact file. The claim identifier identifies the underlying invoice. Supplier identity, invoice number, and financial year are a candidate combination. A revised document for an existing claim goes to review.
4. **Queue the verification request.** Harvey saves the job in the PostgreSQL outbox in the same transaction as the submission status. A background worker polls the outbox, loads the identified submission version, and calls the invoice verification adapter. The hackathon adapter uses predictable demo data. A real provider can be connected through the adapter later.
5. **Save the result and update the UI.** The worker saves the result against the exact submission version it checked. Express sends a status update to the browser using server-sent events (SSE). The browser can fetch the saved status after a refresh or reconnect. A match queues registration, a mismatch goes to review or rejection based on the reason, and a temporary failure remains pending for retry. Repeated job delivery should have the same effect as processing it once.
6. **Register the asset on Drunix.** A background worker submits the common asset record through the Drunix Gateway. Chaincode checks caller authority, required participant admission, the approved asset type and rule version, claim uniqueness, and any evidence that the rulebook requires. The ledger records the asset and reserves its claim identifier in the same transaction. The PDF stays in private storage, with its hash recorded on Drunix. If the submission outcome is uncertain, the worker checks the original transaction before retrying. Harvey shows **Registered · Awaiting Tata acknowledgement** after a confirmed commit.

## PDF upload data model

The [invoice upload UML](invoice_upload.puml) shows existing identity tables, the proposed upload records, and the audit changes. It covers the initial upload through an accepted or rejected response.

| Record | What the upload uses or writes |
| --- | --- |
| `User`, `Organization`, `Role`, `UserRoleAssignment` | Reuse the seeded accounts and role assignments. Express checks upload permission and derives the supplier from the authenticated user. Existing IDs are PostgreSQL `text`. |
| `AssetSubmission` | Create a UUID for the submission, reference the supplier organization, set the asset type to `INVOICE`, and start at `UPLOADED`. |
| `SubmissionDocument` | Link the PDF metadata to the submission. Save the private storage key, original filename, confirmed media type, size in bytes, and SHA-256 digest. The proposed digest column is `bytea` constrained to 32 bytes. |
| `AuditEvent` | Reuse the audit table and add a request ID, an optional reason code, and an optional submission ID. A rejected upload can be audited against the request even when it creates no submission. |

Enforce uniqueness on the document's supplier organization and PDF hash. The document's supplier must match its submission's supplier. A concurrent duplicate caught by this constraint is audited after the unsuccessful database transaction rolls back. An authorized user can follow the existing submission when Harvey identifies a duplicate. A second PDF of the same invoice is checked using the claim identifier after extraction.

Store the PDF privately before committing the submission, document metadata, and success audit event in one PostgreSQL transaction. If the database write fails after storing the file, discard the unreferenced upload or recover it through cleanup. Express returns the saved status and permitted next actions for the UI.

New upload records and the proposed audit extension carry `createdAt`, `createdBy`, `updatedAt`, and `updatedBy`. Actor identifiers are text and may refer to a user or service. Accepted document metadata and audit events are immutable, with update values fixed at creation. The diagram shows the identity tables as they exist today. Applying the audit-column convention to legacy tables remains a schema migration decision.

The upload uses the signed-in user's permissions. Public keys belong to registered signing identities and are looked up by key ID when verifying a later signature.

### YugabyteDB at the upload boundary

The upload endpoint makes **zero Drunix calls and creates zero YugabyteDB records**. At this point Harvey has accepted a PDF for processing. There is no registered ledger asset yet.

| Storage | What upload records |
| --- | --- |
| Private document storage | The accepted PDF bytes. |
| Harvey PostgreSQL | The submission ID and `UPLOADED` status, document metadata and SHA-256 hash, the audit event, and the extraction outbox job. A rejected upload records the attempt and reason. |
| Drunix YugabyteDB | Zero writes for accepted, duplicate, or rejected uploads. The first asset state write happens at a later, successfully committed Drunix registration. |

## Buyer acknowledgement

Tata's acknowledgement follows registration. Express gives an authorized Tata employee access to the registered version of the PDF and checks its hash against the ledger record. The employee signs a decision tied to the asset and the document version. Chaincode records the decision if the asset's rules allow it at that stage and the designated party has authorized it. An adapter match, a confirmed ledger registration, and a buyer acknowledgement each record a different outcome.

## Shared chaincode across asset types

The same chaincode handles shared operations such as registration and recording a confirmation. The versioned asset type definition specifies the required parties, evidence, and allowed state changes. Express and its adapters handle asset-specific work such as extracting invoice fields and checking an external invoice reference. A bond can use the same ledger operations with different evidence and approvers.

### External verification result

Harvey will use signed evidence from an approved external source. The adapter obtains or extracts that evidence, and Drunix checks the issuer's signature against a trusted public key and confirms that the signed details match the claim being registered. The ledger records which issuer signed the evidence and which claim the evidence supports. Each asset type's rulebook specifies the sources and evidence it accepts.

For invoices covered by GST e-invoicing, the evidence can be the signed e-invoice data or signed QR code issued by a GST Invoice Registration Portal (IRP). The IRP signs its own invoice particulars and Invoice Reference Number (IRN). SteelCo's separate signature binds its Harvey submission to the exact PDF hash. Checking whether the IRN is still active is a separate lookup. Production API access and the exact evidence format for Drunix still need to be confirmed. [GSTN e-invoicing overview](https://tutorial.gst.gov.in/downloads/news/e_invoice_overview.pdf)

For the hackathon, the mock verifier signs demo evidence with its own demo key. Drunix can demonstrate the same issuer and signature checks, and Harvey labels the result as simulated.

## Demo walkthrough

**Uploaded → Ready to review and sign → Verification queued → Demo invoice check passed → Drunix registration pending → Registered · Awaiting Tata acknowledgement**

**Tata acknowledged → Citi verification passed → Citi valuation recorded · Awaiting SteelCo decision → Valuation accepted or Returned to SteelCo**

- Re-upload the same PDF and show the duplicate attempt in the audit trail.
- Submit a different invoice with a mocked amount mismatch and show that registration is blocked.
- Simulate a temporary adapter failure and show the verification job retry.

## PostgreSQL model after upload

The [invoice flow UML](invoice_upload.puml) covers the upload tables and their links to later records. These are proposed logical tables. Existing identity tables and IDs are reused. Map the extensions to Prisma without changing existing callers until their migration is planned.

All listed tables use `createdAt` and `updatedAt` as `timestamptz`, and `createdBy` and `updatedBy` as `text` actor references. Backfill these when extending legacy tables. Signed snapshots, evidence and audit events are append-only, with update fields fixed at creation. Optional columns are marked with `?`. PostgreSQL holds the workflow and ledger projection. Private storage holds the file and restricted evidence.

| Table | Columns beyond the common audit columns | Purpose and constraints |
| --- | --- | --- |
| `AssetSubmission` extension | `currentVersionId uuid?`, `assetId text?`, `status text`, `statusReasonCode text?` | Holds the current workflow and links the confirmed asset. Current version must belong to this submission. Asset link is unique when set. |
| `SubmissionVersion` | `id uuid PK`, `submissionId uuid FK`, `version integer`, `documentId uuid FK`, `definitionVersion integer`, `supplierOrgId text FK`, `buyerOrgId text FK`, `invoiceNumber text`, `financialYear text`, `documentType text`, `invoiceDate date`, `dueDate date`, `faceValueMinor bigint`, `currency text`, `attributes jsonb`, `claimFingerprint bytea`, `contentHash bytea`, `supplierKeyId text FK`, `supplierSignature bytea`, `signedAt timestamptz` | Immutable submitted snapshot. Unique submission and version. Document must belong to the same submission. Before signing, extraction and user corrections can be saved as a draft in `AssetSubmission.draftFields jsonb?`, with `reviewIssues jsonb?` for structured field errors. |
| `ClaimIdentity` | `assetTypeCode text`, `claimFingerprint bytea`, `submissionId uuid FK` | Composite primary key on type and fingerprint. Claim the key when saving the signed version. An authorized correction can reuse the original submission, and Drunix independently enforces ledger uniqueness. |
| `SigningIdentity` | `keyId text PK`, `issuerOrActorId text`, `organizationId text? FK`, `userId text? FK`, `purpose text`, `algorithm text`, `publicKeyOrCertificate text`, `status text`, `validFrom timestamptz`, `validUntil timestamptz?` | Identifies supplier, buyer, Citi, or issuer keys. Keep historical keys for verification and keep private keys with their signers. Drunix needs its own governed authorization and issuer trust configuration. |
| `SignedEvidence` | `id uuid PK`, `submissionVersionId uuid FK`, `kind text`, `issuerId text`, `keyId text FK`, `format text`, `payloadRef text`, `payloadSha256 bytea`, `issuedAt timestamptz?`, `isSimulated boolean` | Retains a private reference to the original signed evidence and signature. The portal's evidence and Harvey's comparison result are distinct. |
| `VerificationAttempt` | `id uuid PK`, `submissionVersionId uuid FK`, `jobId uuid`, `attemptNo integer`, `checkCode text`, `status text`, `reasonCode text?`, `evidenceId uuid? FK`, `startedAt timestamptz`, `finishedAt timestamptz?` | Tracks background source checks, including timeout, mismatch and pass. Unique job and attempt number. Repeated delivery of a completed job must not enqueue a second registration. |
| `Asset` projection extension | Existing `assetId text` and common asset fields, plus `submissionVersionId uuid? FK`, `definitionVersion integer?`, `claimFingerprint bytea?`, `documentHash bytea?`, `faceValueMinor bigint?`, `ledgerVersion bigint?`, `currentValuationId uuid?` | Records confirmed ledger state. New registrations populate these fields. Nullable extensions allow migration of legacy assets. Link each registered version once. |
| `AssetAttestation` | `id uuid PK`, `assetId text FK`, `submissionVersionId uuid FK`, `gateCode text`, `decision text`, `signerKeyId text FK`, `signedAt timestamptz`, `signature bytea`, `documentHash bytea`, `evidenceHash bytea?`, `reasonCode text?`, `ledgerOperationId text FK` | Records Tata's acknowledgement or dispute, and Citi's separate custodian pass or fail. Save private notes or detailed checklists as protected evidence if needed. |
| `ValuationRecord` | `id uuid PK`, `assetId text FK`, `custodianAttestationId uuid FK`, `amountMinor bigint`, `currency text`, `valuedAt timestamptz`, `methodCode text`, `calculationRef text?`, `calculationHash bytea?`, `signerKeyId text FK`, `signedAt timestamptz`, `signature bytea`, `ledgerOperationId text FK` | Citi's signed final valuation. Keep the amount and currency on the ledger subject to channel visibility approval. Supporting calculations stay private. |
| `ValuationDecision` | `id uuid PK`, `valuationId uuid FK UNIQUE`, `decision text`, `reasonCode text?`, `signerKeyId text FK`, `signedAt timestamptz`, `signature bytea`, `ledgerOperationId text FK` | One signed SteelCo acceptance or rejection for the current valuation. A transport retry reuses the same decision. A rejection returns the workflow to SteelCo and preserves the asset and prior valuation. |
| `BusinessTransaction` and `LedgerTransaction` extensions | Business transaction provides the stable operation ID (UUID value stored as text) and scoped idempotency key. Ledger attempts add `submissionVersionId uuid? FK`, permit `assetId text?` before registration, and retain function, argument hash, network transaction ID, attempt number, submitted/confirmed timestamps, outcome and reason. | Track `INTENT`, `SUBMITTED`, `COMMITTED`, `INVALID`, and `UNKNOWN`. Unique operation and attempt number, and unique network transaction ID when present in its channel. The `ledgerOperationId` fields above reference the stable business operation rather than an individual network attempt. |
| `OutboxMessage` | `id uuid PK`, `jobType text`, `subjectId text`, `dedupeKey text UNIQUE`, `payload jsonb`, `status text`, `attempts integer`, `nextAttemptAt timestamptz`, `leaseUntil timestamptz?`, `lastErrorCode text?` | Queues extraction, external checks and ledger submissions. Payload holds references to saved versions or operations. The polling worker operates independently of the browser. |
| `AuditEvent` extension | Add `submissionVersionId uuid?`, `ledgerTxId text?`, `jobId uuid?`, `previousState text?`, and `resultingState text?` to the upload audit fields. | Covers review, signature checks, verification attempts, ledger intent and result, and every saved transition. Record failures even if the attempted write rolls back. |

Use integer minor units for money and 32-byte digests in PostgreSQL. Validate positive amounts, compatible currency, unique signed versions, and valid decisions. Save workflow changes, their audit events, and any resulting outbox job in one transaction. After a ledger commit, update the projection, advance the workflow, and audit the result together. SSE announces saved changes. Express reads saved state and returns the status and actions allowed for that user.

## Proposed Drunix payloads

**Agreed registration boundary.** Express calls `AssetContract.RegisterAsset` once for the signed submission version. Within that transaction, chaincode authorizes the caller, checks the scoped operation ID, loads the approved definition, verifies SteelCo's signature and the issuer's original signed evidence, and compares the authenticated particulars. It derives the invoice fingerprint from supplier GSTIN, financial year, document type, and document number. It reads the proposed asset ID, fingerprint key, and verified IRN key before writing. A valid commit creates the asset in `AWAITING_PAYER_ACKNOWLEDGEMENT`, anchors the document hash, reserves both unique references, and saves the operation result together.

An identical retry returns the original result to an authorized caller. A changed payload under the same operation ID produces a conflict. After an uncertain outcome, Express checks commit status and can call `QueryContract.ReadRegistrationResult` with the original operation ID. A missing result alone cannot establish failure. `QueryContract.ReadAsset` returns confirmed shared state. See the [Go planner, §3.6](../Chaincode%20Build%20Plan%20and%20Architecture%20Corrections%20%28Drunix%20facts%20applied%29.md) for trust administration and implementation responsibilities.

These are wire shapes for design review. Function names map to the chaincode plan where possible. Upload, extraction, SteelCo signing, and the worker's source lookup have **no Drunix write**. The first ledger call follows a successful source match. The signed submission and source evidence accompany registration so chaincode can verify their binding to the claim.

```ts
type HexSha256 = string; // 64 lowercase hex characters
type MinorUnits = string; // base-10 integer, e.g. "700000000" for ₹70 lakh
type Signature = { keyId: string; signatureBase64: string };
type Operation = { operationId: string };
type AssetUpdate = Operation & { assetId: string; expectedLedgerVersion: string };

// AssetContract.RegisterAsset. Atomic registration and document anchoring.
type RegisterAsset = Operation & {
  assetId: string;
  assetTypeCode: string;
  definitionVersion: number;
  submissionVersionId: string;
  originatorOrgId: string;
  counterpartyOrgId: string;
  claimFingerprint: HexSha256;
  documentHash: HexSha256;
  attributesHash: HexSha256;
  faceValueMinor: MinorUnits;
  currency: string;
  issueDate: string;
  maturityDate: string;
  sourceEvidence: { issuerId: string; keyId: string; format: string; hash: HexSha256 };
};
type RegistrationProof = {
  supplierApproval: Signature;
  signedSubmissionBase64: string;
  issuerSignedEvidenceBase64: string;
};

// RecordVerification. The asset definition determines the expected signer and decisions.
type RecordAttestation = AssetUpdate & {
  attestationId: string;
  gateCode: "PAYER_ACKNOWLEDGEMENT" | "CUSTODIAN_VERIFICATION";
  decision: "ACKNOWLEDGED" | "DISPUTED" | "PASSED" | "FAILED";
  documentHash: HexSha256;
  evidenceHash?: HexSha256;
  reasonCode?: string;
  signedAt: string;
  actorApproval: Signature;
};

// AnchorValuation. Citi approves the final valuation for the supplier to consider.
type RecordValuation = AssetUpdate & {
  valuationId: string;
  custodianAttestationId: string;
  amountMinor: MinorUnits;
  currency: string;
  valuedAt: string;
  calculationHash?: HexSha256;
  signedAt: string;
  citiApproval: Signature;
};

// RecordValuationDecision. Proposed new operation.
type DecideValuation = AssetUpdate & {
  decisionId: string;
  valuationId: string;
  decision: "ACCEPTED" | "REJECTED";
  reasonCode?: string;
  signedAt: string;
  supplierApproval: Signature;
};

type LedgerWriteResult = {
  operationId: string;
  assetId: string;
  ledgerVersion: string;
  state: string;
  recordId: string;
};
```

| Write | Rules and confirmed result |
| --- | --- |
| **Register asset** | Check registration authority, supplier approval, trusted issuer signature and match against the submitted particulars, document binding, and claim uniqueness. Reserve the fingerprint with the asset write. The resulting state is **Awaiting Tata acknowledgement** for invoices. |
| **Record Tata's decision** | Require the designated payer and the registered document hash. An acknowledgement moves to **Awaiting Citi verification**. A dispute blocks that progression. |
| **Record Citi verification** | Require the assigned custodian role and a prior acknowledgement. A pass moves to **Awaiting Citi valuation**. A failed check records its outcome and blocks valuation. |
| **Record Citi valuation** | Require the authorized Citi valuation signer and the passing custodian attestation. Record the final amount and currency separately from face value. The result is **Awaiting SteelCo decision**. |
| **Record SteelCo's decision** | Require the originator's authorized signer, the current valuation ID, and a pending decision. Acceptance permits progression to a later workflow. Rejection returns the workflow to SteelCo and preserves the registered asset, ownership, and valuation history. |

For signed actions, agree on canonical bytes and bind the signature to the channel, operation type, subject and exact reviewed values. Verify signer authority and asset version on chain. Replaying the same operation and payload recovers the original result. Reusing an operation ID with different data is rejected. The Gateway transaction ID and commit status are tracked separately from the chaincode's proposed result. An unknown submission result stays pending while Harvey checks the original transaction.

The registration proof is a separate logical payload for authorized endorsers. Use a private delivery mechanism supported by the target Drunix version if the raw evidence is restricted. Avoid placing the full GST evidence or private PDF in ordinary channel arguments. Confirm which organizations may see the valuation amount before using the shared amount fields. The channel's committing peers store the resulting shared registration, attestations, valuations and decisions against the same asset ID.

## Go chaincode implementation plan through registration

### Implemented registration wire format

The first implementation accepts `HARVEY_SIGNED_INVOICE_V1`, a signed invoice fixture format. Its issuer key is enrolled through governance. Native GST portal signatures and issuer formats require a separate verifier.

- Send the registration request as one JSON argument and put the JSON-encoded `RegistrationProof` in the proposal's transient map under `registrationProof`. The network configuration must restrict that proposal to authorized endorsers.
- Encode signed payloads as the exact compact JSON emitted by Go's `json.Marshal` for the structs in `model/evidence.go`. Sign with Ed25519 over the UTF-8 domain string, one zero byte, and the exact payload bytes. Use standard padded Base64 for proof bytes, public keys and signatures.
- The supplier signs `SignedSubmission` with domain `harvey.register-asset.v1`. Allocate the asset, operation and submission-version IDs before signing. At signing time all four fields of `request.sourceEvidence` are empty strings. Express fills them after obtaining the issuer response.
- The issuer signs `InvoiceEvidence` with domain `harvey.invoice-evidence.v1`. Wrap the payload and signature as `SignedInvoiceEvidence`. The registration evidence hash is the lowercase SHA-256 hex digest of the original envelope bytes. The attributes hash covers the canonical `InvoiceAttributes` JSON. The claim fingerprint covers the zero-byte-separated sequence `harvey.invoice.claim.v1`, supplier GSTIN, financial year, document type and document number.
- Configure the same `HARVEY_BOOTSTRAP_IDENTITY` in each chaincode runtime. Obtain that identity using `IdentityContract.ReadCallerIdentity` with the deployment credential. The configured identity calls `BootstrapGovernance`, then governance admits parties, activates the invoice definition, and enrolls keys. Participant key enrollment verifies an Ed25519 signature over the compact `SigningKey` JSON in domain `harvey.enroll-signer.v1`. The originator's participant record identifies the Fabric caller permitted to register on its behalf.

The module root is `chaincode/trusted-asset/` at the repository root. The following filenames and signatures specify the planned invoice registration implementation. Upload, extraction, source lookup, and commit polling run in the backend. Post-registration actions have their own payloads above.

### Files and types

| Path under the module root | Contents |
| --- | --- |
| `go.mod`, `main.go` | Module `trustedasset`. `func main()` constructs and starts the chaincode with the asset, identity, governance, approval and query contracts. It has no return value. |
| `model/registration.go` | `RegisterAssetRequest` matches the public registration payload above. `RegistrationProof` matches its private proof payload. `RegistrationReceipt` stores the request digest and original `WriteResult`. |
| `model/asset.go`, `model/definition.go`, `model/control.go` | Ledger types `Asset`, `AssetTypeDefinition` and `ParticipantRecord`. The active definition selects the claim identity rule, acceptable issuer evidence and initial state. |
| `model/identity.go` | `Caller`, `SigningKey`, `ParticipantKeyRequest`, `IssuerKeyRequest` and `RevokeKeyRequest`. Key requests identify the principal, key ID, algorithm, public key, permitted purpose and validity window. Participant enrollment also carries proof of possession. Revocation identifies the key and reason. |
| `model/evidence.go` | `VerifiedInvoiceEvidence` holds authenticated supplier GSTIN, payer GSTIN, document type, number, financial year, IRN and the particulars covered by the signed format. `ClaimIdentity` holds fingerprint, external reference namespace and reference. |
| `model/result.go` | `WriteResult` carries operation ID, asset ID where applicable, application ledger version, state and record ID. `RegistrationLookup` carries `Found bool` and optional `Result *WriteResult`. |
| `contract/asset.go`, `contract/identity.go`, `contract/governance.go`, `contract/query.go` | Public Gateway methods listed below. Governance and identity setup reuse the planner's participant admission, identity enrollment, and definition activation functions. |
| `contract/idempotency.go`, `keys/keys.go`, `events/events.go` | Scoped replay handling, composite-key construction and event emission. |
| `authz/identity.go`, `authz/policy.go` | Resolve the authenticated Drunix caller and enforce registration authority. |
| `engine/registration.go`, `engine/evidence.go` | Deterministic checks for signed submissions, source evidence, and claim identity. |
| `tests/registration_test.go`, `tests/registration_network_test.go` | Table-driven signature, duplicate, authorization and retry cases. Network cases cover simultaneous claims, endorsement privacy and confirmed commit outcomes. |

### Public contract signatures

In these signatures `Context` is a Go type alias for `contractapi.TransactionContextInterface` from the v2 Fabric Contract API. Declare the alias in `contract/context.go`. Request structs are single JSON arguments. JSON field names follow the payloads above. Accept monetary minor units as decimal strings on the wire and validate them before conversion to `int64`.

```go
// contract/asset.go
func (c *AssetContract) RegisterAsset(ctx Context, req model.RegisterAssetRequest) (*model.WriteResult, error)

// contract/query.go
func (c *QueryContract) ReadAsset(ctx Context, assetID string) (*model.Asset, error)
func (c *QueryContract) ReadRegistrationResult(ctx Context, req model.RegistrationLookupRequest) (*model.RegistrationLookup, error)

// contract/identity.go
func (c *IdentityContract) RegisterParticipantSigningKey(ctx Context, req model.ParticipantKeyRequest) (*model.WriteResult, error)
func (c *IdentityContract) RevokeParticipantSigningKey(ctx Context, req model.RevokeKeyRequest) (*model.WriteResult, error)

// contract/governance.go
func (c *GovernanceContract) RegisterIssuerKey(ctx Context, req model.IssuerKeyRequest) (*model.WriteResult, error)
func (c *GovernanceContract) RevokeIssuerKey(ctx Context, req model.RevokeKeyRequest) (*model.WriteResult, error)
```

Define `RegistrationLookupRequest` in `model/registration.go` with submitter scope and operation ID. Authorize access to that scope before returning a receipt. A missing authorized lookup returns `Found: false`. A failed write returns a nil result and a stable contract error. A successful write returns a **proposed** result during endorsement. Express waits for valid commit status before publishing the registered state. Rotation enrolls a new key ID and retains the old key's history.

### Registration internals and return types

The following package-local responsibilities form the body of `RegisterAsset`. In the cross-package signatures below, `TxContext` denotes the full `contractapi.TransactionContextInterface` type. Use the SDK type directly outside the contract package.

```go
// authz/identity.go and authz/policy.go
func ResolveCaller(ctx TxContext) (model.Caller, error)
func RequireRegistration(caller model.Caller, originatorID string) error

// contract/idempotency.go
func readReceipt(ctx Context, scope, operationID string) (*model.RegistrationReceipt, error)

// contract/asset.go
func readRegistrationProof(ctx Context) (model.RegistrationProof, error)
func ensureRegistrationKeysFree(ctx Context, assetID string, claim model.ClaimIdentity, typeCode string) error
func writeRegistration(ctx Context, asset model.Asset, claim model.ClaimIdentity, scope string, receipt model.RegistrationReceipt) error

// engine/evidence.go
func VerifySupplierApproval(req model.RegisterAssetRequest, proof model.RegistrationProof, key model.SigningKey, channelID string, at time.Time) error
func VerifyGSTInvoiceEvidence(raw []byte, key model.SigningKey, at time.Time) (model.VerifiedInvoiceEvidence, error)

// engine/registration.go
func MatchInvoice(req model.RegisterAssetRequest, proof model.RegistrationProof, evidence model.VerifiedInvoiceEvidence, definition model.AssetTypeDefinition) (model.ClaimIdentity, error)

// keys/keys.go and events/events.go
func Composite(ctx TxContext, objectType string, parts ...string) (string, error)
func EmitAssetRegistered(ctx TxContext, result model.WriteResult) error
```

1. Resolve and authorize the caller. Bind the scoped operation ID to a digest of the request and its proof references. For an identical replay, return the stored result. Reject reuse with different content.
2. Load the active definition, admitted participants and approved signer and issuer keys from ledger state. Read the private proof from the authorized proposal input. Verify the supplier's signed action and the issuer's original signature using the transaction timestamp and applicable key policy.
3. Match the authenticated particulars against the reviewed submission. Recompute its hashes and derive the claim fingerprint and verified external reference. Reject a mismatch before producing any state changes.
4. Read all three uniqueness keys. Stage the asset, claim lookup, external-reference lookup and operation receipt together and emit one event. Propagate any read, write or event error. Concurrent registrations that observed the same absent key are resolved at commit validation.

## Financing route selection after valuation

**Planning draft.** A valid acceptance transaction records SteelCo's decision against the current valuation ID and sets the invoice to `VALUATION_ACCEPTED`. SteelCo still owns the entire receivable. It can choose one active offering:

| Mode | What SteelCo selects | Quantity rule |
| --- | --- | --- |
| PUBLIC | Fractional offering to holders eligible under the asset definition | Choose a permitted split and offer between one and all units. Retained units equal total units minus offered units, subject to the definition's retention limit. |
| SINGLE | One preferred eligible financial institution | Offer the entire unencumbered invoice to that institution. |
| AUCTION (deferred) | Competing quotes from eligible financial institutions | Each quote covers the whole invoice. At most one quote can be accepted. |

### PostgreSQL records for opening an offering

The current schema provides `Organization`, `User`, roles, `Asset`, `InvoiceDetail`, `BusinessTransaction`, `LedgerTransaction` and `AuditEvent`. Extend the tracking and audit records for offering operations. The existing `BondHolding` references a bond, and the marketplace listings and orders implement the earlier marketplace workflow. The following records are proposed for the shared financing workflow:

| Record | Proposed fields and constraints |
| --- | --- |
| ValuationRecord and ValuationDecision | Previously planned. Reference the accepted decision and its valuation for this asset. |
| Asset extension | Add confirmed unit supply, unit face value in minor units, current workflow state and ledger version. Freeze the supply once. |
| Later participation | Bid stores the institution's quote. Reservation and Allocation track unit commitments and awards. These records start when a participant acts. Payment and payout details are covered separately in blueprint §§5.4–5.5. |

Apply the common audit columns to these tables. Record offering intent, outbox job and audit event together. Populate confirmed quantities from valid ledger results.

| Table | PostgreSQL columns | Constraints |
| --- | --- | --- |
| Offering | `id uuid PK`, `assetId text FK`, `ownerOrgId text FK`, `valuationId uuid FK`, `valuationDecisionId uuid FK`, `mode text`, `status text`, `totalUnitsAtOpen bigint`, `offeredUnits bigint`, `retainedUnitsAtOpen bigint`, `availableUnits bigint`, `unitOfferPriceMinor bigint?`, `currency text`, `opensAt timestamptz`, `closesAt timestamptz`, `ledgerOperationId text FK`, `ledgerTxId text?`, `ledgerVersion bigint?` | Require the accepted decision for this asset and valuation. PUBLIC has a fixed unit price. SINGLE and AUCTION take the price from the selected quote. Constrain available units to 0 through offered units. A partial unique index on asset ID covers pending, active, closing and awaiting-settlement offerings. |
| Holding | `assetId text FK`, `holderOrgId text FK`, `ownedUnits bigint`, `reservedUnits bigint`, `pledgedUnits bigint`, `ledgerTxId text`, `ledgerVersion bigint` | Composite PK on asset and holder. All balances are nonnegative. Free units are derived as owned minus reserved minus pledged and must remain nonnegative. |
| OfferingInvite | `offeringId uuid FK`, `participantOrgId text FK`, `status text`, `invitedAt timestamptz`, `respondedAt timestamptz?` | Composite PK on offering and participant. SINGLE opens with exactly one eligible invite. PUBLIC and open AUCTION use definition-based eligibility. Invitation status tracks invited, declined or responded. |

### Shared split arithmetic and ledger writes

The owner supplies the asset ID, accepted valuation ID, total unit count N and offered quantity Q. Express previews permitted choices. Generic chaincode recomputes them using integer minor units. For an equal-price PUBLIC offering require N > 0, face value modulo N = 0 and accepted valuation modulo N = 0. Derive unit face value as face value / N and unit offer price as accepted valuation / N. Enforce the versioned definition's split, minimum face value, lot size, retention and investor limits. A whole-invoice route offers the full unencumbered position.

Freeze the initial supply once on ASSET and credit all N units to the owner's HOLD in the same transaction. Subsequent offerings use existing holdings. On opening, require 0 < Q <= free units, reserve Q on HOLD, set available units to Q on OFFER, and set the active offering pointer on ASSET atomically. For SINGLE, record the invited participant ID on OFFER and enforce it when accepting a quote.

For a ₹72.5 lakh invoice valued at ₹70 lakh, N = 10,000 gives ₹725 face value and ₹700 offer price per unit. Offering 6,000 units retains 4,000 and could raise ₹42 lakh before fees. A subscription for 100 reduces offering availability to 5,900. The seller's reserved balance stays at 6,000 until settlement or release. On settlement of 100 units, debit 100 from the seller's owned and reserved balances and credit 100 to the buyer. Release unsold reservations at closure. The sum of owned units always equals the frozen supply.

### Drunix world state and block history

Use the existing blueprint keys `ASSET(assetId)`, `HOLD(assetId, holderId)` and `OFFER(assetId, offeringId)`. Proposed addition: an active offering pointer on the asset. Chaincode reads this asset and the owner's holding, verifies the caller, current accepted valuation, unit limits, eligibility and available balance, and atomically writes the offering, pointer and reserved balance. Checking and updating the same pointer prevents two routes opening concurrently. Release remaining reservations on confirmed cancellation or closure. End the active window once outstanding allocations are resolved.

For a 10,000-unit invoice, selling up to 6,000 initially leaves SteelCo with 10,000 owned, 6,000 reserved and 4,000 free. After settlement of all 6,000, SteelCo owns 4,000. Retained units at opening describe its choice and the holding gives its current balance.

YugabyteDB holds the committed current values for these keys. Drunix supplies the block format and ordering. The offering transaction carries the public operation and endorsed read/write set, and the committing peer records its validation outcome. Keep private quotes, banking details and documents out of public transaction arguments and events. Bid privacy and price ranking remain open.

## Generic unit ownership and settlement Go plan

Every holding uses an integer unit count scoped to one asset. A whole sale transfers the entire supply, whether that supply is one unit or 1,000. The first committed offering fixes the supply for all later sales. The route selects the buyer and pricing rules. The same transfer operation handles every route and asset type.

| Planned Go file under `chaincode/trusted-asset` | Types or functions | Contract responsibility |
| --- | --- | --- |
| `model/offering.go` | Offering, Holding, OpenOfferingRequest | Track supply, owner balance, listed quantity and available quantity. |
| `engine/units.go` | ValidateSplit, ValidateOfferQuantity | Enforce definition limits and exact integer division of face value and accepted valuation for fixed-price public units. |
| `contract/offering.go` | OpenOffering, CloseOffering | Require an accepted valuation and authorized owner. Lock the listed quantity against the holding. At close release only unsold units without a buyer reservation. |
| `model/settlement.go` | Settlement, ReserveUnitsRequest, FundsHoldReceipt, PaymentReleaseReceipt | Bind asset, offering, buyer, seller, units, amount, currency and payment evidence to one settlement ID. |
| `contract/settlement.go` | ReserveUnits, CancelReservation, TransferReservedUnits, ConfirmPaymentReleased | Reserve against the shared offering balance, reconcile cancellations, consume the reservation and move ownership atomically, then record payment confirmation. |
| `engine/payment.go` | VerifyFundsHold, VerifyPaymentRelease | Verify the authorized attestor signature, receipt purpose and exact settlement terms. Prevent reuse of a payment reference across settlements. |
| Existing `keys/keys.go` and `contract/query.go` | Holding, offering, settlement and payment-reference keys. ReadHolding, ReadOffering, ReadSettlement. | Provide stable ledger lookups for retries and reconciliation. |

If SteelCo lists 300 of 1,000 units and a buyer reserves 200, SteelCo owns 1,000 until transfer. Its 700 unlisted units, 100 still available to buyers and 200 reserved for settlement account for the full balance. OpenOffering reads and updates the shared owner holding. ReserveUnits reads and updates the shared offering balance. Drunix's Validation Service checks endorsements and ledger read-version validation detects competing updates. Harvey waits for a valid reservation commit before requesting a funds hold. Verify on the deployed network that two competing requests for the last units produce only one valid reservation and that missing required endorsements prevent a valid commit.

Harvey obtains a durable funds hold from the simulator. TransferReservedUnits verifies the signed receipt and atomically debits the seller, credits the buyer and consumes the reservation. After a valid commit, Harvey releases the funds to the seller. The UI shows **Payment release pending** until signed release confirmation commits. Each step retries under the same settlement ID and rejects changed terms. On an unknown outcome, query the provider and ledger before acting. Once a hold may exist, free units only after confirming that ownership did not move and that the hold is absent or released. A future payment adapter must support these guarantees.

### Fixed-price public purchase consent

SteelCo authorizes the price and listed quantity at opening. Each eligible buyer signs one exact purchase. The first valid reservation commit selects the buyer for those units. If 200 units were approved and only 100 remain, reject the attempt. A smaller purchase requires a new purchase ID and signature. The preferred-institution route has separate consent terms. Primary auctions are deferred.

**Postgres.** Add a planned `PurchaseConsent` row per checkout attempt, created before the wallet prompts the buyer.

| Columns | Purpose |
| --- | --- |
| `purchaseId uuid PK`, `offeringId uuid FK`, `assetId text FK`, `buyerId text FK`, `sellerId text FK` | Stable purchase ID and links to the offering, asset and participant records. Reuse purchaseId as settlementId for this route. |
| `units bigint`, `unitPriceMinor bigint`, `totalMinor bigint`, `currency text`, `expiresAt timestamptz`, `channelId text`, `keyId text` | Immutable checkout terms. Require positive quantities and prices and an exact, overflow-checked total. |
| `payloadVersion text`, `canonicalPayload bytea`, `payloadDigest text`, `signature bytea NULL`, `signatureReceivedAt timestamptz NULL` | Preserve the exact bytes displayed for approval and the resulting signature. Only public verification material is needed by Harvey. |
| `status text`, `failureCode text NULL`, `createdAt timestamptz`, `updatedAt timestamptz`, `createdBy text`, `updatedBy text` | Track awaiting signature, signed, reservation pending, reserved, rejected or expired. Audit each transition with actor, time, reason and purchase ID using the workflow audit log. Link each ledger submission attempt by purchase ID and transaction ID. |

**Signed instruction.** Use the domain `harvey.public-purchase.v1` and canonical UTF-8 JSON with fixed field order: channelId, purchaseId, offeringId, assetId, buyerId, sellerId, units, unitPriceMinor, totalMinor, currency, expiresAt, keyId. Encode quantities and minor amounts as canonical unsigned decimal strings for browser precision. Use UTC expiry at whole-second precision. The wallet renders the actual signed terms and signs the domain, a zero byte and the canonical payload using its Ed25519 private key. Harvey relays the proof. Reuse governance-controlled participant key enrollment with proof of possession, unique key IDs and audited revocation/recovery.

**Drunix state.** Use the existing participant signing-key record. Store one reservation/settlement record keyed by purchaseId with the signed terms, consent digest, key ID, reservation transaction ID and state. Keep the signature evidence in restricted Postgres storage and pass it to endorsers through the transient input. In the same transaction, consume available units on the shared offering and create the reservation. A repeated identical purchase returns the recorded result without another debit. Reject a reused ID with a different digest. Current world state in YugabyteDB follows the ledger writes. Harvey reconciles unknown commits by receipt lookup and starts payment only after a valid reservation.

**Planned generic Go API** under `chaincode/trusted-asset`:

| File | Function or type | Role |
| --- | --- | --- |
| `model/consent.go` | PurchaseInstruction, SignedPurchaseConsent, ReservationResult | Define versioned signed fields, proof envelope and result with purchase ID, consent digest and original reservation transaction ID. |
| `engine/consent.go` | `VerifyPurchaseConsent(payload []byte, signature string, key model.SigningKey) (*model.PurchaseInstruction, error)` | Reuse DecodeCanonical and VerifySignature. Check buyer/key ownership, field formats and exact integer math. |
| `contract/settlement.go` | `ReserveUnits(ctx Context, purchaseID string) (*model.ReservationResult, error)` | Read transient proof. Bind ID and channel, compare terms with the live offering, check expiry against transaction time, admission, eligibility, limits and availability. Verify buyer authorization independently of the submitting service. Commit the exact quantity or reject. |
| `keys/keys.go`, `contract/query.go` | Settlement key by purchase ID and `ReadSettlement(ctx Context, purchaseID string) (*model.Settlement, error)` | Recover the committed result across retries. Drunix endorsement validation and read-version checks protect concurrent writes. |

Verify wallet/Go signature compatibility, tampered amount, wrong buyer/channel, revoked key, expiry, duplicate delivery, conflicting payloads and two competing requests for the last units. A rejected or unknown reservation must never trigger a payment hold.

## Decisions for later revisions

- **Schema migration** including audit backfills, legacy asset compatibility, and the exact claim fingerprint inputs.
- **Backend function breakdown and API endpoints** including upload, review, submission, status updates, and acknowledgement.
- **Outbox job and SSE event shapes** including identifiers, status events, and retry behavior.
- **Drunix integration** including the approved endorsers, private proof delivery on the pinned version, and the exact canonical bytes SteelCo signs.
- **Blueprint reconciliation** for the existing valuation maker/checker rule and the new supplier decision. Citi's recorded valuation is final for SteelCo to accept or reject.

## Open decisions for team discussion

Buyer selection and consent for the fixed-price public route were covered in item 1. The following questions remain open for teammates to develop into proposals.

2. **Payment simulator contract.** What does each operation guarantee: `placeHold`, `getStatus`, `releaseToSeller`, and `cancelHold`? Which fields must a signed receipt contain, who signs it, and how does Harvey recover if the provider acts but its response is lost? Identify the guarantees a future payment provider must support.
3. **Drunix authorization.** Who may open an offering, reserve units, cancel a reservation, and transfer ownership? For each action, identify whose business consent is required, who may submit the transaction, and which organizations must endorse it for the Drunix Validation Service to accept it.
4. **Postgres workflow and frontend responses.** What does Harvey save before and after each external call? Which worker resumes an interrupted operation after a crash? Define what the buyer and seller see during reservation, payment, cancellation, and completion, including when the outcome is still unknown.
5. **Maturity and payout.** When the underlying payable falls due, how does Harvey confirm receipt of the payer’s money, determine which holders are entitled to it, and handle partial or late payment? Trace this separately from the earlier purchase payment the buyer makes to SteelCo to acquire units.
