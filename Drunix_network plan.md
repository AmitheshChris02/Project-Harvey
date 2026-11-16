# Trusted Asset & Settlement Rail — Drunix Network Implementation

**Purpose:** Application-specific implementation guide for integrating the Drunix test network into our Trusted Asset & Settlement Rail.

**Application:** One React + Vite frontend, three role-based workspaces, Node.js + Express backend, PostgreSQL application database, private document storage, and NPCI Drunix as the shared permissioned ledger.

**Initial asset classes:** MSME invoice receivables and Chennai municipal bonds.

---

## 1. Where Drunix fits into our application

Drunix is the shared ledger layer of our application. It is not the frontend, not the application database, and not the banking/payment system.

Our application has three workspaces:

1. **Asset Marketplace** — MSMEs submit invoices and request Citi purchase offers; obligors acknowledge/dispute invoices; banks/financiers discover eligible invoices; municipal issuers submit bonds; investors buy and resell eligible bond units.
2. **Citi Banking Operations** — verification workflow coordination, Citi invoice purchase desk, settlement/DvP operations, custody, servicing, collateral and reconciliation.
3. **Governance & Regulatory Oversight** — network monitoring, organization/policy governance, ledger exploration, compliance oversight and audit.

The browser communicates only with the Express backend. The backend authenticates the user, applies RBAC and organization checks, persists the application transaction, and then invokes Drunix through the Gateway client. A browser must never hold a Drunix signing key or connect directly to a peer.

### Responsibility split

| Component | What it is responsible for |
|---|---|
| React + Vite | User experience and the three workspaces |
| Express backend | Authentication, RBAC, business rules, orchestration and API |
| PostgreSQL | Durable application transaction/workflow records, offers, orders, trades, statuses, ledger transaction IDs and commit results |
| Private object storage | Invoice/bond documents and supporting evidence |
| Drunix | Shared authoritative asset lifecycle, ownership/holdings, pledge/encumbrance and agreed ledger events |
| YugabyteDB inside Drunix | Drunix ledger world-state database; separate from application PostgreSQL |
| KeyDB inside Drunix | Transient/private-data storage shared by LP and CP within an organisation |
| External banking/payment integration | Actual payment/funds hold/release; simulated only in the demo if no approved integration exists |

**Important:** PostgreSQL and Drunix do not share one ACID transaction. The backend must use transaction IDs, commit-status tracking, idempotency, events and reconciliation to keep application workflow status aligned with ledger state.

---

## 2. Proposed Drunix organization topology for our demonstrator

The Drunix test-network template currently provides two peer organisations. Our architecture plan maps them as follows:

| Drunix test-network identity | Proposed application mapping | Meaning |
|---|---|---|
| `Org1MSP` | `CitiMSP` | Citi peer organization and its authorized signing identity |
| `Org2MSP` | `MarketParticipantMSP` | Shared demo peer organization for market participants |

This is an **application-level mapping decision for the initial demonstrator**, not a claim that the Drunix repository already contains MSPs named `CitiMSP` and `MarketParticipantMSP`. Keep the repository's actual MSP identifiers initially and configure the application to map them to these business labels.

### Which users belong to which side?

`MarketParticipantMSP` is a simplifying demo organization. It can represent the participant-side identities for:

- MSME / invoice originator (e.g. SteelCo)
- Invoice obligor (e.g. Tata Motors)
- Municipal issuer (e.g. Chennai)
- Other banks / financiers
- Public investors

These are distinct **application roles and participant identities**, not five additional MSPs.

Citi users also have different application roles: Citi buyer/financier and Citi operations. They are authorized within the Citi side according to the application's role and organization-membership mapping.

NPCI is the proposed infrastructure/governance operator. Do not invent an `NPCIMSP` peer organization or treat the ordering-service organization as a peer MSP. The test network's actual orderer organization/configuration must be retained and understood separately. If NPCI later needs to endorse application transactions as a peer organization, that requires a deliberate topology expansion.

### Important limitation of the two-organization demo

The shared `MarketParticipantMSP` simplifies the demo. It does not provide the same independent cryptographic organization boundary between SteelCo, Tata Motors, Chennai, another bank and an investor that separate MSPs would provide. Application RBAC and trusted certificate attributes can distinguish roles for the prototype, but they do not magically create independent peer organizations. A production trust model may require separate MSPs, CAs, peers, channel policies and endorsement rules for independently governed participants.

