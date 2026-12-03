# Trusted Asset & Settlement Rail: Backend and Drunix Implementation Blueprint

Version 0.1 draft, 18 Nov 2026. Scope: backend, chaincode, Drunix integration, data model, state machines and end-to-end flows. The frontend is deferred. Diagrams (sequence, class, flowchart) are generated from Parts 5 to 7 of this document so they cannot drift from it.

## How to read this document

- Part 1 records every decision we made in chat and why.
- Parts 2 to 4 are the technical core: Drunix as a submodule, the Go chaincode, and the Node/TypeScript backend with its Drunix integration layer.
- Parts 5 to 7 define the data model, state machines and every end-to-end flow.
- Parts 8 to 10 map all of this onto the current repo, set cross-cutting rules, and give the build order.
- Anything marked **VERIFY** is something I know only from your plan documents, not from the Drunix repository itself. It must be checked against the pinned Drunix commit before coding.

---

## Part 1: Principles and Decision Log

### 1.1 What business this is

The platform is infrastructure that earns a small fee per event (origination, settlement, custody, servicing). It never takes credit risk, holds inventory, guarantees payment or pre-funds payouts. Its real asset is neutrality: participants must believe no single bank controls the network.

### 1.2 Decision log

| ID | Decision | Rationale |
| --- | --- | --- |
| D-01 | Citi plays buyer, settlement agent and custodian in the demo, as three separate desk identities (Verification, Valuation, Purchase) plus Operations. Chaincode authorization refuses one identity holding conflicting desks. | Conflict-of-role is the first question a reviewer will ask. |
| D-02 | Production design exposes a replaceable settlement agent via a port. Citi's purchase desk is one participant among many. | Neutrality, RBI concentration-risk concern. |
| D-03 | The ledger is authoritative for ownership, holdings, pledge state, lifecycle state and the Asset Type Definition. PostgreSQL owns workflow, offers, orders, projections and tracking. **Document Storage Strategy (revised 2026-12-03):** For the hackathon MVP, PostgreSQL `BYTEA` stores document binaries, eliminating additional object-storage infrastructure. Document storage is accessed strictly through a dedicated `DocumentStore` interface, keeping application services independent of the storage engine, with MinIO/S3 retained as a future implementation if document volume, performance or scalability justify migration. | Matches the Drunix plan; avoids two sources of truth; eliminates local-disk durability/backup gaps without extra MVP infra. |
| D-04 | Every asset is units. A whole invoice is totalUnits = 1. Fractionalization sets the unit count; it is not a different asset kind. | One engine for all asset types. |
| D-05 | Three separate numbers: face value (from the verified document or approved terms, immutable), valuation (set by the custodian valuation desk and pricing engine), split (chosen by the owner from program-allowed splits). | An owner who sets price could overprice fractions to investors. |
| D-06 | Distribution modes: public fractional (A), single financier (B), multi-financier (C: auction or syndicate). All are configurations of one Offering engine. | Smaller ledger logic. |
| D-07 | Originator may retain units up to a program-defined maximum. Retained units are ordinary holdings. | Skin in the game. |
| D-08 | The ledger cannot trigger itself or move money. A backend scheduler submits time-based transactions. Chaincode uses the transaction timestamp only. Cash moves only through the PaymentPort. | Determinism; banking licence boundary. |
| D-09 | DvP is an orchestrated sequence with a guaranteed hold, not a single atomic transaction across ledger and bank. | Ledger commit and bank payment cannot share one ACID transaction. |
| D-10 | No payout without confirmed payer funds (PAYER\_FUNDED attestation). No Citi pre-funding. Units are without recourse. | Platform must not become a lender. |
| D-11 | Retail switch is per Asset Type Definition: ON in demo (labelled simulated), OFF in production until legal clearance. | Fractional units are likely securities. |
| D-12 | Secondary market: continuous matching in the demo; periodic call auction is a configuration option and the production recommendation. Price band around a reference value in both. | Easier to demo live; auction concentrates thin liquidity. |
| D-13 | NPCI approves participant admission and Asset Type Definitions (policy level). Chaincode enforces them per asset. NPCI handles exceptions only. | Does not scale per asset; keeps NPCI as operator, not application owner. |
| D-14 | Citi and NPCI are not regulators. UI and docs say Custodian verification and Platform compliance. Regulators (RBI, SEBI, IFSCA) are read-only observers. | Accuracy. |
| D-15 | Asset type is configuration for roughly 80 percent of cases. A new pricing formula, payout schedule shape or external verifier is a plugin registered by key. New legal instruments pass legal review before activation. | Honest scope; do not over-promise. |
| D-16 | Language split: Go chaincode, Node/TypeScript backend. The chaincode function catalog is the single contract between them. | See Part 3 and Part 4. |
| D-17 | Kill switch: halt one asset, one asset type, or the whole market, with a recorded reason. | Regulator expectation. |
| D-18 | Personal data stays off-ledger permanently. The ledger holds hashes, references, holdings and states. | DPDP erasure rights vs immutable ledger. |
| D-19 | All external systems sit behind ports with simulated adapters and failure injection: PaymentPort, KycPort, RatingPort, EInvoicePort, DocumentStore, Clock, LedgerPort. | Replace with real services later without touching core. |
| D-20 | Invoices are positioned honestly against existing platforms (TReDS): multi-financier and syndicated financing plus a shared rail for other asset classes. | Credibility. |
| D-21 | Invoice purchase is without recourse in the demo. Withholding tax is a configurable percentage. Currency is INR only. | Keeps the demo scope bounded. |
| D-22 | Third asset type is not built until two types run cleanly on the generic engine. | Prevents premature breadth. |
| D-23 | Document binaries live in a dedicated `DocumentBlob` table (`BYTEA` with `STORAGE EXTERNAL` and `octet_length(content) = sizeBytes` check), separated from `SubmissionDocument` metadata and written in the same ACID transaction as `AssetSubmission` and `OutboxMessage`. | Prevents Prisma default scalar selection from loading or leaking megabyte binaries on metadata queries; removes non-atomic disk cleanup races; avoids wasted TOAST compression CPU on pre-compressed PDFs. |
| D-24 | Both `INVOICE` and `MUNICIPAL_BOND` originations use the same PDF-first async intake pipeline: multipart PDF upload (`%PDF-` magic check, ≤10 MiB, per-originator `sha256` dedupe) → outbox field extraction (`EXTRACT_INVOICE` / `EXTRACT_BOND`) → optimistic-concurrency draft review (`expectedRevision`) → verification (`VERIFY_INVOICE` / `VERIFY_BOND`) → challenge/attest ledger registration (`REGISTER_INVOICE` / `REGISTER_BOND`). The `documentHash` anchored on Drunix is always computed server-side from the stored PDF bytes. | Eliminates unverified client-supplied hashes; satisfies the 1.3 shared-engine principle across invoices and bonds. |
| D-25 | Off-ledger PDF read access (`GET /api/documents/:id/content`) is authorized strictly for the originating participant (`AssetSubmission.originatorParticipantId`) or the custodian verification desk (`operations:verification` permission), served with `Content-Type: application/pdf`, `Cache-Control: private`, and `X-Content-Type-Options: nosniff`. | Preserves D-18 confidentiality while enabling originators and Citi verification officers to inspect submitted source documents. |
| D-26 | In origination draft UIs, the Originator / Municipal Issuer organization is bound read-only to the authenticated user's organization, counterparty selection uses organization lookup (`/api/payer-lookup`), and submission signing resolves `participantKeyId(channelId, originatorParticipantId)` dynamically. | Prevents spoofed originator names in drafts and enables multi-originator (`steelco`, `bharat`) and municipal issuer (`chennai`) signing on one shared flow. |

### 1.3 Acceptance test for the whole design

Invoice and Chennai bond are seeded as data only (Asset Type Definitions) and run through the same engine. No branch of the form `if (assetType === 'INVOICE')` exists anywhere in the engine, services or chaincode. Type-specific behaviour comes only from the definition, strategy keys and plugins.

### 1.4 Known limits (state these in every review)

- The test network is a local development topology, not production.
- Two MSPs mean SteelCo, Tata Motors, Chennai and investors are separated by application RBAC and certificate attributes, not by independent cryptographic organizations.
- The ledger preserves signed attestations. It cannot prove physical delivery or project completion.
- A ledger ownership update and a bank payment are separate actions, joined by orchestration, reconciliation and exception handling.
- A prototype does not establish legal permission to issue, fractionalize or trade securities.

---

## Part 2: Drunix as a Submodule

### 2.1 Principle

`drunix/` is a pinned, read-only dependency. We never edit files inside it. Our chaincode, backend, configuration and scripts live outside it and refer to it by path. If we ever need a patch, we fork the repository and point the submodule at the fork, so the change is tracked and reviewable.

### 2.2 Target repo layout

```
Project-Harvey/
  drunix/                         # git submodule, pinned commit, never edited
  chaincode/
    trusted-asset/                # our Go chaincode (Part 3)
      go.mod
      main.go
      contract/ model/ keys/ authz/ engine/ events/ tests/
  ledger-contract/                # the single contract between Go and TypeScript
    functions.json                # function catalog: name, args, returns, errors, events
    events.json
    errors.json
  infra/
    drunix/
      env.sh                      # channel, chaincode name, paths, MSP mapping
      bootstrap.sh                # build, up, createChannel, deployCC
      teardown.sh
      identities.sh               # enrol users with role/desk attributes
      msp-mapping.json            # Org1MSP -> CitiMSP, Org2MSP -> MarketParticipantMSP
      PINNED_COMMIT.md            # commit SHA, versions, verification notes
  backend/                        # Node + TypeScript (Part 4)
  frontend/
  scripts/
```

This replaces the idea of putting `trusted-asset-chaincode` next to the test network. Keeping it at the repo root keeps the submodule clean and makes the contract folder a first-class artefact.

### 2.3 Submodule setup and pinning

Your `.gitmodules` already references Drunix, but `drunix/` is empty. Steps:

1. Confirm the submodule URL in `.gitmodules` points at the official Drunix repository. **VERIFY.**
2. Initialise: `git submodule update --init --recursive`.
3. Pin: `git -C drunix checkout <commit-sha>`, then `git add drunix` and commit. The parent repo now records the exact SHA.
4. Write the SHA, the date, the Go version, the Node version and the SDK versions into `infra/drunix/PINNED_COMMIT.md`.
5. CI and every developer run `git submodule update --init --recursive` after clone or pull, so everyone builds the same Drunix.

**Upgrade procedure:** create a branch, move the submodule to the new commit, run the stock sample chaincode smoke test, then run our contract tests, then update `PINNED_COMMIT.md`. Never upgrade on the same day as a demo.

### 2.4 Windows note (your repo is at c:\\error\_404)

The Drunix test network is driven by shell scripts and Docker. On Windows, run it inside WSL2 with Docker Desktop's WSL integration, and keep the repository in the WSL filesystem rather than under /mnt/c, because path length, line endings and file permissions on mounted drives commonly break these scripts. `start.bat` should call into WSL for the ledger steps rather than trying to run the scripts natively. **VERIFY** the platform guidance in the Drunix README.

### 2.5 What we configure and what we never edit

| We configure (outside the submodule) | We never edit (inside the submodule) |
| --- | --- |
| Channel name, state database choice, chaincode name, version, sequence | network.sh, network.config, sample chaincode |
| Chaincode source path passed to deployCC | Drunix binaries and framework source |
| Endorsement policy per deployment | Orderer and peer configuration templates |
| MSP-to-business-label mapping (application config) | MSP identifiers (we keep Org1MSP and Org2MSP) |
| Identity enrolment with attributes (our script) | Test-network crypto material generation logic |

### 2.6 Organization mapping

Keep the repository's real MSP IDs. Map them only in application configuration:

```json
{
  "Org1MSP": { "label": "CitiMSP", "side": "CITI" },
  "Org2MSP": { "label": "MarketParticipantMSP", "side": "MARKET" }
}
```

Do not invent an NPCI peer MSP. NPCI is the infrastructure and governance operator. The orderer organization stays as the test network defines it. If NPCI must endorse transactions later, that is a deliberate topology expansion, not a config tweak.

### 2.7 Desk and role identities need certificate attributes

Three Citi desks and several market roles must be told apart by chaincode, from the signing certificate, never from request arguments. Plain test-network crypto generation may not issue custom attributes. If the pinned commit supports a certificate-authority mode, use it and enrol identities with attributes such as `desk=VERIFICATION`, `desk=VALUATION`, `desk=PURCHASE`, `desk=OPERATIONS`, `role=ORIGINATOR`, `role=OBLIGOR`, `role=ISSUER`, `role=FINANCIER`, `role=INVESTOR`, `role=GOVERNANCE`. **VERIFY** how the pinned commit enables CA mode and attribute enrolment. If it cannot, the fallback is a chaincode-side registry of identity fingerprints to roles, written by a governance transaction. State the fallback in the decision log if used.

### 2.8 Bootstrap script flow

`infra/drunix/bootstrap.sh` replaces the Docker part of `start.bat`. It must be idempotent and each step must fail loudly.