---

## 3. Drunix network components used by our application

The Drunix test network README describes two peer organisations, each with a Lite Peer, Committing Peer and validation service, plus a single-node Raft ordering service.

| Drunix component | Responsibility in our rail |
|---|---|
| Lite Peer (LP) | Simulates our chaincode transaction, reads current ledger state and produces an endorsement/read-write set |
| Raft Orderer | Orders endorsed transactions into blocks |
| Validation Service (VS/VSCC) | Checks endorsement policy and signatures for transactions |
| Committing Peer (CP) | Receives blocks, coordinates validation, performs MVCC checks and commits valid writes |
| YugabyteDB | Stores Drunix world state |
| KeyDB | Transient/private-data store shared by LP and CP within an organisation |
| Channel | Shared ledger communication boundary used by the participating organizations |
| Chaincode | Our business rules and ledger state transitions |

The LP is not the final commit point. Endorsement/simulation is not the same as a committed business transaction. The backend must confirm commit status before showing a workflow as completed.

---

## 4. What we need to implement in the Drunix repository

The test network provides the infrastructure and sample chaincode. It does not automatically implement invoice financing, municipal bonds, Citi settlement, custody or servicing. We must build our business chaincode and deploy it to the network.

### 4.1 Chaincode project

Create a dedicated chaincode package for our rail (for example, `trusted-asset-chaincode/chaincode-go`) rather than modifying the sample asset-transfer chaincode as if it already contained our business logic.

Suggested logical modules:

```text
trusted-asset-chaincode/
  chaincode-go/
    main.go
    contract/
      asset.go
      invoice.go
      invoice_purchase.go
      ownership.go
      pledge.go
      bond.go
      bond_holding.go
      reservation.go
      settlement.go
      bond_record_date.go
      servicing.go
      authorization.go
    model/
      asset.go
      invoice.go
      bond.go
      holding.go
      reservation.go
    collections_config.json   # only if private collections are required
    tests/
```

The filenames are a proposed code organization, not existing Drunix files.

### 4.2 Ledger objects to represent

**Common Asset**
- `assetId`
- `assetType` (`INVOICE` or `MUNICIPAL_BOND`)
- legal instrument type
- issuer/originator and obligor references
- current owner (for single-owner receivables)
- face value, currency, dates
- verification, pledge and lifecycle status
- document references and hashes
- transfer restrictions

**Invoice-specific state**
- supplier and buyer references
- invoice number/reference
- delivery evidence reference/hash
- payment terms and due date
- obligor acknowledgement/dispute status
- financing/purchase status

**Bond-specific state**
- issuer and project references
- total units, unit value, coupon rate/frequency and maturity
- distribution status

**Bond holdings**
- one holding per `(assetId, holderId)`
- unit balance and acquisition/update references
- transfers debit seller and credit buyer in the same chaincode transaction
- total outstanding holdings must never exceed issued units

**Bond record-date snapshot**
- snapshot ID, bond ID, record date, holder ID and eligible units
- immutable snapshot so later transfers do not alter coupon entitlement for that record date

**Reservation**
- reservation ID, asset ID, buyer/holder, quantity or units, status and `expiresAt`
- chaincode must reject expired reservations and conflicting reservations

Do not put raw KYC records, personal data, bank account details or confidential documents in ordinary shared ledger state. Store private documents in approved storage and put only necessary references/hashes/attestations on the ledger.

### 4.3 Candidate chaincode transactions

These are proposed business functions to implement; they are not built-in Drunix functions.

| Area | Candidate functions |
|---|---|
| Common asset | `CreateAsset`, `ReadAsset`, `UpdateAssetStatus` |
| Invoice | `CreateInvoice`, `AcknowledgeInvoice`, `DisputeInvoice` |
| Citi purchase | `CreatePurchaseRequest`, `RecordPurchaseOffer`, `AcceptPurchaseOffer`, `AssignReceivableOwnership` |
| Other financing | `CheckFinancingEligibility`, `ReserveInvoice`, `ReleaseInvoiceReservation` |
| Pledge | `PledgeAsset`, `ReleasePledge` |
| Bonds | `IssueBond`, `ReadBond`, `ReserveBondUnits`, `TransferBondUnits` |
| Servicing | `CreateBondRecordDateSnapshot`, `RecordCouponEntitlement`, `RedeemBond` |
| Settlement | `RecordFundsHold`, `RecordSettlement`, `RecordSettlementFailure` |