1. Source `env.sh`.
2. From the Drunix root, build the required binaries (your plan lists peer, orderer, configtxgen, configtxlator, osnadmin, cryptogen, discover, ledgerutil). **VERIFY** the exact make target.
3. From the test-network folder, run the prerequisite step.
4. Bring the network up and create the channel, with the Yugabyte state database as in your plan.
5. Deploy our chaincode from `chaincode/trusted-asset`, with the chaincode name, language go, version and sequence from `env.sh`, and the endorsement policy.
6. Enrol identities with attributes (`identities.sh`) and write their certificates and keys to a gitignored `backend/.drunix-identities/` folder.
7. Run a smoke test: submit a governance transaction that loads the seed Asset Type Definitions, then read one back.
8. Write a `network-status.json` the backend reads at startup.

Sample deploy invocation (path relative to the test-network folder, adjust to the real layout):

```bash
./network.sh deployCC \
  -ccn trusted-asset \
  -ccp ../../../chaincode/trusted-asset \
  -ccl go \
  -c mychannel
```

### 2.9 Verify-against-pinned-commit checklist

| # | Item | Why it matters |
| --- | --- | --- |
| 1 | Submodule URL and the commit we pin | Reproducibility |
| 2 | Make target and binaries list | Bootstrap script |
| 3 | Exact network.sh flags (state database, CA vs cryptogen, channel) | Bootstrap script |
| 4 | Go chaincode deployment supported by deployCC; Go and chaincode library versions | Part 3 |
| 5 | Certificate attribute support (CA mode) | Desk separation |
| 6 | Gateway SDK package names, versions and sample pattern for submit, async submit and commit status | Part 4 gateway layer |
| 7 | Event and commit notification API, replay from block number | Event listener with checkpoints |
| 8 | Endorsement policy syntax and how to set it at deploy time | Part 3 |
| 9 | Private data collections availability, if needed | Privacy |
| 10 | Chaincode upgrade procedure (version and sequence) | Iterating during development |
| 11 | Rich query support on the state database (we avoid depending on it) | Key design |
| 12 | Windows and WSL2 guidance | Developer setup |

---

## Part 3: Chaincode Design (Go)

### 3.1 What the chaincode is and is not

The chaincode is the shared rulebook. It enforces who may do what to which asset, keeps ownership, holdings, pledges and lifecycle state, and records signed attestations. It does not call external systems, move money, read clocks, store personal data or contain any asset-type-specific branch. All type-specific behaviour comes from the Asset Type Definition stored on the ledger and the strategy keys it names.

### 3.2 Folder and file map

```
chaincode/trusted-asset/
  main.go                       # registers the contract, nothing else
  go.mod
  model/
    asset.go                    # Asset, AssetState enum
    holding.go                  # Holding
    definition.go               # AssetTypeDefinition and nested rule structs
    offering.go                 # Offering, Reservation, Allocation
    valuation.go                # ValuationAnchor
    servicing.go                # Snapshot, Entitlement, PayerFunding
    pledge.go                   # Pledge
    attestation.go              # Attestation (verification gate result, hold, settlement)
    control.go                  # MarketHalt, ParticipantRecord
  keys/
    keys.go                     # every composite key builder, one place only
  authz/
    identity.go                 # read MSP id and certificate attributes from the stub
    policy.go                   # function -> allowed role/desk matrix, desk conflict rules
  engine/
    units.go                    # integer unit and paise math, pro-rata allocation
    lifecycle.go                # asset state machine transitions (table driven)
    definition_rules.go         # validates a split, lot, mode, holder class against a definition
    pipeline.go                 # evaluates required verification gates from the definition
    schedule.go                 # schedule strategy registry (bullet, periodic coupon, milestone)
  contract/
    governance.go               # definitions, participants, halts
    asset.go                    # create, attest, verify, revoke, dispute
    valuation.go                # anchor valuation
    offering.go                 # open, reserve, close, cancel
    settlement.go               # holds, transfers, settlement records
    pledge.go                   # pledge and release
    servicing.go                # mature, snapshot, funding, entitlements, redeem
    query.go                    # read-only functions
    idempotency.go              # idempotency key guard
  events/
    events.go                   # event names and payload structs, emitted via the stub
  tests/
    *_test.go                   # unit tests with a mocked stub, plus concurrency scenarios
```

Rule: `contract/` files are thin. They authorize, load state, call `engine/`, write state and emit an event. Business rules live in `engine/` so they can be unit tested without a ledger.

### 3.3 Arithmetic and data rules

- Money is integer paise. Units are unsigned integers. Rates are integer basis points. No floating point anywhere in the chaincode.
- Pro-rata allocation uses the largest-remainder method with deterministic tie-breaking by reservation ID, so every endorsing peer computes the identical result.
- Rounding for payouts: round down per holder to the paisa. The residual stays as an explicit `residualPaise` on the entitlement record and rolls to the next cycle.
- Serialization: JSON with a fixed field order from Go structs, no maps in state values where order could differ.
- Do not put raw KYC data, bank account details or confidential documents on the ledger. Store only hashes, references and eligibility class codes.

### 3.4 World-state key design

All keys are built only in `keys/keys.go`. Reads are by key or by bounded composite-key range scans. The application never relies on rich queries for the marketplace; search is served from PostgreSQL projections.

| Object | Composite key | Range scan we allow |
| --- | --- | --- |
| Asset | `ASSET~assetId` | none |
| Verified external reference | `EXTREF~sourceNamespace~verifiedReference` | Direct lookup, using one GST IRN namespace across approved portals |
| Holding | `HOLD~assetId~holderId` | all holders of an asset (for snapshots, closing) |
| Holder index | `HOLDBY~holderId~assetId` | all assets held by a participant (portfolio) |
| Offering | `OFFER~assetId~offeringId` | offerings of an asset |
| Reservation | `RES~offeringId~reservationId` | reservations of an offering (allocation, expiry) |
| Valuation anchor | `VAL~assetId~valuationId` | valuations of an asset |
| Attestation | `ATT~assetId~gateCode~attestationId` | attestations of an asset |
| Pledge | `PLEDGE~assetId~pledgeId` | pledges of an asset |
| Snapshot header | `SNAP~assetId~snapshotId` | snapshots of an asset |
| Snapshot entry | `SNAPENT~snapshotId~holderId` | entries of a snapshot |
| Entitlement | `ENT~snapshotId~holderId` | entitlements of a snapshot |
| Payer funding | `FUND~assetId~fundingId` | fundings of an asset |
| Definition | `DEF~typeCode~version` | versions of a type |
| Active definition pointer | `DEFACTIVE~typeCode` | none |
| Participant | `PART~participantId` | none |
| Market halt | `HALT~scope~target` | active halts |
| Idempotency | `IDEM~submitterScope~operationId` for invoice registration | Direct lookup of the request digest and committed result |

Contention note: any key written by many concurrent transactions will cause validation conflicts. The Asset record holds only slowly changing state. Per-holder balances live in separate Holding keys so two investors buying different assets, or different holders of the same asset, rarely conflict. Reservation and allocation of the same units are intentionally serialized through the Offering's available-units counter, and the backend must retry on conflict.

### 3.5 Ledger data structures

**Asset**

| Field | Notes |
| --- | --- |
| assetId | Unique, generated by the backend, validated for format |
| typeCode, definitionVersion | Asset is pinned to the definition version it was issued under |
| state | See state machine in Part 6 |
| originatorId, obligorId | Participant references |
| faceValuePaise, currency | From the verified document or approved terms. Immutable once VERIFIED |
| totalUnits, unitFacePaise | Zero until a split is frozen. Invariant: totalUnits times unitFacePaise equals faceValuePaise |
| issueDate, maturityDate | Dates as ISO strings |
| docHash, canonicalFingerprint | Hash of the document and hash of the normalized fields, used for duplicate detection |
| attributesHash | Hash of the off-ledger type attributes |
| retainedUnits | Units kept by the originator at distribution |
| frozenSplit | True once the initial split commits |
| createdBy, createdAtTx | Identity and transaction time |

**Holding**: assetId, holderId, units, pledgedUnits, reservedUnits, updatedAtTx. Invariant per asset: sum of units across holders plus unallocated units equals totalUnits.

**Offering**: offeringId, assetId, mode (PUBLIC, SINGLE, AUCTION, SYNDICATE), status, unitPricePaise, valuationRef, totalOfferedUnits, availableUnits, minFundingUnits, allocationRule, opensAt, closesAt, eligibleClasses, invitedParticipants, perHolderCapUnits.

**Reservation**: reservationId, offeringId, holderId, units, holdRef (the payment hold reference), status, expiresAt.

**ValuationAnchor**: valuationId, assetId, inputsHash, discountRateBps, assetValuePaise, unitPricePaise, validFrom, validUntil, makerId, checkerId.

**Snapshot and Entitlement**: snapshotId, assetId, recordDate, per-holder entries (holderId, units). Entitlement adds grossPaise, taxPaise, feePaise, netPaise, residualPaise, status.

**Pledge**: pledgeId, assetId, holderId, units, pledgee, status.

**Attestation**: attestationId, assetId, gateCode, outcome, evidenceHash, attestorId, attestorDesk, atTx. Used for verification gates, funds holds, settlement confirmations and payer funding.

### 3.6 Authorization model

1. The chaincode reads the caller's MSP ID and certificate attributes from the transaction context. It never trusts a role, desk or participant ID passed as an argument.
2. `authz/policy.go` holds a matrix of function to permitted attribute combinations. Example: `AnchorValuation` requires `desk=VALUATION`; `RecordVerification` for the custodian gate requires `desk=VERIFICATION`; `OpenOffering` requires `role=ORIGINATOR` and the asset's current holder.
3. Desk conflict rules: one identity cannot hold two of VERIFICATION, VALUATION and PURCHASE. A transaction is rejected if the caller's attributes violate this, and a purchase-desk participant cannot act as buyer on an asset whose verification it attested (a self-dealing check by comparing attestor and buyer organizations).
4. Maker-checker: functions that require two people (valuation anchor, payout release, definition activation) take two signed approvals recorded as separate attestations. The function refuses if maker and checker are the same identity.
5. Participant status (ADMITTED, SUSPENDED) is read from the `PART~` record, so suspension takes effect on the ledger immediately.
6. If the pinned Drunix cannot issue custom attributes, replace step 1 with a registry lookup keyed by the caller's certificate fingerprint. **VERIFY** (see Part 2.7).

### 3.7 Determinism rules

- Time comes only from the transaction timestamp. No system clock, no random numbers, no external calls.
- No iteration over Go maps for anything that affects state or events.
- Time-based transitions (maturity, reservation expiry, grace period) are triggered by a scheduler transaction. The chaincode checks that the transaction timestamp has passed the relevant date and rejects early calls.
- The demo clock is advanced in the backend. The backend passes an explicit effective time as an argument only to functions marked clock-driven, and chaincode accepts it only if it is not later than the transaction time plus a configured demo allowance, set only in the demo deployment. Production disables the allowance.

### 3.8 Asset Type Definition on the ledger

The definition is the data that makes asset types configuration. It is stored as a versioned record and activated by governance. Fields:

| Group | Content |
| --- | --- |
| Identity | typeCode, version, legalInstrument, legalWrapperRef |
| Attribute schema | JSON schema reference and hash (the schema itself is validated in the backend; the ledger stores the hash and checks the asset's attributesHash exists) |
| Pipeline | Ordered list of gates: gateCode, requiredDesk or role, evidence required, blocking or advisory |
| Obligor rule | Obligor required, acknowledgement required, who is the payer |
| Unit rules | minUnitFacePaise, maxTotalUnits, allowedSplitDivisors, minLotUnits, perHolderCapBps, maxRetentionBps |
| Modes | Which of PUBLIC, SINGLE, AUCTION, SYNDICATE are permitted |
| Holder classes | Eligible classes per mode, retailEnabled flag |
| Pricing | pricingStrategyKey, parameters hash, referenceValueBandBps |
| Servicing | scheduleStrategyKey and parameters (bullet, periodic coupon with frequency and rate, milestone) |
| Controls | freezeWindowDays before record date, graceDays, approval matrix, fee schedule bps |

Rules: activation requires the governance role and two approvals. A live asset keeps its pinned version forever. A new version never rewrites old assets. The strategy keys are validated against a compiled-in registry. A key that the chaincode does not know cannot be activated, which is exactly where the new-plugin boundary sits.

### 3.9 Function catalog

This table is the source for `ledger-contract/functions.json`. Exact argument schemas and error codes are fixed in that file, and both the Go tests and the TypeScript wrappers are checked against it.

**Governance**

| Function | Caller | Effect | Event |
| --- | --- | --- | --- |
| ProposeDefinition | governance | Store a draft definition version | DefinitionProposed |
| ActivateDefinition | governance, two approvers | Make a version the active one | DefinitionActivated |
| DeprecateDefinition | governance | Stop new assets on a version | DefinitionDeprecated |
| UpsertParticipant | governance | Create or update participant record, class and status | ParticipantUpdated |
| SetMarketHalt / ClearMarketHalt | governance | Halt one asset, one type or the whole market with a reason code | MarketHaltChanged |

**Asset and verification**

| Function | Caller | Preconditions | Effect | Event |
| --- | --- | --- | --- | --- |
| AssetContract.RegisterAsset | authorized registration service | Active definition, admitted parties, valid supplier approval, trusted issuer evidence matching the claim, unique asset ID and canonical external reference | Atomically register the invoice, anchor the document hash, reserve the canonical reference and save the retry result | AssetRegistered (proposed) |
| CreateAsset | originator | Draft-first asset workflow, active definition, attributes hash, fingerprint not already present | Asset in DRAFT; duplicate fingerprint rejected | AssetCreated |
| AttestDocumentHash | originator | Asset DRAFT or SUBMITTED | Record docHash attestation | DocumentAnchored |
| SubmitAsset | originator | Required docs anchored | Move to SUBMITTED | AssetSubmitted |
| RecordVerification | per gate role or desk | Gate is next in pipeline, document hash re-checked | Attestation; when all blocking gates pass the asset becomes VERIFIED | GateRecorded, AssetVerified |
| RevokeVerification | verification desk or governance | Asset not already fully redeemed | Halt trading, cancel open reservations, move to REVOKED or DISPUTED | VerificationRevoked |
| RaiseDispute / ResolveDispute | obligor or governance | Asset live | Freeze payout, then release, credit note or write-down | DisputeRaised, DisputeResolved |

**Valuation and offering**

| Function | Caller | Effect | Event |
| --- | --- | --- | --- |
| AnchorValuation | authorized valuation desk, with maker/checker where the asset definition requires it | For the invoice flow, record Citi's final amount and currency on Drunix, subject to channel visibility approval, and await the supplier's decision. For unit-priced offerings, also validate unit arithmetic and the applicable validity window | ValuationAnchored |
| RecordValuationDecision | authorized originator | Record signed acceptance or rejection against the current pending valuation and asset version. Acceptance permits the next workflow. Rejection returns the invoice workflow to the supplier and preserves ownership and history | ValuationDecisionRecorded |
| FreezeSplit | originator | Validate the chosen split against the definition and divisibility rules; set totalUnits and unitFacePaise | SplitFrozen |
| OpenOffering | current whole holder | Requires a valid unexpired valuation for PUBLIC; price must equal the anchored unit price; validates mode, retention, classes | OfferingOpened |
| ReserveUnits | eligible participant | Checks eligibility class, lot size, per-holder cap, available units, offering window, halt state; decrements availableUnits and binds the signed purchase ID before any payment hold | UnitsReserved |
| ReleaseReservation | owner of reservation or scheduler | Restores availableUnits | ReservationReleased |
| ExpireReservations | scheduler | Releases a bounded list of expired reservations by key | ReservationsExpired |
| CloseOffering | originator or scheduler | If reserved units are below minFundingUnits, move to CANCELLED. Otherwise allocate by rule (pro-rata, first-come, best bid) in bounded pages | OfferingClosed, UnitsAllocated |
| CancelOffering | originator or governance | Release all reservations | OfferingCancelled |

A Mode B or Mode C auction win is expressed as an offering whose allocation rule gives all units to one participant. The whole-invoice purchase by Citi is therefore the same function path as a public subscription. No pledge function is involved, and the transfer is an outright assignment of ownership.

**Settlement**

| Function | Caller | Effect | Event |
| --- | --- | --- | --- |
| RecordFundsHold | operations desk | Attestation that the settlement agent holds buyer funds for a reservation or trade (hold reference only) | FundsHeldRecorded |
| CommitTransfer | operations desk | For primary allocation or secondary trade: requires a matching funds-hold attestation, no halt, no pledge conflict, seller has free units; debits seller and credits buyer in one transaction and updates both holder indexes | UnitsTransferred |
| RecordSettlement | operations desk | Attestation that capture of funds to the seller completed | SettlementRecorded |
| RecordSettlementFailure | operations desk | Records failure reason and moves the trade to a failed or reversal state; if the transfer already committed, requires a compensating transfer through CommitTransfer | SettlementFailed |

**Pledge**

| Function | Caller | Effect | Event |
| --- | --- | --- | --- |
| PledgeUnits | holder and pledgee via operations desk | Increase pledgedUnits; units pledged cannot be reserved or transferred. Holder keeps ownership | UnitsPledged |
| ReleasePledge | pledgee via operations desk | Decrease pledgedUnits | PledgeReleased |

**Servicing**

| Function | Caller | Effect | Event |
| --- | --- | --- | --- |
| MarkMatured | scheduler | Requires tx time at or after maturity; trading freezes | AssetMatured |
| TakeRecordDateSnapshot | scheduler | Writes immutable snapshot of all holders and units as of the record date, in bounded pages | SnapshotTaken |
| RecordPayerFunding | operations desk | Attestation that the payer's funds reached the collection account: amount, reference, payer. Partial and over-payment are recorded as they are | PayerFunded |
| ComputeEntitlements | operations desk, maker and checker | From the snapshot and recorded funding, computes gross, tax, fee, net and residual per holder with integer rules. Pro-rata on partial funding | EntitlementsComputed |
| RecordPayoutStatus | operations desk | Marks each entitlement PAID, FAILED or UNCLAIMED, one holder at a time | PayoutRecorded |
| RedeemAsset | operations desk | Allowed only when every entitlement is PAID or explicitly resolved; asset becomes REDEEMED and can never be reused | AssetRedeemed |

**Read-only** (use evaluate, never submit): ReadAsset, ReadHolding, ListHoldingsByAsset, ListHoldingsByHolder, ReadOffering, ReadSnapshot, ReadEntitlements, ReadDefinition, ReadActiveDefinition, GetAssetHistory.

### 3.10 Endorsement policy

| Function group | Policy (our two-org demo) |
| --- | --- |
| Reads | none |
| Asset, offering, reservation, pledge | Either organization |
| Settlement, CommitTransfer, valuation anchor | Both organizations |
| Governance, definition activation, market halt | Both organizations |
| ComputeEntitlements, RedeemAsset | Both organizations |

A single chaincode-wide policy is the simplest to deploy. Per-function policies need state-based endorsement or key-level policies. **VERIFY** which of these the pinned Drunix supports. If only a chaincode-wide policy is available, use both organizations for everything and record that as a demo simplification.

### 3.11 Events the backend consumes

Every state change emits one event whose payload carries assetId, a new state or version, the transaction ID and the actor. The backend's event listener turns events into PostgreSQL projection updates (Part 4). Event names and payloads are fixed in `ledger-contract/events.json`.

### 3.12 Error codes

Chaincode errors are stable string codes so the backend can map them: `ERR_UNAUTHORIZED`, `ERR_DESK_CONFLICT`, `ERR_NOT_FOUND`, `ERR_ALREADY_EXISTS`, `ERR_DUPLICATE_FINGERPRINT`, `ERR_INVALID_STATE`, `ERR_INVALID_SPLIT`, `ERR_LOT_VIOLATION`, `ERR_CAP_EXCEEDED`, `ERR_INSUFFICIENT_UNITS`, `ERR_UNITS_PLEDGED`, `ERR_VALUATION_EXPIRED`, `ERR_PRICE_MISMATCH`, `ERR_OUTSIDE_BAND`, `ERR_INELIGIBLE_HOLDER`, `ERR_HALTED`, `ERR_HOLD_MISSING`, `ERR_FUNDING_MISSING`, `ERR_MAKER_CHECKER`, `ERR_EXPIRED`, `ERR_DOC_HASH_MISMATCH`, `ERR_UNKNOWN_STRATEGY`, `ERR_IDEMPOTENT_REPLAY`.

#### Generic offering and settlement implementation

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

### 3.13 Chaincode tests (required before wiring the backend)

- Unit tests for `engine/` with table-driven cases: split validity, pro-rata allocation with remainders, payout rounding, state transitions.
- Mocked-stub tests for each contract function covering authorization, each error code and each event.
- Invariant tests: total units conserved after any sequence of reserve, allocate, transfer and pledge.
- Concurrency scenarios on the test network: two buyers reserve the last units; two financiers accept the same invoice offer; transfer and pledge of the same units at once. Exactly one must succeed and the other must fail cleanly.
- Replay test: submitting the same idempotency key twice has one effect.
- Definition test: both seed definitions load, and a definition naming an unknown strategy is rejected.

---

## Part 4: Backend Architecture and the Drunix Integration Layer

### 4.1 Layering rules

```
route -> controller -> service -> repository (PostgreSQL)
                          |-> port (external systems, simulated or real)
                          |-> ledger port -> drunix integration -> chaincode
```

1. Routes declare path, authentication, required permission and validator. Nothing else.
2. Controllers translate HTTP to a service call and a service result to HTTP. No business rules.
3. Services hold business rules and orchestration. They are the only layer that calls ports and the ledger port.
4. Repositories are the only layer that touches Prisma. Services never import the Prisma client directly.
5. Ports are interfaces. Adapters implement them. Services depend on the interface and receive an adapter through dependency injection, chosen by configuration (`PAYMENT_ADAPTER=simulated`).
6. No service contains asset-type branches. Type-specific behaviour is read from the Asset Type Definition and strategy registries.
7. The browser never holds a Drunix key and never reaches a peer. Only the backend signs.

### 4.2 Target backend folder map (new and changed)

```
backend/src/
  core/                               # the generic engine (all NEW)
    definition/
      definition.loader.ts            # loads active definition, caches by type and version
      definition.schema.ts            # Zod schema for AssetTypeDefinition
      attribute.validator.ts          # validates typeAttributes against the definition's JSON schema
    strategies/
      registry.ts                     # key -> strategy lookup, throws on unknown key
      pricing/ benchmark-discount.ts  par-or-coupon.ts
      schedule/ bullet.ts             periodic-coupon.ts   milestone.ts
      gates/ obligor-ack.ts           custodian-verify.ts  platform-compliance.ts  milestone-cert.ts
    rules/
      split.rules.ts                  # computes allowed splits from definition and face value
      eligibility.rules.ts            # holder class, lot, cap checks (mirror of chaincode)
      price-band.rules.ts             # secondary price band around reference value
    money.ts                          # integer paise helpers, rate in bps, no floats
  ports/                              # interfaces (NEW)
    payment.port.ts  kyc.port.ts  rating.port.ts  einvoice.port.ts
    document-store.port.ts  clock.port.ts  ledger.port.ts
  adapters/                           # implementations (NEW)
    payment/simulated-bank.adapter.ts
    kyc/simulated-kyc.adapter.ts
    rating/simulated-rating.adapter.ts
    einvoice/simulated-einvoice.adapter.ts
    document/local-or-s3.adapter.ts
    clock/controllable-clock.adapter.ts
    ledger/drunix-ledger.adapter.ts
    ledger/in-memory-ledger.adapter.ts   # for fast tests only
  integrations/drunix/                # exists as scaffold; wired in this plan
  services/                           # generic services (REFACTOR and NEW), see 4.8
  repositories/                       # generic repositories, see Part 8
  jobs/                               # scheduler and workers (NEW), see 4.7
  outbox/                             # transactional outbox (NEW)
```

### 4.3 The generic core

**definition.loader.ts**: `getActiveDefinition(typeCode)`, `getDefinition(typeCode, version)`. Reads the PostgreSQL projection of the ledger definition. At startup and on every `DefinitionActivated` event it refreshes the cache and verifies the projection's hash against the ledger record.

**attribute.validator.ts**: `validateAttributes(definition, attributes)` returns a normalized attribute object and its canonical hash. Used at origination. The hash goes to the ledger as `attributesHash`.

**strategies/registry.ts**: three registries, `pricing`, `schedule`, `gate`. `resolve(kind, key)` throws `UnknownStrategyError`. The set of registered keys is exported so that governance can check a definition before proposing it. Every strategy is a pure function of its inputs and parameters, so it is easy to test.

Pricing strategy contract: `price(input) -> { discountRateBps, assetValuePaise, unitPricePaise, components[] }` where the input holds face value, days to maturity, obligor grade, verification confidence, benchmark bps and program premiums.

Schedule strategy contract: `schedule(asset, definition) -> ScheduleEvent[]` where each event has a type (COUPON, REDEMPTION, MILESTONE), a record date and a payment date. The strategy also provides `entitlementBasis(event, holding)` for the payout calculation.

Gate strategy contract: `evaluate(asset, evidence) -> { outcome, reason }`. A gate with an external dependency calls a port, not an HTTP client.

### 4.4 Ports and simulated adapters

| Port | Methods | Simulated adapter behaviour |
| --- | --- | --- |
| PaymentPort | `placeHold(accountRef, amountPaise, reference, idemKey)`, `releaseHold(holdId)`, `captureHold(holdId, beneficiaryRef)`, `transfer(from, to, amountPaise, reference, idemKey)`, `submitPayoutBatch(items[])`, `getStatus(reference)`, `getCollectionReceipts(since)` | Double-entry virtual account book in PostgreSQL (`VirtualAccount`, `LedgerEntry`). Failure injection by config: insufficient funds, timeout, partial batch, reversal after payout |
| KycPort | `verifyParticipant(profile) -> status, class`, `screenSanctions(profile)` | Rule-based on test inputs; configurable rejects |
| RatingPort | `getObligorGrade(obligorRef) -> grade, spreadBps` | Lookup table of grades |
| EInvoicePort | Obtain or extract issuer-signed invoice evidence for comparison with the submitted claim. The exact interface is open. | Returns signed demo evidence from a mock issuer, with deterministic match, mismatch, and temporary failure cases |
| DocumentStorePort | `put(tx, bytes) -> { blobId, sha256, sizeBytes }`, `get(blobId) -> Buffer` | PostgreSQL `BYTEA` (`DocumentBlob`) for MVP; MinIO/S3-compatible adapter replaceable behind the same interface (see D-03, D-23) |
| ClockPort | `now()`, `advance(duration)` (demo only) | Controllable clock stored in PostgreSQL so every process sees the same time |
| LedgerPort | One method per catalog function, see 4.5 | Drunix adapter, or in-memory adapter for fast tests |

Every port call is idempotent via the idempotency key and returns a typed result, never a thrown vendor error. The adapter maps vendor errors to the error taxonomy in Part 9.

### 4.5 Drunix integration layer, file by file

All files live in `backend/src/integrations/drunix/`. SDK package names and call patterns come from the pinned Drunix TypeScript Gateway sample. **VERIFY.**

| File | Holds | Key functions |
| --- | --- | --- |
| `config.ts` | Channel, chaincode name, peer endpoint, TLS root path, MSP map, timeouts, retry policy | `loadDrunixConfig()` |
| `identity.ts` | Loads certificate and private key per signing identity from the gitignored identities folder; builds a signer | `getSigner(identityKey)`, `identityKeyFor(user, desk)` |
| `gateway.ts` | Connection pool: one Gateway client per identity, lazily created, closed on shutdown | `getGateway(identityKey)`, `closeAll()` |
| `contract.ts` | Low-level `evaluate(fn, args, identity)` and `submit(fn, args, identity, opts)`; wraps endorsement, ordering, commit | `evaluate`, `submitAsync`, `waitForCommit` |
| `error-mapper.ts` | Maps chaincode error codes and gateway errors to our taxonomy | `mapLedgerError(err)` |
| `transaction-tracker.ts` | Persists every submission, polls or waits for commit status, resolves unknown outcomes | `recordIntent`, `markSubmitted`, `confirm`, `resolveUnknown` |
| `events.ts` | Block and chaincode event subscription with a checkpoint (last processed block and event index), reconnect with backoff, deduplication by transaction ID and event index | `startListener()`, `handleEvent(evt)` |
| `types.ts` | TypeScript types for ledger objects and function arguments, generated from or checked against `ledger-contract/functions.json` |  |
| `contracts/governance.contract.ts` | Typed wrappers for governance functions | `proposeDefinition`, `activateDefinition`, `upsertParticipant`, `setMarketHalt` |
| `contracts/asset.contract.ts` | Asset and verification wrappers | `createAsset`, `attestDocumentHash`, `submitAsset`, `recordVerification`, `revokeVerification`, `raiseDispute`, `resolveDispute`, `readAsset` |
| `contracts/offering.contract.ts` | Valuation and offering wrappers | `anchorValuation`, `freezeSplit`, `openOffering`, `reserveUnits`, `releaseReservation`, `closeOffering`, `cancelOffering` |
| `contracts/settlement.contract.ts` | Settlement wrappers | `recordFundsHold`, `commitTransfer`, `recordSettlement`, `recordSettlementFailure` |
| `contracts/pledge.contract.ts` | Pledge wrappers | `pledgeUnits`, `releasePledge` |
| `contracts/servicing.contract.ts` | Servicing wrappers | `markMatured`, `takeSnapshot`, `recordPayerFunding`, `computeEntitlements`, `recordPayoutStatus`, `redeemAsset` |
| `contracts/query.contract.ts` | Read wrappers | `readHolding`, `listHoldingsByAsset`, `listHoldingsByHolder`, `readSnapshot`, `getAssetHistory` |

Identity selection: a service never says which key to use. It passes the acting user and the required desk or role, and `identityKeyFor` returns the matching signing identity (for example the Citi valuation desk key). If the user is not entitled, the call fails before reaching the network. Chaincode still authorizes independently.

### 4.6 Transaction lifecycle in code

Every ledger write follows one path inside `LedgerPort`:

1. Service creates or loads its business record and a `BusinessTransaction` with an idempotency key (already present in your schema).
2. `recordIntent` inserts a `LedgerTransaction` row in state `INTENT` with function name, argument hash and business transaction reference. This happens in the same PostgreSQL transaction as the business status change, together with an outbox row.
3. The outbox worker picks the row and calls `submitAsync`. State becomes `SUBMITTED` with the ledger transaction ID.
4. `waitForCommit` resolves to `COMMITTED`, `INVALID` (validation failure such as an MVCC conflict) or `UNKNOWN` (timeout or network failure).
5. `COMMITTED`: the event listener updates projections and the service advances the workflow. `INVALID` with a conflict code: automatic bounded retry with a fresh read. `INVALID` with a business error: workflow moves to FAILED with the mapped reason. `UNKNOWN`: the row stays `UNKNOWN` and `resolveUnknown` queries the ledger by transaction ID until it is decided. Never assume.
6. A workflow is shown as completed in the UI only after step 5 says `COMMITTED`.

Retries use the same idempotency key, so the chaincode's `IDEM~` guard makes a duplicate submission harmless.

### 4.7 Jobs and scheduler

The job runner is a worker process using a queue. Decision: start with a PostgreSQL-backed queue (the outbox table plus a polling worker with `FOR UPDATE SKIP LOCKED`), because it needs no extra infrastructure and keeps the outbox transactional. Move to Redis with BullMQ only when throughput requires it. Your plan lists Redis and BullMQ; treat that as a later optimization, and record the change.

| Job | Trigger | Does |
| --- | --- | --- |
| `ledger-submit-worker` | Outbox rows in INTENT | Submits transactions, tracks status |
| `event-listener` | Always on | Ledger events to projections |
| `reservation-expiry` | Every minute | Finds expired reservations, calls ExpireReservations and releases payment holds |
| `offering-closer` | Offering window ends | Calls CloseOffering, then settlement |
| `maturity-scanner` | Daily on the controllable clock | MarkMatured, trading freeze, snapshot at record date |
| `collection-reconciler` | Every few minutes | Reads collection receipts from PaymentPort, matches to assets, raises PAYER\_FUNDED or suspense |
| `overdue-escalator` | Daily | Moves unpaid assets through OVERDUE, grace, DEFAULT\_PENDING |
| `payout-runner` | After payout approval | Executes the batch, one item at a time, idempotently |
| `reconciliation` | Nightly and on demand | Compares ledger state to projections, raises Discrepancy rows |
| `reference-value-calculator` | Daily | Computes the secondary reference value used for the price band |

### 4.8 Services and their functions

The generic services replace `invoice.service.ts` and `bond.service.ts`. Names below are targets.

| Service | Functions |
| --- | --- |
| `participant.service` | `register`, `submitKyb`, `admit`, `suspend`, `grantDesk`, `issueSigningIdentity` |
| `definition.service` | `propose`, `validateStrategies`, `approve`, `activate`, `deprecate`, `getActive` |
| `asset.service` | `create`, `uploadDocument`, `submit`, `getAsset`, `listAssets`, `getHistory` |
| `verification.service` | `runPipeline`, `recordGate`, `obligorAcknowledge`, `obligorDispute`, `revoke`, `resolveDispute` |
| `valuation.service` | `propose` (calls the pricing strategy), `review` (maker and checker), `approve`, `getValid`, `requestRevaluation` |
| `offering.service` | `listAllowedSplits`, `chooseSplit`, `open`, `cancel`, `close`, `submitBid`, `inviteFinanciers` |
| `subscription.service` | `subscribe` (eligibility, hold, reserve), `withdraw`, `allocate`, `listMine` |
| `settlement.service` | `start`, `holdFunds`, `commitOwnership`, `capture`, `complete`, `fail`, `reverse`, `retry` (the DvP orchestrator) |
| `market.service` | `listForSale`, `placeOrder`, `match` (continuous) or `runCallAuction`, `cancelOrder`, `checkPriceBand` |
| `pledge.service` | `requestPledge`, `approve`, `pledge`, `release` |
| `servicing.service` | `onMaturity`, `takeSnapshot`, `recordCollection`, `computeEntitlements`, `approvePayout`, `runPayout`, `redeem` |
| `custody.service` | `getHoldings`, `getStatement`, `reconcileHoldings` |
| `discrepancy.service` | `raise`, `triage`, `resolve`, `escalate` |
| `approval.service` | `request`, `approve`, `reject`; reads the approval matrix from the definition |
| `governance.service` | `halt`, `clearHalt`, `actionLog`, `networkStatus` |
| `reconciliation.service` | `compareAssets`, `compareHoldings`, `compareSettlements`, `report` |
| `fee.service` | `computeFees`, `computeWithholding` (configurable percentage) |
| `eligibility.service` | Replace the stub: `checkParticipant(participantId, definition, mode)` reading KycPort results and classes |

### 4.9 The DvP orchestrator in code

`settlement.service` is the most important file. It is a state machine driven by persisted state, so it can resume after a crash. Each step is its own function that checks the current state, performs one action, and moves to the next state.

1. `start(trade)`: creates a SettlementWorkflow in CREATED; checks eligibility and price band; checks no halt.
2. `holdFunds`: `PaymentPort.placeHold` then `ledger.recordFundsHold`; state FUNDS\_HELD.
3. `commitOwnership`: `ledger.commitTransfer`; state LEDGER\_PENDING then LEDGER\_COMMITTED after confirmed commit.
4. `capture`: `PaymentPort.captureHold` to the seller; state CAPTURED.
5. `complete`: `ledger.recordSettlement`; state COMPLETED.
6. Failure before step 3: release hold and reservation, state FAILED. Failure after step 3: retry capture with the same idempotency key. If capture is unrecoverable, state REVERSAL\_REQUIRED and an exception is queued, with a compensating `commitTransfer` approved by maker and checker.
7. Expiry: a workflow stuck in a non-terminal state beyond a limit becomes EXPIRED and is released or escalated.

This is what stands behind the pitch claim of Delivery versus Payment. It must be described honestly as guaranteed-hold sequencing, not as one atomic transaction.

---

## Part 5: Data Model (PostgreSQL and Prisma)

Owner tags: **L** = ledger is authoritative and PostgreSQL holds a projection; **P** = PostgreSQL is authoritative; **O** = object storage is authoritative with a hash on the ledger. Every L entity carries `ledgerTxId` and `ledgerVersion` so projections can be checked against the ledger.

### 5.1 Identity and access

| Entity | Key fields | Owner | Notes |
| --- | --- | --- | --- |
| Participant | id, legalName, kind (ORIGINATOR, OBLIGOR, ISSUER, FINANCIER, INVESTOR, CITI, GOVERNANCE, REGULATOR), investorClass, status (REGISTERED, KYB\_PENDING, ADMITTED, SUSPENDED), kycRef, admittedAt | P with status mirrored to ledger (L) | Replaces and extends Organization. Personal data stays in P, never on the ledger |
| User | id, participantId, email, passwordHash, status | P | Existing model |
| Role, Permission | existing RBAC models | P | Keep |
| Desk | id, code (VERIFICATION, VALUATION, PURCHASE, OPERATIONS), participantId | P | Citi desks |
| UserDesk | userId, deskId, grantedBy, grantedAt | P | Desk conflict rule enforced in service and chaincode |
| SigningIdentity | id, participantId, userId or deskId, identityKey, mspLabel, certFingerprint, attributes, status | P | No private keys in the database; keys stay in the identities folder or a vault |

### 5.2 Asset layer

| Entity | Key fields | Owner | Notes |
| --- | --- | --- | --- |
| AssetTypeDefinition | id, typeCode, version, status (DRAFT, APPROVED, ACTIVE, DEPRECATED), definitionJson, definitionHash, legalWrapperRef, approvals | L, projected to P | Seeded as data for INVOICE and MUNICIPAL\_BOND |
| AssetSubmission | id, originatorParticipantId, assetTypeCode (`INVOICE` \| `MUNICIPAL_BOND`), status, draftFields, reviewIssues, revision, audit columns | P | Tracks invoice and municipal bond intake before ledger registration across extraction, draft review, verification and signing |
| DocumentBlob | id, content (`BYTEA`, `STORAGE EXTERNAL`), sizeBytes, sha256, createdAt | P (via `DocumentStorePort`; future O) | Isolated binary table so metadata queries never pull raw PDF bytes; hash anchored on L |
| SubmissionDocument | id, submissionId, kind (`INVOICE_PDF` \| `BOND_OFFERING_DOCUMENT`), blobId, fileName, contentType, sizeBytes, supplierDocumentKey, sha256, uploadedBy, createdAt | P metadata, P blob (D-03, D-23) | Unique on `(channelId, originatorParticipantId, sha256)` via `supplierDocumentKey` |
| Asset | id, typeCode, definitionVersion, state, originatorId, obligorId, faceValuePaise, currency, totalUnits, unitFacePaise, issueDate, maturityDate, docHash, fingerprint, typeAttributes (JSONB), attributesHash, retainedUnits, splitFrozen | L core fields, P for typeAttributes | The single asset table. Replaces InvoiceDetail and BondDetail |
| Holding | assetId, holderId, units, pledgedUnits, reservedUnits | L | Replaces BondHolding. Whole invoice is one row with units = 1 |
| AssetDocument | id, assetId, kind, uri, sha256, uploadedBy, verifiedAt | O with hash on L | Existing model, hash check added |
| VerificationGate | id, assetId, gateCode, status, attestorId, evidenceRef, ledgerTxId | L attestation, P workflow | One row per post-registration gate. Track the invoice source check against its submission version before registration |
| Milestone | id, assetId, seq, description, amountPaise, status, certifierId, evidenceRef | P, status attested on L | Used by definitions that include milestone release (bonds) |

### 5.3 Valuation and offering

| Entity | Key fields | Owner | Notes |
| --- | --- | --- | --- |
| ValuationRecord | id, assetId, custodianAttestationId, amountMinor, currency, valuedAt, methodCode, signerKeyId, signature, calculationRef or calculationHash, ledgerOperationId | P workflow and private calculation; final invoice amount and currency anchored on L subject to channel visibility approval | The asset definition can also require maker/checker approvals, unit pricing, and a validity window where applicable |
| ValuationDecision | id, valuationId (unique), decision, reasonCode, signerKeyId, signedAt, signature, ledgerOperationId | L decision, projected to P | One supplier decision per valuation. See the [invoice flow plan](planning_and_integration/invoice_flow.md) for columns and payloads |
| ReferenceValue | assetId, asOfDate, valuePaise, bandBps | P | Daily, drives secondary price band |
| Offering | id, assetId, mode, status, unitPricePaise, totalOfferedUnits, availableUnits, minFundingUnits, allocationRule, opensAt, closesAt, eligibleClasses, perHolderCapUnits, valuationId | L core, P detail | One engine for all modes |
| OfferingInvite | offeringId, participantOrgId, status | P | Named institutional invitations. An open auction uses eligibility rules |
| Bid | id, offeringId, participantId, units, pricePaise, status, expiresAt | P | Auction and syndicate commitments |
| Reservation | id, offeringId, participantId, units, holdRef, status, expiresAt | L | Replaces ad hoc reserve logic in marketplace |
| Allocation | id, offeringId, participantId, units, amountPaise, status | L | Result of closing |

#### Invoice offering, holding and invitation projections

| Table | PostgreSQL columns | Constraints |
| --- | --- | --- |
| Offering | `id uuid PK`, `assetId text FK`, `ownerOrgId text FK`, `valuationId uuid FK`, `valuationDecisionId uuid FK`, `mode text`, `status text`, `totalUnitsAtOpen bigint`, `offeredUnits bigint`, `retainedUnitsAtOpen bigint`, `availableUnits bigint`, `unitOfferPriceMinor bigint?`, `currency text`, `opensAt timestamptz`, `closesAt timestamptz`, `ledgerOperationId text FK`, `ledgerTxId text?`, `ledgerVersion bigint?` | Require the accepted decision for this asset and valuation. PUBLIC has a fixed unit price. SINGLE and AUCTION take the price from the selected quote. Constrain available units to 0 through offered units. A partial unique index on asset ID covers pending, active, closing and awaiting-settlement offerings. |
| Holding | `assetId text FK`, `holderOrgId text FK`, `ownedUnits bigint`, `reservedUnits bigint`, `pledgedUnits bigint`, `ledgerTxId text`, `ledgerVersion bigint` | Composite PK on asset and holder. All balances are nonnegative. Free units are derived as owned minus reserved minus pledged and must remain nonnegative. |
| OfferingInvite | `offeringId uuid FK`, `participantOrgId text FK`, `status text`, `invitedAt timestamptz`, `respondedAt timestamptz?` | Composite PK on offering and participant. SINGLE opens with exactly one eligible invite. PUBLIC and open AUCTION use definition-based eligibility. Invitation status tracks invited, declined or responded. |

Each table carries createdAt, createdBy, updatedAt and updatedBy. Persist workflow intent and its audit event together. Apply confirmed ledger balances after commit.

### 5.4 Trading, settlement and pledge

| Entity | Key fields | Owner | Notes |
| --- | --- | --- | --- |
| MarketOrder | id, assetId, side, participantId, units, limitPricePaise, status, expiresAt | P | Replaces MarketplaceOrder and MarketplaceListing |
| Trade | id, assetId, sellerId, buyerId, units, pricePaise, status, settlementId | P, ownership effect on L |  |
| SettlementWorkflow | id, kind (PRIMARY, SECONDARY, PLEDGE), tradeOrAllocationRef, state, holdId, ledgerTxId, captureRef, failureReason, attempts, expiresAt | P | Existing model, extended with the state machine in Part 6 |
| Pledge | id, assetId, holderId, units, pledgeeId, status, loanRef, ledgerTxId | L | New. Distinct from sale |
| VirtualAccount | id, participantId, kind (CUSTOMER, ESCROW, COLLECTION, FEE, SUSPENSE, SERVICING), balancePaise, heldPaise | P | Simulated bank only |
| BankLedgerEntry | id, accountId, counterpartyAccountId, amountPaise, direction, reference, idemKey, createdAt | P | Double entry. Sum of entries must be zero |
| PaymentHold | id, accountId, amountPaise, reference, status (HELD, RELEASED, CAPTURED), idemKey | P | Simulated bank |

### 5.5 Servicing and payout

| Entity | Key fields | Owner | Notes |
| --- | --- | --- | --- |
| ScheduleEvent | id, assetId, type (COUPON, REDEMPTION, MILESTONE), recordDate, paymentDate, status | P, snapshot on L | Produced by the schedule strategy |
| RecordDateSnapshot | id, assetId, scheduleEventId, recordDate, totalUnits, ledgerTxId | L | Immutable |
| SnapshotEntry | snapshotId, holderId, units | L |  |
| CollectionReceipt | id, assetId, payerRef, amountPaise, bankRef, receivedAt, matchStatus (MATCHED, SUSPENSE, MANUAL) | P, summary attested on L |  |
| PayoutBatch | id, assetId, scheduleEventId, status, totalPaise, makerId, checkerId, approvedAt | P | Maker-checker |
| PayoutItem | id, batchId, holderId, grossPaise, taxPaise, feePaise, netPaise, residualPaise, status (PENDING, PAID, FAILED, UNCLAIMED), bankRef, attempts, idemKey | P, entitlement on L | Each item independent |

### 5.6 Controls, tracking and audit

| Entity | Key fields | Owner | Notes |
| --- | --- | --- | --- |
| ApprovalRequest | id, kind, subjectRef, requiredApprovals, status, createdBy, expiresAt | P | Matrix comes from the definition |
| Approval | id, requestId, approverId, decision, reason, signedAt | P | Approver cannot equal creator |
| Discrepancy | id, assetId, kind, severity, status, detectedBy, details, resolution, resolvedBy | P | See the catalog in Part 7.12 |
| MarketHalt | id, scope (ASSET, TYPE, MARKET), target, reasonCode, reason, haltedBy, clearedBy | L |  |
| GovernanceAction | id, kind, subjectRef, actorId, reason, createdAt | P, mirrored to L events | Action log |
| BusinessTransaction | id, idemKey, kind, status, cachedResponse | P | Existing, with cachedResponse |
| BusinessTransactionEvent | id, transactionId, event, at | P | Existing |
| LedgerTransaction | id, businessTxId, fn, argsHash, ledgerTxId, state (INTENT, SUBMITTED, COMMITTED, INVALID, UNKNOWN), errorCode, blockNumber, submittedAt, confirmedAt | P | Existing, extended |
| OutboxMessage | id, topic, payload, status, attempts, nextAttemptAt, lockedBy | P | Transactional outbox |
| EventCheckpoint | listenerId, blockNumber, eventIndex, updatedAt | P | Event listener resume point |
| ClockState | id, offsetSeconds, mode | P | Controllable demo clock |
| AuditEvent | existing, plus upload request ID, optional reason code and submission reference, and audit columns | P | Append-only. Upload failures can be recorded before a submission exists |

### 5.7 Constraints that must exist as database constraints, not only code

- `Asset`: unique (originatorId, fingerprint); check totalUnits times unitFacePaise equals faceValuePaise when splitFrozen.
- `Holding`: primary key (assetId, holderId); check units, pledgedUnits and reservedUnits non-negative and pledgedUnits plus reservedUnits not greater than units.
- `BankLedgerEntry`: sum by reference equals zero (checked by the reconciliation job and a deferred constraint where possible).
- `Offering`: availableUnits between zero and totalOfferedUnits.
- `BusinessTransaction`: unique idemKey per participant.
- `LedgerTransaction`: unique (ledgerTxId) when not null.
- `Approval`: approverId differs from the request creator.

### 5.8 Migration map from the current schema

| Current | Target | Action |
| --- | --- | --- |
| User, Organization, Role, Permission | Participant, User, Role, Permission, Desk | Extend. Rename Organization to Participant with a migration |
| Asset | Asset | Add typeCode, definitionVersion, units fields, fingerprint, typeAttributes, state |
| InvoiceDetail | Asset.typeAttributes (JSONB) | Copy fields into JSONB by the invoice definition schema, then drop the table |
| BondDetail | Asset.typeAttributes (JSONB) plus schedule data | Same, coupon data becomes schedule strategy parameters |
| BondHolding | Holding | Rename and add pledgedUnits, reservedUnits. Whole invoices get holding rows with units = 1 |
| AssetDocument | AssetDocument | Keep, add sha256 verification |
| BusinessTransaction, BusinessTransactionEvent | same | Keep |
| LedgerTransaction | LedgerTransaction | Extend with state, error code and block fields |
| SettlementWorkflow | SettlementWorkflow | Extend with the full state machine |
| MarketplaceListing, MarketplaceOrder | MarketOrder, Trade | Replace |
| AuditEvent | AuditEvent | Keep |
| New | AssetTypeDefinition, VerificationGate, Milestone, ValuationRecord, ReferenceValue, Offering, OfferingInvite, Bid, Reservation, Allocation, Trade, Pledge, VirtualAccount, BankLedgerEntry, PaymentHold, ScheduleEvent, RecordDateSnapshot, SnapshotEntry, CollectionReceipt, PayoutBatch, PayoutItem, ApprovalRequest, Approval, Discrepancy, MarketHalt, GovernanceAction, OutboxMessage, EventCheckpoint, ClockState, Desk, UserDesk, SigningIdentity | Create |

This covers and exceeds the four missing models your status file lists (BondRecordDateSnapshot, Reservation, CollateralRecord as Pledge, CouponDistribution as ScheduleEvent plus PayoutBatch).

---

## Part 6: State Machines

Each table is the legal set of transitions. Any other transition is rejected by the service and, for ledger-owned states, by chaincode.

### 6.1 Asset

| From | To | Trigger and guard | Function |
| --- | --- | --- | --- |
| DRAFT | SUBMITTED | Originator submits; all required documents hashed | SubmitAsset |
| SUBMITTED | VERIFYING | Pipeline starts | RecordVerification (first gate) |
| VERIFYING | VERIFIED | All blocking gates passed, document hash re-verified | RecordVerification (last gate) |
| VERIFYING | REJECTED | A blocking gate fails | RecordVerification (fail) |
| VERIFIED | IN\_DISTRIBUTION | Valuation approved, split frozen, offering opened | OpenOffering |
| IN\_DISTRIBUTION | ACTIVE | Offering closed and allocation settled | CloseOffering |
| IN\_DISTRIBUTION | VERIFIED | Offering cancelled or under-subscribed | CancelOffering |
| ACTIVE | DISPUTED | Obligor or governance raises dispute | RaiseDispute |
| DISPUTED | ACTIVE | Dispute resolved in favor of the claim | ResolveDispute |
| ACTIVE or VERIFIED | REVOKED | Verification revoked | RevokeVerification |
| ACTIVE | MATURED | Transaction time at or after maturity | MarkMatured |
| MATURED | OVERDUE | No full payer funding by due date | overdue-escalator then ledger status update |
| OVERDUE | DEFAULT\_PENDING | Grace period elapsed | overdue-escalator |
| MATURED or OVERDUE | PAYOUT\_IN\_PROGRESS | Payer funding recorded and entitlements computed | ComputeEntitlements |
| PAYOUT\_IN\_PROGRESS | REDEEMED | Every entitlement PAID or explicitly resolved | RedeemAsset |
| DEFAULT\_PENDING | WRITTEN\_DOWN | Governed resolution after recovery process | ResolveDispute (write-down) |

A halt is a separate overlay on any live state and does not change the asset state. While a halt applies, ReserveUnits, CommitTransfer and PledgeUnits are rejected.

### 6.2 Offering

| From | To | Trigger and guard |
| --- | --- | --- |
| DRAFT | OPEN | Valuation valid (PUBLIC), split frozen, window set |
| OPEN | PAUSED | Obligor downgrade, dispute or halt during window |
| PAUSED | OPEN | Condition cleared |
| OPEN | CLOSING | Window ended or fully subscribed |
| CLOSING | CLOSED | Minimum funding met, allocation done, settlements started |
| CLOSING | CANCELLED | Minimum funding not met |
| OPEN or PAUSED | CANCELLED | Originator or governance cancels |
| CLOSED | SETTLED | All allocations settled |

### 6.3 Reservation

| From | To | Trigger |
| --- | --- | --- |
| HELD | ALLOCATED | Offering closes and the reservation receives units |
| HELD | RELEASED | Withdrawn by participant, offering cancelled, or unallocated remainder |
| HELD | EXPIRED | expiresAt passed (reservation-expiry job) |
| ALLOCATED | SETTLED | Settlement complete |

### 6.4 Settlement workflow (DvP)

| From | To | Confirmed action |
| --- | --- | --- |
| CREATED | RESERVED | ReserveUnits commits validly for the selected buyer. |
| RESERVED | FUNDS_HELD | Payment provider confirms a durable hold for the settlement terms. |
| FUNDS_HELD | LEDGER_PENDING | Harvey submits TransferReservedUnits with signed hold evidence. |
| LEDGER_PENDING | PAYMENT_RELEASE_PENDING | Valid transfer commit consumes the reservation and moves ownership. |
| PAYMENT_RELEASE_PENDING | COMPLETED | Provider releases payment to seller and ConfirmPaymentReleased commits with signed evidence. |

An unused reservation can expire before payment starts. Once a hold may exist, cancellation requires a definitive non-transfer outcome and proof the hold is absent or released. An unknown response keeps the operation pending reconciliation. Retry limits trigger investigation while preserving the held funds and settlement state.

### 6.5 Ledger transaction (tracking)

| From | To | Trigger |
| --- | --- | --- |
| INTENT | SUBMITTED | Outbox worker submits and receives a transaction ID |
| SUBMITTED | COMMITTED | Commit status valid |
| SUBMITTED | INVALID | Commit status invalid (conflict or business error) |
| SUBMITTED | UNKNOWN | Timeout or connection loss |
| UNKNOWN | COMMITTED or INVALID | resolveUnknown queries the ledger |
| INVALID (conflict) | INTENT | Automatic retry with a fresh read, bounded attempts |

### 6.6 Payout item and batch

| Entity | From | To | Trigger |
| --- | --- | --- | --- |
| Batch | DRAFT | PENDING\_APPROVAL | Entitlements computed |
| Batch | PENDING\_APPROVAL | APPROVED or REJECTED | Checker decision (extra approver for discrepancy cases) |
| Batch | APPROVED | RUNNING | payout-runner starts |
| Batch | RUNNING | COMPLETED or PARTIAL | All items terminal; PARTIAL if any FAILED or UNCLAIMED |
| Item | PENDING | PAID | Bank confirms |
| Item | PENDING | FAILED | Bank rejects; retried with the same idempotency key |
| Item | FAILED | UNCLAIMED | Retries exhausted; funds queued in servicing account |

### 6.7 Discrepancy and approval

| Entity | Flow |
| --- | --- |
| Discrepancy | RAISED, TRIAGED, ESCALATED (optional), RESOLVED or WRITTEN\_OFF. Resolution needs maker and checker for any money effect |
| ApprovalRequest | PENDING, APPROVED (required approvals reached), REJECTED, EXPIRED |

---

## Part 7: End-to-End Flow Catalog

Each flow lists the trigger, the step-by-step call chain (route, controller, service, repository, port, ledger function), the ledger events that update projections, and the failure paths. The sequence diagrams and flowcharts are generated from these steps.

### 7.0 Conventions for every flow

- Every user-initiated POST carries an `Idempotency-Key` header. The first step is always: authenticate, check permission, check participant status, check halt state.
- Every flow writes an `AuditEvent` and, if it changes ledger state, a `LedgerTransaction` through the path in Part 4.6.
- Routes are generic and never name an asset type. The old `/invoices` and `/bonds` routes become thin facades that call the same generic services with a fixed typeCode, kept only for compatibility and removed once the frontend moves.
- Status shown to the user always comes from the PostgreSQL projection, which only advances after a confirmed ledger commit.

### 7.1 Registration, KYB/KYC, admission, desks and identity

**Trigger:** a new participant registers. **Actors:** participant, Citi operations (admission), governance.

| Step | Layer and function | Detail |
| --- | --- | --- |
| 1 | `POST /auth/register` then `auth.controller.register` then `participant.service.register` | Creates Participant (REGISTERED) and the first User |
| 2 | `POST /participants/:id/kyb` then `participant.service.submitKyb` | Stores profile, documents to DocumentStorePort |
| 3 | `KycPort.verifyParticipant` and `screenSanctions` | Returns status and investor class. Result stored, raw data stays in PostgreSQL |
| 4 | `POST /admin/participants/:id/admit` then `participant.service.admit` | Governance or Citi operations approves. Maker-checker for financier and Citi participants |
| 5 | `ledger.upsertParticipant` | Ledger records participant ID, class and ADMITTED (no personal data) |
| 6 | `participant.service.grantDesk` (Citi only) | Desk conflict check: no identity with two of VERIFICATION, VALUATION, PURCHASE |
| 7 | `participant.service.issueSigningIdentity` | Enrols a ledger identity with role and desk attributes (infra script or CA call), stores SigningIdentity row |

Events: `ParticipantUpdated`. Failures: KYC reject (participant stays KYB\_PENDING with reason), sanctions hit (SUSPENDED and a Discrepancy), desk conflict (rejected with ERR\_DESK\_CONFLICT), identity enrolment failure (retry job, participant cannot transact until done).

### 7.2 Asset Type Definition activation

**Trigger:** governance wants a new asset type or a new version.

| Step | Layer and function | Detail |
| --- | --- | --- |
| 1 | `POST /definitions` then `definition.service.propose` | Validates against `definition.schema.ts` |
| 2 | `definition.service.validateStrategies` | Every strategy key must exist in the registries, else reject (the plugin boundary) |
| 3 | `ledger.proposeDefinition` | Stores draft on ledger with hash |
| 4 | Legal review recorded as an Approval, then policy approval as a second Approval | Two distinct approvers |
| 5 | `POST /definitions/:id/activate` then `definition.service.activate` then `ledger.activateDefinition` | Both-organization endorsement |
| 6 | Event `DefinitionActivated` | Projection updated, loader cache refreshed |

Failures: unknown strategy key (rejected before ledger), same approver twice (ERR\_MAKER\_CHECKER), schema invalid. Live assets stay pinned to their version.

Seed data: INVOICE and MUNICIPAL\_BOND definitions are inserted by a seed script that runs this same flow, never by direct table inserts, so the seed proves the flow.

### 7.3 Origination, document hashing and the verification pipeline

**Invoice intake:** SteelCo uploads the PDF into private storage and Harvey creates a PostgreSQL submission and document record. Harvey checks the exact file hash, extracts the invoice fields, checks the underlying claim fingerprint, and captures SteelCo's signature on the reviewed submission. The PostgreSQL outbox worker then obtains or extracts signed source evidence for that submission version. A successful match queues Drunix registration. Chaincode verifies the approved issuer's signature and checks that the signed particulars match the claim. The active definition pins the issuer key for the shared signed registration format.

The worker calls `AssetContract.RegisterAsset` with a stable operation ID. Chaincode verifies the issuer and originator signatures over the same statement and resolves the verified reference through the claim alias records. It checks canonical reference and asset ID uniqueness before writing. An authorized retry with the same request digest recovers the original result. A different payload under the same operation ID is rejected.

After a confirmed commit, Harvey creates the registered asset projection and shows **Registered · Awaiting Tata acknowledgement**. For an uncertain outcome, check commit status and use `QueryContract.ReadRegistrationResult` for a scoped lookup. `QueryContract.ReadAsset` returns the confirmed asset. Participant signing keys and issuer trust are administered through `IdentityContract.RegisterParticipantSigningKey` and `GovernanceContract.RegisterIssuerKey`. The exact signing bytes and private proof delivery on the pinned Drunix version still require confirmation. The post-registration pipeline begins at step 6 below. See the [invoice flow plan](planning_and_integration/invoice_flow.md) and [Go chaincode planner, §3.6](Chaincode%20Build%20Plan%20and%20Architecture%20Corrections%20%28Drunix%20facts%20applied%29.md).

**Bond origination:** Chennai creates a bond using the sequence below.

| Step | Layer and function | Detail |
| --- | --- | --- |
| 1 | `POST /assets` then `asset.service.create` | Loads the active definition; `attribute.validator` validates typeAttributes; computes attributesHash and the canonical fingerprint |
| 2 | `asset.repository.findByFingerprint` | If an asset with the same fingerprint exists for the originator, reject (first line of duplicate defence) |
| 3 | `POST /assets/:id/documents` then `asset.service.uploadDocument` | DocumentStorePort stores the file and returns its hash |
| 4 | `ledger.createAsset`, `ledger.attestDocumentHash` | Ledger rejects a duplicate fingerprint globally (second and authoritative defence) |
| 5 | `POST /assets/:id/submit` then `asset.service.submit` then `ledger.submitAsset` | State SUBMITTED |
| 6 | `verification.service.runPipeline` | Reads pipeline from the definition and creates VerificationGate rows in order |
| 7 | Obligor gate (invoices): `POST /assets/:id/acknowledge` or `/dispute` then `verification.service.obligorAcknowledge` | Obligor identity signs; `ledger.recordVerification` |
| 8 | Custodian gate: Citi verification desk `POST /assets/:id/verifications/CUSTODIAN` | Re-verifies the document hash via `DocumentStorePort.verifyHash`, then `ledger.recordVerification` |
| 9 | Milestone gate (bonds): auditor certifies via `verification.service.recordGate` |  |
| 10 | Platform compliance gate | Policy-level check: participant admitted, definition active, program flags allow the requested modes. Automated where possible; manual only for exceptions |
| 11 | Last blocking gate passes: chaincode moves the asset to VERIFIED | Event `AssetVerified` updates projection |

Failures: document hash mismatch (ERR\_DOC\_HASH\_MISMATCH, asset blocked, Discrepancy raised, incident), obligor dispute (asset marked DISPUTED, financiers cannot see it as financeable), fingerprint duplicate (rejected, originator notified), gate timeout (reminder, then expiry), revocation after verification (Part 7.11).

### 7.4 Valuation (custodian-set price)

**Invoice trigger:** Tata's acknowledgement and Citi's custodian verification have both committed. Harvey opens a valuation task for Citi. The authorized valuation desk signs the final valuation. Once the Drunix commit is confirmed, Harvey updates PostgreSQL and shows **Awaiting SteelCo decision**. The valuation amount and currency are tracked separately from invoice face value. Supporting calculations stay private.

SteelCo signs acceptance or rejection of that exact valuation. Harvey submits the decision to Drunix and advances the UI after confirmed commit. Acceptance permits the next workflow. Rejection returns the workflow to SteelCo, preserving the registered invoice, its ownership, and the rejected valuation in its history. The invoice payloads and tracking records are specified in the [invoice flow plan](planning_and_integration/invoice_flow.md).

**Distribution valuation:** The sequence below applies when a verified asset's owner requests distribution under a definition that requires maker/checker approval and unit pricing.

| Step | Layer and function | Detail |
| --- | --- | --- |
| 1 | `POST /assets/:id/valuations` then `valuation.service.propose` | Gathers inputs: face value, days to maturity, `RatingPort.getObligorGrade`, verification confidence, benchmark rate from configuration |
| 2 | Pricing strategy from the definition computes discount rate, asset value, unit price | Pure function, result stored as a ValuationRecord (PROPOSED) |
| 3 | `POST /valuations/:id/review` (maker) then `approve` (checker), both Citi valuation desk, different people | `approval.service` enforces maker is not checker |
| 4 | `ledger.anchorValuation` | Ledger checks signers, arithmetic and validity window |
| 5 | Event `ValuationAnchored` | Projection sets status ACTIVE with validUntil |

For a distribution workflow, the owner can accept the valuation, decline it, or request one re-valuation if inputs changed (`valuation.service.requestRevaluation`). The valuation amount is set by the valuation desk.

Failures: valuation expires before the offering opens (re-valuation required), obligor downgrade between proposal and approval (proposal invalidated), same identity as maker and checker (ERR\_MAKER\_CHECKER).

### 7.5 Split selection and offering creation

**Invoice trigger:** SteelCo owns the invoice and its signed acceptance of the current Citi valuation has committed. Record the decision and proposed asset state `VALUATION_ACCEPTED` in the same transaction. The roadmap describes three routes (primary AUCTION deferred): PUBLIC fractional distribution with optional retention, SINGLE whole-invoice financing with one preferred institution, and AUCTION whole-invoice financing open to eligible institutions. Other asset definitions may enable other modes. See the [invoice offering model](planning_and_integration/invoice_flow.md#financing-route-selection-after-valuation) for PostgreSQL records, ledger keys and commit behavior.

Opening an invoice offering reserves the offered units against SteelCo's holding. SteelCo owns all units until settlement transfers them. Enforce one active offering per invoice across all three routes. For an institutional auction, eligible institutions may quote for the entire invoice. Bid ranking, tie-breaking and disclosure rules require agreement before implementation.

| Step | Layer and function | Detail |
| --- | --- | --- |
| 1 | `GET /assets/:id/splits` then `offering.service.listAllowedSplits` | `split.rules` computes only splits that satisfy the definition and unit cap, with exact minor-unit division of face value and, for equal-price PUBLIC offerings, accepted valuation |
| 2 | `POST /assets/:id/split` then `offering.service.chooseSplit` then `ledger.freezeSplit` | Shows unit price and total proceeds before fees. Retention is validated against the definition maximum |
| 3 | `POST /assets/:id/offerings` then `offering.service.open` | Body names mode and, for B and C, invited institutions. Mode must be permitted by the definition. Holder classes must respect the retail flag |
| 4 | Mode specific setup | PUBLIC: price is the anchored unit price. SINGLE: one invite, offer expiry. SYNDICATE: invites, commitment deadline, minimum funding. AUCTION: invites, bid deadline, reserve price equal to the valuation as a floor |
| 5 | `ledger.openOffering` | Chaincode checks the price against the anchored valuation for PUBLIC |
| 6 | Event `OfferingOpened` | Projection exposes the offering to the marketplace search. Invited institutions see it in their inbox |

Failures: invalid split (rejected in UI, API and chaincode), mode not permitted by definition, retail disabled for the requested class (ERR\_INELIGIBLE\_HOLDER), valuation not valid (ERR\_VALUATION\_EXPIRED).

### Shared split arithmetic and ledger writes

The owner supplies the asset ID, accepted valuation ID, total unit count N and offered quantity Q. Express previews permitted choices. Generic chaincode recomputes them using integer minor units. For an equal-price PUBLIC offering require N > 0, face value modulo N = 0 and accepted valuation modulo N = 0. Derive unit face value as face value / N and unit offer price as accepted valuation / N. Enforce the versioned definition's split, minimum face value, lot size, retention and investor limits. A whole-invoice route offers the full unencumbered position.

Freeze the initial supply once on ASSET and credit all N units to the owner's HOLD in the same transaction. Subsequent offerings use existing holdings. On opening, require 0 < Q <= free units, reserve Q on HOLD, set available units to Q on OFFER, and set the active offering pointer on ASSET atomically. For SINGLE, record the invited participant ID on OFFER and enforce it when accepting a quote.

For a ₹72.5 lakh invoice valued at ₹70 lakh, N = 10,000 gives ₹725 face value and ₹700 offer price per unit. Offering 6,000 units retains 4,000 and could raise ₹42 lakh before fees. A subscription for 100 reduces offering availability to 5,900. The seller's reserved balance stays at 6,000 until settlement or release. On settlement of 100 units, debit 100 from the seller's owned and reserved balances and credit 100 to the buyer. Release unsold reservations at closure. The sum of owned units always equals the frozen supply.

### 7.6 Subscription, reservation, allocation and closing

**Fixed-price public subscription**

Prepare the immutable purchase instruction, obtain the buyer signature and submit ReserveUnits. Follow the fixed-price purchase consent design in Part 3. Only a valid reservation commit authorizes the payment worker to start. Primary auction and syndicate selection are outside this stage.

**Auction and single offer**

| Step | Layer and function | Detail |
| --- | --- | --- |
| 1 | `POST /offerings/:id/bids` then `offering.service.submitBid` | Invited institution submits price and units; hold placed |
| 2 | At the deadline, `offering.service.close` selects the winner by rule | Best bid takes all (auction), or originator accepts one offer (single) |
| 3 | Losing bids release holds |  |

**Closing and allocation**

| Step | Layer and function | Detail |
| --- | --- | --- |
| 1 | `offering-closer` job, or originator early close, calls `offering.service.close` |  |
| 2 | `ledger.closeOffering` | If reserved units are below the minimum funding threshold: CANCELLED, every hold released. Otherwise allocation by the rule in the definition (pro-rata default, largest remainder) |
| 3 | For each Allocation, `settlement.service.start` with kind PRIMARY | Each runs the DvP orchestrator (Part 4.9). Unallocated reservations release their holds |
| 4 | On the last settlement, proceeds to the originator net of fees from `fee.service.computeFees` | Originator is paid only at successful closing, never progressively |
| 5 | Offering SETTLED, asset ACTIVE |  |

Failures: under-subscription (cancel and release), oversubscription (allocation rule, release remainder), buyer funds fail at settlement (that allocation FAILED, its units return to the originator or to the next step per rule), obligor downgrade or dispute during the window (offering PAUSED, subscribers may withdraw), reservation expiry (job releases holds).

Whole-invoice purchase by Citi is Mode B: one invited institution, one allocation of the single unit, the same settlement path. It records outright ownership assignment, not a pledge.

### 7.7 DvP settlement (shared by primary and secondary)

**Trigger:** an allocation (primary) or a matched trade (secondary). The orchestrator is the same; only the parties differ.

Use the transitions in §6.4. Harvey first waits for a valid buyer reservation. The payment adapter then obtains a durable hold. Chaincode verifies its receipt before transferring ownership. After a valid transfer commit, the adapter releases payment to the seller. The UI displays **Payment release pending** until the release confirmation commits.

Persist progress and retry each operation with the same settlement ID and terms. Query the ledger and provider on timeout. A definitive rejection before ownership moves allows cancellation once the payment hold is accounted for. A missing release response after transfer requires reconciliation and idempotent release. The simulator and any future payment adapter must preserve held funds through recovery.

The reconciliation job treats every workflow that has stayed in a non-terminal state longer than the expiry limit as a Discrepancy.

### 7.8 Secondary trade

**Trigger:** an ACTIVE asset's holder wants to sell units. Continuous matching in the demo; call auction as a configuration option.

| Step | Layer and function | Detail |
| --- | --- | --- |
| 1 | `POST /market/orders` then `market.service.placeOrder` | Seller places a sell order with a limit price, buyer a buy order. Both pass `eligibility.service` and `checkPriceBand` against the latest ReferenceValue |
| 2 | Seller units are reserved on the ledger for the order | Prevents double-selling the same units (`ledger.reserveUnits` for an order reservation) |
| 3 | `market.service.match` (continuous) or `runCallAuction` at the configured interval | Price-time priority for continuous. Single clearing price for the auction |
| 4 | A matched trade creates a Trade row and `settlement.service.start` with kind SECONDARY | Part 7.7 |
| 5 | Event `UnitsTransferred` | Both portfolios update. Record-date snapshots are unaffected because they are immutable |

Rules: trades are rejected during the trading freeze before a record date, on pledged units, when the asset is DISPUTED, REVOKED or halted, and outside the price band. A partial match leaves the remainder as an open order, with its reservation reduced accordingly. Cancelling an order releases its reservation.

### 7.9 Pledge and release

**Trigger:** a holder wants to use units as collateral for a separate loan. The holder keeps ownership.

| Step | Layer and function | Detail |
| --- | --- | --- |
| 1 | `POST /assets/:id/pledges` then `pledge.service.requestPledge` | Holder names the pledgee and loan reference |
| 2 | `approval.service` per the definition's approval matrix | Pledgee and Citi operations confirm |
| 3 | `pledge.service.pledge` then `ledger.pledgeUnits` | Chaincode checks free units (units minus reserved minus pledged), halt state, asset state |
| 4 | Event `UnitsPledged` | Holding projection shows pledgedUnits. The units cannot be reserved, sold or pledged again |
| 5 | On loan repayment, `POST /pledges/:id/release` then `pledge.service.release` then `ledger.releasePledge` | pledgedUnits decreases |

If the asset matures while units are pledged, servicing pays the holder of record as usual and the loan agreement, not the platform, deals with the pledgee. A pledge that blocks redemption is surfaced as a Discrepancy.

Invoice purchase is never implemented through this flow. Purchase transfers ownership through Mode B.

### 7.10 Maturity, collection, payout approval and payout batch

**Trigger:** the maturity scanner on the controllable clock.

| Step | Layer and function | Detail |
| --- | --- | --- |
| 1 | `maturity-scanner` finds assets whose schedule event is due | Schedule comes from the definition's schedule strategy (bullet maturity for invoices, periodic coupon plus redemption for bonds) |
| 2 | `servicing.service.onMaturity` then `ledger.markMatured` | Trading freezes a configured number of days before the record date |
| 3 | At the record date, `servicing.service.takeSnapshot` then `ledger.takeRecordDateSnapshot` | Immutable holders and units. Later trades do not change this entitlement |
| 4 | Payer pays Citi's collection account (simulated by an operator action in the demo) | `PaymentPort.getCollectionReceipts` feeds `collection-reconciler` |
| 5 | `servicing.service.recordCollection` matches by reference, payer and amount, then `ledger.recordPayerFunding` | Match status MATCHED, SUSPENSE or MANUAL |
| 6 | `servicing.service.computeEntitlements` then `ledger.computeEntitlements` | Maker and checker. Strategy basis, `fee.service.computeWithholding`, integer rounding down, residual recorded |
| 7 | `servicing.service.approvePayout` | Approval from the definition's matrix. Discrepancy cases need an extra approver |
| 8 | `payout-runner` creates PayoutItems and calls `PaymentPort.submitPayoutBatch` | One idempotent item per holder. One failing item never blocks the rest |
| 9 | Each result calls `ledger.recordPayoutStatus` | PAID, FAILED or UNCLAIMED |
| 10 | `servicing.service.redeem` then `ledger.redeemAsset` | Only when every item is PAID or explicitly resolved. The asset can never be reused |

For a bond, steps 3 to 9 repeat for every coupon, and step 10 happens once at maturity. For an invoice held whole by one participant, the same flow produces one entitlement.

No payout happens without a recorded PAYER\_FUNDED attestation. Citi never pre-funds.

### 7.11 Dispute, revocation, default and halt

| Flow | Trigger | Steps | Result |
| --- | --- | --- | --- |
| Dispute | Obligor or governance raises it after fractionalization | `verification.service.obligorDispute` then `ledger.raiseDispute`; payout frozen; holders and subscribers notified | Asset DISPUTED. Resolution: release, credit note (reduces face through governed adjustment) or write-down. Money effects need maker and checker |
| Revocation | Verifier withdraws verification | `verification.service.revoke` then `ledger.revokeVerification`; open reservations cancelled; holds released through the reservation-expiry path | Trading halted. Decision on existing holders goes to governance as a Discrepancy |
| Overdue and default | Scheduler finds no full payer funding by due date | `overdue-escalator`: OVERDUE, grace period, DEFAULT\_PENDING; holders notified; exception queue | Partial receipts are distributed pro-rata and the remaining claim stays open. No silent write-off |
| Market halt | Governance decision | `governance.service.halt` then `ledger.setMarketHalt` with scope and reason code | Reserve, transfer and pledge calls fail until cleared. Reads continue |

### 7.12 Discrepancy catalog and reconciliation

Every row creates a `Discrepancy` with severity, owner and a defined next action. Anything that moves money needs maker-checker.

| Case | Detection | Response |
| --- | --- | --- |
| Payer does not pay by due date | maturity and overdue jobs | OVERDUE, grace, DEFAULT\_PENDING, holders notified |
| Partial payment | Receipt below due | Pro-rata distribution of the receipt; remaining claim open |
| Overpayment | Receipt above due | Pay the due amount, hold the excess in suspense, refund after approval |
| Unmatched or wrong-reference receipt | collection-reconciler | Suspense account, manual match, no payout |
| Late payment after grace | Receipt date | Payout allowed; penalty interest only if the definition defines it |
| Dispute after fractionalization | Obligor action | DISPUTED, payout frozen, resolution flow |
| Verifier revokes | Revocation event | Trading halted, reservations cancelled |
| Document hash mismatch | Re-verification | Block, incident |
| Under-subscription | Window end | Cancel, release holds |
| Oversubscription | Reserved above available | Allocation rule, release remainder |
| Buyer funds fail at settlement | Hold failure | DvP aborts, units released |
| Ledger commit unknown or timed out | tracker | Stay pending, resolve by ledger query |
| Payout fails for one holder | Bank result | Item FAILED, retry, then UNCLAIMED |
| Trade during freeze or on pledged units | Chaincode check | Rejected |
| Bank reverses funds after payout | Bank signal | REVERSAL\_REQUIRED, recovery process |
| Payer or originator insolvency | External event | Pro-rata recoveries, no preference between holders |
| Valuation expired before offering | Offering open check | Re-valuation required |
| Obligor downgrade during subscription | Rating refresh | Offering PAUSED, subscribers may withdraw |
| Invalid split | Validation | Rejected at UI, API and chaincode |
| Secondary price outside band | Band check | Rejected |
| Desk conflict | Chaincode authz | Rejected |
| Ledger and projection drift | Nightly reconciliation | Discrepancy, projection rebuilt from ledger |
| Virtual bank entries do not sum to zero | Reconciliation | Critical discrepancy, payouts paused |

Reconciliation functions: `compareAssets` (state and version against the ledger), `compareHoldings` (sum of units equals totalUnits, projection equals ledger), `compareSettlements` (every COMPLETED workflow has a ledger transfer and a captured hold), `compareBank` (double-entry balance). Drift is resolved by rebuilding the projection from the ledger, never the reverse, because the ledger is authoritative for L entities.

---

## Part 8: File and Folder Map Against the Current Repo

Legend: **KEEP** unchanged, **REFACTOR** same file, changed content, **REPLACE** new file supersedes it, **NEW** does not exist, **RETIRE** delete after migration.

### 8.1 Root and infrastructure

| Path | Action | Notes |
| --- | --- | --- |
| `drunix/` | KEEP as submodule | Initialize and pin (Part 2.3) |
| `chaincode/trusted-asset/` | NEW | Go chaincode (Part 3) |
| `ledger-contract/*.json` | NEW | Function, event and error catalog, the Go to TypeScript contract |
| `infra/drunix/*` | NEW | Bootstrap, identities, env, pinned commit notes |
| `start.bat` | REFACTOR | Call WSL bootstrap for the ledger, then start backend workers and frontend |
| `scripts/_requests_block.tsx` | RETIRE | Misplaced scratch file |
| `scripts/fix-obligors.cjs`, `backend/prisma/fix-obligors.ts` | RETIRE | One-off fixes, superseded by the migration |
| `architecture_plan.md`, `Drunix_network plan.md`, `Project Overview KB.md` | KEEP | This document becomes the controlling implementation spec for backend and Drunix; update the plan to point here |

### 8.2 Backend

| Path | Action | Notes |
| --- | --- | --- |
| `prisma/schema.prisma` | REFACTOR | Part 5, in migration steps that never break the running demo |
| `prisma/seed.ts` | REFACTOR | Seed participants and desks, then load definitions through the activation flow, then create the demo invoice and bond through the generic origination flow |
| `src/config/permissions.ts` | REFACTOR | Add desk-based permissions and new generic endpoints |
| `src/config/swagger.spec.ts` | REFACTOR | Generate from route and validator definitions where possible |
| `src/middleware/authentication.ts`, `authorization.ts`, `error-handler.ts` | KEEP | Extend authorization with desk checks and participant status |
| `src/middleware/idempotency.ts` | NEW | Wire the existing `utils/idempotency.ts` as middleware |
| `src/middleware/rate-limit.ts`, `request-logger.ts` | NEW | Planned in the architecture plan |
| `src/routes/assets.routes.ts` | REFACTOR | Generic asset, document, submit, split, offering routes |
| `src/routes/invoices.routes.ts`, `bonds.routes.ts` | REFACTOR then RETIRE | Thin facades during transition |
| `src/routes/marketplace.routes.ts` | REFACTOR | Orders, trades, offerings listing |
| `src/routes/settlements.routes.ts`, `operations.routes.ts`, `governance.routes.ts`, `transactions.routes.ts` | REFACTOR | Replace stub responses with real data |
| `src/routes/` new files | NEW | `participants`, `definitions`, `valuations`, `offerings`, `subscriptions`, `pledges`, `servicing`, `custody`, `approvals`, `discrepancies`, `reconciliation`, `documents`, `admin-clock` |
| `src/controllers/*` | REFACTOR and NEW | One controller per route group; invoice and bond controllers become facades then retire |
| `src/services/invoice.service.ts`, `bond.service.ts` | REPLACE | By `asset`, `verification`, `valuation`, `offering`, `subscription` services |
| `src/services/marketplace.service.ts` | REPLACE | By `market.service` |
| `src/services/settlement.service.ts` | REFACTOR | Becomes the DvP orchestrator (Part 4.9) |
| `src/services/eligibility.service.ts` | REFACTOR | Real checks through KycPort and investor classes |
| `src/services/asset.service.ts` | REFACTOR | Generic, definition-driven |
| `src/services/` new files | NEW | `participant`, `definition`, `pledge`, `servicing`, `custody`, `discrepancy`, `approval`, `governance`, `reconciliation`, `fee`, `notification` |
| `src/repositories/*` | REFACTOR and NEW | Existing four become generic; add settlement, ledger-transaction, audit, holding, offering, valuation, servicing, outbox repositories |
| `src/validators/*` | REFACTOR and NEW | Generic asset validator plus one per new route group |
| `src/utils/asset-shaper.ts` | REFACTOR | Shape from Asset plus typeAttributes, no type branches |
| `src/core/**`, `src/ports/**`, `src/adapters/**`, `src/jobs/**`, `src/outbox/**` | NEW | Part 4.2 |
| `src/integrations/drunix/*` | REFACTOR | Wire the scaffolds to the real Gateway and add the files in Part 4.5 |
| `src/__tests__/properties/*` | KEEP and EXTEND | Update invoice-financing and marketplace invariants for the generic model; add units conservation, payout rounding, allocation |
| `src/__tests__/integration/` | NEW | API-level and ledger-level tests (Part 10) |

Because the existing app completes everything in PostgreSQL only, the refactor must keep the demo working. The `in-memory-ledger.adapter` lets services and routes be rewritten and tested before the real network is connected, then `PAYMENT_ADAPTER` and `LEDGER_ADAPTER` configuration switches to the real adapters.

### 8.3 Triggers: what calls what

| Trigger source | Starts |
| --- | --- |
| HTTP request | Route, controller, service. Never starts a ledger call directly |
| Outbox row | `ledger-submit-worker` |
| Ledger event | `event-listener` then projection update then follow-on workflow step (for example `UnitsAllocated` starts settlement) |
| Clock tick (controllable) | `maturity-scanner`, `overdue-escalator`, `reservation-expiry`, `reference-value-calculator` |
| Bank receipt | `collection-reconciler` |
| Admin action | `governance.service` halt and clock endpoints |

---

## Part 9: Cross-Cutting Rules

### 9.1 Error taxonomy

One hierarchy in `utils/errors.ts`, mapped to HTTP and to a stable code: ValidationError (400), AuthenticationError (401), PermissionError (403), NotFoundError (404), ConflictError (409, including ledger MVCC conflicts after retries), BusinessRuleError (422, carrying the chaincode error code), HaltedError (423), ExternalServiceError (502, from a port), TimeoutUnknownError (202 with a pending status, never a failure). Chaincode codes (Part 3.12) map one to one through `error-mapper.ts`.

### 9.2 Idempotency

Client key per user action, unique per participant. The `BusinessTransaction` row caches the response for replays. Ports and ledger calls derive their own keys from the business transaction and step number, so retries after a crash are safe at every boundary.

### 9.3 Audit trail

Every state change, approval, desk grant, halt and ledger transaction writes an `AuditEvent` with actor, participant, before and after state, and ledger transaction ID. The governance workspace reads from an `audit.repository` with filters. Audit rows are append-only (no update or delete at the repository level).

### 9.4 RBAC and desk separation

Permission is `role + desk + participant status`. Desk conflicts are rejected in `participant.service.grantDesk` and again in chaincode. A user acting on a Citi desk must also hold the signing identity for that desk. Approvals require a different user from the requester.

### 9.5 Controllable clock

All time-dependent code reads `ClockPort.now()`. The demo admin endpoint advances the clock and triggers an immediate scheduler run. Chaincode accepts an explicit effective time only under the demo allowance (Part 3.7) and production disables it.

### 9.6 Simulated bank failure injection

A configuration table (editable by an admin during a demo) can force: insufficient funds on the next hold, timeout on capture, a partial payout batch, reversal after payout, and a mismatched collection reference. Each is wired to a discrepancy case in Part 7.12 so every negative path can be shown on demand.

### 9.7 Observability and security

- Structured logs with correlation ID per request and per ledger transaction. OpenTelemetry later (listed in your plan).
- Metrics from the success list: time invoice to cash, duplicate-financing attempts blocked, acknowledgement rate, settlement failure rate, payout exceptions, trade spreads.
- Secrets: Drunix identity keys and database credentials outside the repo; `.drunix-identities/` and `.env` are gitignored.
- Input validation on every route (Zod). No raw SQL outside repositories.
- Rate limiting on authentication and write routes.

---

## Part 10: Build Order, Definition of Done and Open Items

### 10.1 Vertical slices

Each slice is shippable on its own and each has a test that fails if it regresses.

| Slice | Goal | Definition of done |
| --- | --- | --- |
| S0 Environment | Pinned Drunix submodule, stock network and sample chaincode running from `bootstrap.sh` on a clean machine | Verify checklist in Part 2.9 filled in; smoke test passes |
| S1 Generic engine on the in-memory ledger | Definition loader, attribute validator, strategy registries, generic Asset and Holding model. INVOICE and MUNICIPAL\_BOND seeded as data | Acceptance test (Part 1.3) passes; a grep for type branches in engine and services finds none |
| S2 Chaincode core | Definitions, participants, asset creation, document anchoring, verification pipeline, duplicate fingerprint rejection | Go unit and mocked-stub tests pass; concurrency test for duplicate creation passes on the network |
| S3 Gateway and tracking | Real adapter, transaction tracker, event listener with checkpoints, error mapper | Origination and verification work end to end on the network; killing the backend mid-flight and restarting leaves no stuck or duplicated state |
| S4 Valuation, Mode B and DvP with the simulated bank | Valuation maker-checker, split freeze, single-financier offering, full DvP state machine | Citi purchase of SteelCo's invoice completes with ownership on the ledger and money in the virtual bank; failure injection cases each end in the documented state |
| S5 Public offering and bond issuance | Reservations, minimum funding, pro-rata allocation, bond holdings, retention | Concurrent last-unit test passes; under- and over-subscription cases behave per Part 7.6; units conserved |
| S6 Secondary market and pledge | Orders, matching, price band, reference value, pledge and release | Trade during freeze or on pledged units is rejected on the ledger; DvP for trades passes the same failure tests |
| S7 Servicing | Maturity, snapshots, collection reconciliation, entitlements, maker-checker payout, redemption | Invoice and bond both pay out correctly from the same code path; partial payment and overpayment cases pass |
| S8 Controls | Discrepancy queue, halt, dispute, revocation, nightly reconciliation, audit queries | Every row in Part 7.12 has a test or a demo script |
| S9 Mode C and call auction | Auction and syndicate on the offering engine; periodic call auction option | Same engine, configuration only; conflicting acceptances rejected |

Order rationale: S1 first because it proves the central design claim cheaply; S2 and S3 before any money logic so the ledger path is solid; S4 is the first end-to-end business slice and the one the pitch depends on.

### 10.2 Test strategy

- Chaincode: unit, mocked-stub, invariant and concurrency (Part 3.13).
- Backend: existing property tests extended; service tests with the in-memory ledger and simulated adapters; integration tests against the real network in a nightly or manual run.
- Contract tests: a test reads `ledger-contract/functions.json` and checks every TypeScript wrapper and every Go function against it, so drift fails the build.
- Failure drills: scripted scenarios that pull the network down, restart peers, inject bank failures and expect reconciliation to converge.

### 10.3 Items that changed from earlier plans

- Redis and BullMQ are replaced by a PostgreSQL outbox and polling worker for now (Part 4.7).
- `InvoiceDetail`, `BondDetail`, `BondHolding`, `MarketplaceListing`, `MarketplaceOrder` are folded or replaced (Part 5.8).
- The chaincode lives at `chaincode/trusted-asset`, not inside the Drunix tree and not next to the test network.
- Settlement is described as guaranteed-hold sequencing, not one atomic transaction.

### 10.4 Open items and assumptions to confirm

1. Pro-rata (largest remainder) is the default allocation for oversubscribed public offerings. Alternative is first-come.
2. Secondary matching is continuous in the demo with a daily reference value; the call auction is a configuration option.
3. Withholding tax is a single configurable percentage; fees are basis points from the definition.
4. Whether the pinned Drunix supports certificate attributes (CA mode) decides desk enforcement design (Part 2.7).
5. Whether per-function endorsement policies are available decides Part 3.10.
6. Credit note adjustments to face value after a dispute are governed actions; confirm we want this in Phase 1 or defer.
7. Partial invoice financing by several financiers is covered by units and the syndicate mode; confirm no extra recourse or buy-back flow is needed.
8. Frontend structure is intentionally out of scope here and will follow once the backend contract is stable.

### 10.5 What happens next

After you review this document: confirm or change the items in 10.4, then we generate the class diagram from Part 5, the state diagrams from Part 6, the sequence diagrams from Part 7 and the flowcharts from Parts 7 and 6, each traceable to a section number here.

## Open decisions for team discussion

Buyer selection and consent for the fixed-price public route were covered in item 1. The following questions remain open for teammates to develop into proposals.

2. **Payment simulator contract.** What does each operation guarantee: `placeHold`, `getStatus`, `releaseToSeller`, and `cancelHold`? Which fields must a signed receipt contain, who signs it, and how does Harvey recover if the provider acts but its response is lost? Identify the guarantees a future payment provider must support.
3. **Drunix authorization.** Who may open an offering, reserve units, cancel a reservation, and transfer ownership? For each action, identify whose business consent is required, who may submit the transaction, and which organizations must endorse it for the Drunix Validation Service to accept it.
4. **Postgres workflow and frontend responses.** What does Harvey save before and after each external call? Which worker resumes an interrupted operation after a crash? Define what the buyer and seller see during reservation, payment, cancellation, and completion, including when the outcome is still unknown.
5. **Maturity and payout.** When the underlying payable falls due, how does Harvey confirm receipt of the payer’s money, determine which holders are entitled to it, and handle partial or late payment? Trace this separately from the earlier purchase payment the buyer makes to SteelCo to acquire units.