Design exact function arguments, authorization, state transitions and endorsement policies before coding.

### 4.4 Invoice purchase is not pledge

For SteelCo's invoice to Tata Motors:

1. SteelCo submits invoice and direct Citi purchase request.
2. Tata Motors acknowledges or disputes the invoice.
3. Citi's authorized buyer/financier reviews the request and makes an offer.
4. SteelCo accepts or rejects.
5. Citi Operations coordinates the payment leg.
6. On required settlement confirmation, chaincode records outright receivable assignment/ownership transfer from SteelCo to Citi.

A pledge is a different secured-loan flow: the MSME retains ownership while the receivable is encumbered as collateral for a separate obligation. Do not implement Citi's outright invoice purchase as `PledgeAsset`.

### 4.5 Bond holdings are not a single owner field

Municipal bonds can have multiple holders. Do not model a bond as one asset with only one `currentOwnerId`. Maintain per-holder unit balances and update seller/buyer holdings atomically in one chaincode transaction. Record-date snapshots preserve coupon entitlement.

---

## 5. What we need to configure in `drunix-network/test-network`

The repository's `network.sh` and `network.config` are the network lifecycle/configuration entry points. For the first demonstrator:

1. Build the Drunix binaries from the Drunix repository root.
2. Run the test-network prerequisite step.
3. Start the two-org network and create the application channel.
4. Confirm the actual MSP IDs, peer endpoints, TLS certificates and identities.
5. Deploy our custom chaincode instead of relying on the sample `basic` chaincode.
6. Set the chaincode endorsement policy to match the agreed trust model.
7. Configure private-data collections only if a particular confidential data-sharing requirement needs them.
8. Keep the demo topology at two peer organizations initially; do not add MSPs merely because the application has many roles.

### Sample bootstrap commands

Run commands from the paths specified by the checked-out Drunix README. The exact paths and flags must be checked against the Drunix commit used by the team.

```bash
# From the Drunix repository root
make peer orderer configtxgen configtxlator osnadmin cryptogen discover ledgerutil

# From drunix-network/test-network
./network.sh prereq

# Start network and create channel using YugabyteDB state storage
./network.sh up createChannel -c mychannel -s yugabyte

# Deploy our chaincode (after creating the chaincode directory)
./network.sh deployCC \
  -ccn trusted-asset \
  -ccp ../trusted-asset-chaincode/chaincode-go \
  -ccl go \
  -c mychannel
```

The last command assumes the proposed chaincode folder is placed at that relative path. Adjust it if the team chooses a different location.

For local smoke tests, use the sample `basic` chaincode commands in the official README. For the application demo, invoke our own functions through the backend Gateway adapter, not by having the React browser run CLI commands.

### Configuration values to inspect

- Channel name (`mychannel` by default)
- State database (`yugabyte` by default)
- Crypto generation method (cryptogen or CA, depending on chosen setup)
- Actual MSP identifiers and certificate paths
- Peer endpoints and TLS roots
- Chaincode name, source path, language, version and sequence
- Endorsement policy
- Private collection configuration, only if needed
- Orderer endpoint and TLS configuration

---

## 6. How our Express backend invokes Drunix

Create a single Drunix integration boundary in the backend:

```text
backend/src/integrations/drunix/
  gateway.ts
  identity.ts
  contract.ts
  transaction-tracker.ts
  events.ts
  types.ts
  contracts/
    asset.contract.ts
    invoice.contract.ts
    bond.contract.ts
    settlement.contract.ts
```

Responsibilities:

- `gateway.ts`: reusable Gateway, network and contract connections.
- `identity.ts`: secure loading of the permitted organization identity, certificate and signer.
- `contract.ts`: typed wrappers for chaincode calls.
- `transaction-tracker.ts`: persist transaction IDs and final commit status in PostgreSQL.
- `events.ts`: process ledger events/commit notifications and reconnect safely.
- `contracts/*`: application-specific typed function wrappers.

### Request flow

```text
React UI
  -> Express API
  -> authenticate user + check RBAC + organization membership
  -> validate business rules
  -> persist application transaction in PostgreSQL
  -> Gateway adapter signs/submits transaction
  -> Drunix LP endorsement
  -> Orderer
  -> VS validation
  -> CP MVCC validation and commit
  -> Gateway/backend confirms commit status
  -> update PostgreSQL workflow/projection
  -> return status to React
```

Use `evaluateTransaction()` for reads. For writes, use the Drunix-compatible Gateway API pattern from the repository sample. Where asynchronous tracking is needed, submit asynchronously, capture the transaction ID/result and confirm `commit.getStatus()`. Do not mark the operation completed merely because endorsement succeeded or submission was accepted.

The exact SDK package versions/imports must match the checked-out Drunix TypeScript Gateway sample.

---

## 7. How the two application flows use the same network

### 7.1 SteelCo → Tata Motors → Citi invoice purchase

| Step | Application action | Drunix ledger responsibility |
|---|---|---|
| 1 | SteelCo submits invoice and direct Citi purchase request | Create invoice asset and initial lifecycle state |
| 2 | Tata Motors acknowledges/disputes | Record attributable acknowledgement/dispute |
| 3 | Citi reviews and issues offer | Record agreed offer reference/status if required by shared workflow |
| 4 | SteelCo accepts | Record accepted purchase workflow/trade reference |
| 5 | Citi Operations coordinates funds hold/release | Record settlement-related state/attestation |
| 6 | Settlement conditions confirmed | Transfer receivable ownership from SteelCo to Citi |
| 7 | Portfolio and audit views update | Read confirmed ownership/lifecycle state |

Other eligible financiers may discover and finance eligible invoices if the request is not exclusive to Citi and the rules permit it. Duplicate-financing and encumbrance checks must be enforced by chaincode.

### 7.2 Chennai municipal bond → investor purchase → servicing

| Step | Application action | Drunix ledger responsibility |
|---|---|---|
| 1 | Chennai submits bond issuance terms | Record bond issue, total units and terms |
| 2 | Authorized parties complete verification/approval | Record attributable approval/verification result |
| 3 | Investor requests units | Check eligibility reference and available units; reserve units |
| 4 | Citi Operations coordinates payment | Record settlement status/reference |
| 5 | Distribution completes | Update holder unit balances |
| 6 | Secondary transfer | Debit seller and credit buyer atomically |
| 7 | Coupon record date | Store immutable holder/unit snapshot |
| 8 | Maturity | Record redemption state |

The ledger records shared asset/ownership facts. Payment execution, investor account data and detailed servicing operations remain in the authorized application/banking systems.

---

## 8. PostgreSQL and Drunix consistency rules

PostgreSQL is the durable application transaction and workflow record. It must retain invoice submissions, offers, orders, trades, settlement events, status history, ownership/pledge workflow references, Drunix transaction IDs and commit results.

Drunix is the shared authoritative record for ledger-governed state such as ownership, bond unit balances, pledge state and lifecycle transitions.

Implementation rules:

- Create the application transaction/workflow record before external side effects.
- Use an idempotency key for user-initiated operations.
- Persist Drunix transaction ID and submitted/pending state.
- Confirm final commit status before updating the application workflow to committed.
- Handle invalid, failed, timed-out and unknown commit outcomes explicitly.
- Use event processing and periodic reconciliation to detect drift.
- Use a transactional outbox for reliable asynchronous work.
- Serve marketplace Explore/search/filter/sort/pagination from PostgreSQL indexed projections, not general rich queries against Drunix.
- Keep ledger reads deterministic and key-based; use composite-key range scans for bounded indexes.

Do not assume a PostgreSQL commit, a Drunix ledger commit and an external bank payment can be one atomic transaction.

---

## 9. Endorsement, privacy and security design

- Backend RBAC decides what the human user can do.
- MSP identity identifies which enrolled organization signed.
- Trusted certificate attributes and chaincode authorization distinguish permitted roles within the organization.
- Chaincode must not trust role/MSP values supplied by the browser as transaction arguments.
- Endorsement policies determine which organizations must endorse a transaction.
- Sensitive KYC, personal, account and confidential invoice data must not be written as ordinary shared ledger data.
- Use private-data collections only where there is a concrete need for selected organizations to share confidential ledger data.
- Store documents in private object storage; place approved references and cryptographic hashes on the ledger.

The two-org test topology is a development simplification. Production requires a separately reviewed trust model and potentially more independent MSPs, CAs, peers, channel policies and endorsement requirements.

---

## 10. Recommended build order for our team

1. Pin the Drunix repository commit and record SDK/configuration versions.
2. Run the stock test network and its sample asset-transfer chaincode unchanged to prove the environment works.
3. Confirm `Org1MSP`, `Org2MSP`, endpoints, TLS and channel configuration.
4. Adopt the initial mapping `Org1MSP → CitiMSP` and `Org2MSP → MarketParticipantMSP` in application configuration.
5. Finalize ledger data structures, key design, authorization and endorsement policies.
6. Implement common asset + invoice + invoice purchase/ownership chaincode.
7. Test the SteelCo/Tata Motors/Citi flow, including duplicate financing and concurrent requests.
8. Implement bond issuance, unit holdings, transfers, record-date snapshots and redemption.
9. Deploy the custom chaincode to the test network.
10. Build the Express Gateway adapter and commit-status tracker.
11. Persist every business workflow in PostgreSQL and implement reconciliation.
12. Integrate the three React workspaces and role-based API access.
13. Add simulated settlement for the demo if no authorized banking/payment integration exists.
14. Test failure recovery, peer restarts, invalid commits, reservation expiry and concurrent bond-unit purchases.

---

## 11. What is already in Drunix vs what our project adds

| Capability | Provided by Drunix test network | Our application must add |
|---|---|---|
| Two peer organizations | Yes | Map them to Citi and participant-side demo organizations |
| LP / CP / VS / Raft orderer | Yes | Configure and operate for our demo |
| Channel creation | Script support | Choose channel name and governance |
| YugabyteDB state DB | Supported/default in sample config | Configure and operate; keep separate from app PostgreSQL |
| KeyDB transient store | Drunix architecture component | Configure according to network deployment |
| Sample asset-transfer chaincode | Yes | Build our own invoice/bond business logic |
| Gateway connection example | Sample application exists | Build our backend adapter and secure identity mapping |
| Invoice acknowledgement and Citi purchase | No | Implement |
| Receivable ownership assignment vs pledge | No | Implement distinct chaincode state transitions |
| Municipal bond issuance and unit holdings | No | Implement |
| Coupon snapshots and redemption | No | Implement |
| Citi settlement/custody/servicing workflow | No | Implement in application services and integrate payment systems as approved |
| RBAC and three workspaces | No | Implement in React/Express |
| PostgreSQL business transaction history | No | Implement |
| Governance/regulator screens | No | Implement |

---

## 12. Scope and limitations to state clearly

- The test network is a local development topology, not a production deployment.
- The initial two-MSP mapping is a demonstrator decision, not a finished multi-party governance model.
- Drunix can preserve signed attestations; it cannot independently prove physical delivery or project completion.
- A ledger ownership update and a bank payment are separate actions unless a real coordinated settlement mechanism guarantees otherwise.
- A prototype does not establish legal permission to issue, fractionalize, distribute or trade securities.
- Production KYC/AML, banking transfers, custody and securities servicing require the appropriate approved providers, legal structure and controls.

---

## 13. Official technical references

- [Drunix test-network README](https://github.com/npci/drunix/blob/main/drunix-network/test-network/README.md) — network topology, prerequisites, network commands, chaincode deployment, invoke/query and peer environment setup.
- [Drunix architecture](https://github.com/npci/drunix/blob/main/docs/drunix-arch.md) — LP, CP, VS, KeyDB, YugabyteDB and transaction lifecycle.
- [Drunix TypeScript Gateway sample](https://github.com/npci/drunix/tree/main/drunix-network/asset-transfer-basic/application-gateway-typescript) — Gateway integration pattern.
- [Our application architecture blueprint](https://github.com/) — use the team's current approved architecture document as the controlling product specification.

**Interpretation note:** Drunix component behavior and test-network commands above are based on the official Drunix repository documentation. The Citi/participant mapping, chaincode modules, business functions and application flows are proposed implementation decisions for our Trusted Asset & Settlement Rail.
