# Trusted Asset & Settlement Rail

## Final Application Architecture, Drunix Integration & Implementation Plan

**Document status:** Proposed implementation blueprint\
**Product shape:** One application, three role-based workspaces\
**Initial asset classes:** MSME invoices and municipal bonds\
**Ledger framework:** NPCI Drunix\
**Primary operational partner in the proposal:** Citi\
**Infrastructure/governance operator in the proposal:** NPCI

------------------------------------------------------------------------

## 1. Executive summary

The Trusted Asset & Settlement Rail is a shared, permissioned system for
recording, verifying, financing, transferring, settling, servicing and
redeeming legally recognized asset claims.

The first release demonstrates two asset classes through one reusable
asset lifecycle:

1.  **MSME invoice receivables:** SteelCo creates an invoice claim and
    submits it directly to Citi for a purchase/financing offer. Tata
    Motors acknowledges the invoice; Citi can assess, buy/discount the
    verified receivable and coordinate settlement, custody and servicing.
    Other eligible banks/financiers may also discover and finance eligible
    invoices through the marketplace, subject to duplicate-financing checks.
2.  **Municipal bonds:** Chennai issues municipal debt; eligible
    investors buy bond units; investors can resell eligible holdings;
    Citi coordinates settlement, custody, coupon servicing and
    redemption.

The product is **one application with three main workspaces**. It is not
a collection of separate applications for every stakeholder.

-   **Asset Marketplace:** asset discovery, origination/listing, buying,
    selling, portfolio and transaction tracking.
-   **Citi Banking Operations:** verification operations,
    settlement/DvP, custody, servicing, collateral and reconciliation.
-   **Governance & Regulatory Oversight:** network monitoring,
    organization and policy governance, ledger exploration, compliance
    oversight and audit.

The browser never connects directly to Drunix. The Express backend authenticates
the user, checks application permissions and organization membership,
applies business rules, and then invokes Drunix using a controlled
organization identity through the Fabric Gateway client interface used
by the Drunix sample applications.

The ledger records authoritative shared lifecycle facts and
ownership/pledge state. PostgreSQL also durably stores every application
business transaction and its complete operational record, including
invoice submissions, purchase offers, orders, trades, settlement events,
ownership/pledge workflow references, status changes and ledger transaction
IDs/commit results. PostgreSQL is not merely a cache or a ledger substitute:
it is the application's transaction and workflow record; Drunix remains
the shared authoritative record for ledger-governed state. Sensitive
identity and financial information should not be written as ordinary
shared ledger data.

------------------------------------------------------------------------

## 2. Product principles and scope

### 2.1 Principles

1.  **One rail, not one app per asset:** invoices and bonds use a common
    asset record and lifecycle, with asset-specific attributes and
    rules.
2.  **Three workspaces only:** the user experience is organized around
    marketplace, banking operations and governance.
3.  **RBAC controls the experience:** login role determines the default
    workspace, visible navigation, permitted actions and data scope.
4.  **Backend authorization is mandatory:** hiding a button in React is
    not security. Every protected API operation must independently
    authorize the user.
5.  **Drunix is the shared record of asset state:** ownership,
    verification outcome, pledge state, lifecycle transitions and
    transaction history are written to the permissioned ledger. The same
    business transactions are also persisted in PostgreSQL with their
    application details, workflow states and Drunix transaction references.
6.  **Citi has both operational and participant roles:** Citi Banking
    Operations provides verification coordination, settlement, custody
    and servicing. Separately, authorized Citi buyer/financier users can
    receive MSME invoice purchase requests, assess invoices, issue offers
    and purchase/finance eligible receivables. This does not make Citi the
    owner of the investor-facing marketplace.
7.  **Real-world truth still needs accountable verification:** a ledger
    can preserve an attestation and its provenance; it cannot
    independently prove that goods were delivered or a construction
    milestone happened.
8.  **Money movement is not the same as a ledger update:** external
    banking settlement and ledger ownership transfer must be
    orchestrated as a controlled DvP workflow. A demo simulation must
    not be described as production atomic settlement.

### 2.2 In scope for the first demonstrator

-   Common asset registry and lifecycle.
-   Invoice creation, direct MSME-to-Citi purchase requests, Citi
    assessment/offers and invoice purchase/financing, buyer
    acknowledgement, verification status and pledge flow.
-   Municipal bond issuance and unit distribution.
-   Marketplace buying and selling.
-   Ownership and pledge checks.
-   Settlement workflow with simulated fund hold/release if no regulated
    payment integration is available.
-   Custody/holdings view, coupon and redemption servicing simulation.
-   Governance and regulator oversight views.
-   Drunix network integration and transaction status tracking.
-   Audit trail and role-based access.

### 2.3 Explicitly out of scope until separately integrated and approved

-   Real bank-account access or real INR transfers without an authorized
    banking/payment integration.
-   Production KYC/AML decisions without a contracted provider and
    approved compliance process.
-   Legal issuance, securities distribution or retail trading without
    the required legal/regulatory structure.
-   Treating a blockchain token as a substitute for the underlying legal
    instrument.
-   Public-chain wallets, cryptocurrency payments or anonymous
    participation.
-   Claiming mathematically atomic DvP across Drunix and an external
    banking system unless a real coordinated settlement mechanism
    provides that guarantee.

------------------------------------------------------------------------

## 3. Application structure: exactly three workspaces

### 3.1 Workspace A --- Asset Marketplace

**Purpose:** the common participant-facing workspace for discovering,
originating/listing, buying, selling and tracking assets.

**Primary users:** MSMEs/asset originators, municipal issuers,
banks/financiers and eligible investors.

**Navigation and capabilities**

  -----------------------------------------------------------------------
  Area                                Capabilities
  ----------------------------------- -----------------------------------
  Overview                            Relevant asset and transaction
                                      summary for the logged-in role

  Explore assets                      Search and filter invoices, bonds
                                      and future asset types

  Asset details                       Common asset details, legal
                                      classification, verification,
                                      ownership, pledge and restrictions

  Originate/list asset                Create an invoice claim or submit a
                                      bond issuance/listing request,
                                      subject to role

  Buy/invest                          Purchase an eligible invoice
                                      financing position or bond units

  Sell/resell                         List eligible owned assets/units
                                      for secondary transfer

  My portfolio                        Current holdings, ownership,
                                      encumbrance and asset status

  Transactions                        Buy/sell requests, settlement
                                      status, history and receipts

  Documents                           Authorized supporting documents and
                                      evidence references
  -----------------------------------------------------------------------

**Role-specific behavior inside this same workspace**

-   **MSME / originator:** create an invoice, attach evidence, submit it
    to the buyer/obligor for acknowledgement, and directly request Citi
    to purchase/discount the invoice. The MSME can review Citi's offer,
    accept or reject it, track settlement and view the resulting
    receivable assignment/financing status.
-   **Obligor / buyer (e.g. Tata Motors):** view assigned invoices,
    acknowledge or dispute them, and inspect the resulting verification
    record. This is a role-specific action within the shared
    asset/invoice detail experience; it does not require a separate
    dashboard.
-   **Municipal issuer:** submit bond issuance information, monitor
    distribution and view outstanding units.
-   **Bank / financier:** browse verified invoices, run due diligence,
    make purchase/financing offers, initiate financing and pledge an
    invoice position where applicable.
-   **Citi buyer / financier:** access MSME requests routed directly to
    Citi, review invoice and obligor acknowledgement evidence, perform
    due diligence, quote a purchase/discount amount, accept or decline
    the request, and initiate the purchase and settlement workflow. This
    is a permissioned participant capability, not a separate workspace.
-   **Investor:** browse eligible bonds, buy units, view holdings and
    initiate resale.

The interface may show different actions on the same asset detail page
according to permissions. For example, an investor sees Buy/Sell; the
obligor sees Acknowledge/Dispute; a bank sees Finance/Pledge.

### 3.2 Workspace B --- Citi Banking Operations

**Purpose:** the operational control room for verification workflows,
settlement, custody, servicing, collateral and reconciliation.

**Primary users:** Citi operations teams and specifically authorized
banking operations users.

  -----------------------------------------------------------------------
  Area                                Capabilities
  ----------------------------------- -----------------------------------
  Operations overview                 Pending work, direct MSME invoice
                                      purchase requests, Citi offers,
                                      settlement states, exceptions and
                                      servicing events

  Verification                        Review submitted evidence and
                                      verification attestations; record
                                      authorized outcomes

  Invoice purchase desk                Receive MSME requests addressed
                                      directly to Citi; review eligible
                                      invoices, perform due diligence,
                                      issue purchase/discount offers,
                                      accept/decline requests and initiate
                                      purchase/financing workflows

  Settlement & DvP                    Primary/secondary settlement queue,
                                      pre-checks, funds hold/release
                                      status, ownership-transfer status
                                      and failures

  Custody                             Client holdings, segregated
                                      positions, custody records and
                                      statements

  Asset servicing                     Payment matching, coupon/interest
                                      calculation, distribution, maturity
                                      and redemption

  Collateral                          Pledge verification, lock/release
                                      operations and encumbrance tracking

  Reconciliation                      Compare external payment/operations
                                      records with ledger transactions

  Operations audit                    Operator actions, exception history
                                      and transaction trace
  -----------------------------------------------------------------------

**Important role boundary:** verification must be performed by the
accountable party for the real-world fact. For an invoice, Tata Motors
is the obligor that acknowledges delivery/validity. For a municipal
project milestone, an authorized independent auditor/inspector attests
to completion. Citi can review workflow completeness, perform financial
due diligence and decide whether to purchase/finance an invoice, but the
UI must not imply that Citi independently knows the real-world fact
unless Citi is explicitly the appointed verifier. Citi's commercial
decision to buy an invoice is distinct from the obligor's acknowledgement
or an independent verification attestation.

### 3.3 Workspace C --- Governance & Regulatory Oversight

**Purpose:** one combined workspace for network governance,
infrastructure monitoring, compliance oversight and audit.

**Primary users:** NPCI network/governance administrators and
regulators/compliance observers.

  -----------------------------------------------------------------------
  Area                                Capabilities
  ----------------------------------- -----------------------------------
  Network overview                    Organization/node health, network
                                      status and operational metrics

  Organizations & access              Organization onboarding, membership
                                      and permission administration

  Network configuration               Authorized channel, chaincode and
                                      policy configuration

  Ledger explorer                     Search assets, transactions,
                                      ownership changes and lifecycle
                                      events

  Compliance oversight                Eligibility/KYC status indicators,
                                      restrictions and exception flags

  Audit & reports                     Traceable transaction history,
                                      policy decisions and downloadable
                                      reports

  Monitoring                          Node/service availability,
                                      transaction throughput and failure
                                      trends
  -----------------------------------------------------------------------

**Separate permissions within this workspace**

-   **NPCI network administrator:** can perform explicitly authorized
    network and governance administration.
-   **Regulator / observer:** read-only or narrowly scoped oversight by
    default. Can inspect relevant records and reports, but cannot
    administer nodes, change chaincode or approve operational
    transactions unless separately authorized.
-   **Compliance officer:** may review alerts and cases within assigned
    scope, without automatically receiving network-administration
    privileges.

------------------------------------------------------------------------

## 4. High-level system architecture

``` mermaid
flowchart TB
    U[Users: Originator, Obligor, Bank, Investor, Citi Ops, NPCI, Regulator]
    FE[Single React + Vite Application]
    AUTH[OIDC Authentication + RBAC]
    API[Node.js + Express API / Application Services]
    PG[(PostgreSQL: App Data)]
    OBJ[(Private Object Storage: Documents)]
    CACHE[(Redis / KeyDB: Cache and Jobs)]
    IDX[Search / Read Models]
    GW[Drunix Gateway Adapter]
    ID[Organization Identity / Certificate / Signer]
    DR[Drunix Permissioned Network]
    LP[Lite Peer: Endorsement]
    ORD[Ordering Service]
    VS[Stateless Validation Service]
    CP[Committing Peer: Validation and Commit]
    SDB[(Drunix State DB: YugabyteDB or configured DB)]
    LEDGER[(Distributed Ledger)]
    BANK[External Banking / Payment Integration]
    AUD[Audit / Observability]

    U --> FE
    FE --> AUTH
    FE --> API
    API --> AUTH
    API --> PG
    API --> OBJ
    API --> CACHE
    API --> IDX
    API --> GW
    GW --> ID
    GW --> DR
    DR --> LP
    LP --> GW
    GW --> ORD
    ORD --> VS
    VS --> CP
    CP --> SDB
    CP --> LEDGER
    GW --> API
    API <--> BANK
    API --> AUD
    DR --> AUD
```

### 4.1 Recommended technology choices

**Implementation choice for this project:** use React + Vite + TypeScript for
the single-page frontend and Node.js + Express + TypeScript for the API.
This replaces the earlier Next.js/NestJS suggestion; it does not change the
Drunix network design or transaction lifecycle. React Router can handle the
three workspaces, while Express routers, middleware, controllers and services
organize the backend.

  --------------------------------------------------------------------------
  Layer                   Proposed technology        Responsibility
  ----------------------- -------------------------- -----------------------
  Frontend                React + Vite + TypeScript Single application and
                                                     three RBAC workspaces

  UI                      Tailwind CSS + shadcn/ui   Shared design system,
                                                     tables, forms, dialogs

  Charts                  Recharts                   Operations, portfolio
                                                     and network metrics

  Backend                 Node.js + Express + TypeScript        API, business rules,
                                                     authorization and
                                                     orchestration

  API style               REST initially             Stable, straightforward
                                                     client/backend contract

  Authentication          Keycloak or compatible     Login, identity claims
                          OIDC provider              and token lifecycle

  Application database    PostgreSQL                 Users, roles, workflow
                                                     metadata, listings,
                                                     orders and projections

  ORM                     Prisma                     Application DB access
                                                     and migrations

  Document storage        S3-compatible private      Invoice evidence, legal
                          object storage             documents and reports

  Cache/jobs              Redis + BullMQ             Background work,
                                                     notifications and
                                                     retryable orchestration

  Drunix client           Hyperledger Fabric Gateway Submit/evaluate
                          client interface used by   transactions and
                          Drunix samples             receive commit status

  Smart contracts         Go chaincode initially     Shared asset and
                                                     lifecycle rules

  Drunix ledger state DB  YugabyteDB in the          Ledger world state
                          documented sample setup,   
                          subject to deployed        
                          network configuration      

  Monitoring              OpenTelemetry-compatible   API, job and network
                          traces +                   observability
                          Prometheus/Grafana or      
                          equivalent                 

  Local deployment        Docker Compose             Repeatable development
                                                     environment
  --------------------------------------------------------------------------

**Database distinction:** PostgreSQL is the application's durable
transactional database. It stores the full application-side record of
every business transaction (including invoice purchase requests/offers,
accepted trades, settlement instructions and events, servicing events,
status transitions, audit references and ledger transaction IDs/results),
not just user data or a temporary projection. YugabyteDB (or the database
configured by the Drunix deployment) is part of Drunix's ledger state
infrastructure and stores Drunix world state. These are complementary
records: PostgreSQL supports application operations, queries and
reconciliation; Drunix/YugabyteDB holds the ledger-governed shared state.
Do not make the application write directly into Drunix's state database.
Ledger state must be changed through valid ledger transactions.

------------------------------------------------------------------------

## 5. Drunix: how it participates in this application

### 5.1 What Drunix does for the rail

Drunix is the permissioned distributed-ledger framework that stores
shared, tamper-evident records and enforces smart-contract rules across
participating organizations.

For this application, Drunix is responsible for the shared lifecycle
facts that multiple participants must trust:

-   Asset identity and type.
-   Asset lifecycle status.
-   Verification outcome and the organization that attested to it.
-   Current owner / holder reference.
-   Pledge or lien state.
-   Transfer eligibility and restrictions.
-   Issuance, transfer, settlement and redemption event references.
-   Provenance/history of ledger-recorded actions.

Drunix is **not** the React application, the business API, the document
store, the bank-account system or the KYC provider. Those systems
connect to it through controlled backend services.

### 5.2 Drunix architecture concepts relevant to our design

The official Drunix architecture describes the following changes and
responsibilities:

1.  **Lite Peer (LP):** focuses on transaction endorsement and
    simulation. It executes chaincode against ledger state, creates a
    read-write set and returns an endorsement. It does not maintain
    local ledger storage and can be horizontally scaled.
2.  **Committing Peer (CP):** handles incoming blocks, coordinates
    validation, performs MVCC checks and commits valid transactions to
    the ledger and state database.
3.  **Validation Service (VS):** a stateless service that checks
    endorsement policies and signatures. Multiple validation instances
    can process work in parallel.
4.  **Ordering service:** receives endorsed transactions, orders them
    and creates blocks for committing peers.
5.  **KeyDB transient store:** supports transient/private-data handling
    in the Drunix architecture, reducing private-data synchronization
    overhead. It is not the permanent asset record.
6.  **State database:** Drunix supports SQL state DB integration such as
    YugabyteDB in addition to Fabric's LevelDB/CouchDB options.

The precise topology, ports, peer counts and configuration must be taken
from the checked-out Drunix branch and its deployment configuration. Do
not assume every environment has the same number of peers, orderers or
validation services.

### 5.3 Transaction lifecycle in Drunix

A write transaction in our application follows this conceptual sequence:

1.  **User action:** a permitted user performs an action in the UI, such
    as acknowledging an invoice or buying bond units.
2.  **API authentication and authorization:** Express middleware and service layer validate the
    session/token, user role, organization membership, resource scope
    and business preconditions.
3.  **Business validation:** the relevant application service checks
    required documents, workflow state, eligibility status and
    idempotency.
4.  **Gateway invocation:** the backend calls the Drunix contract
    through the Fabric Gateway client interface, using an authorized
    organization identity and signer. The browser never receives a
    private signing key.
5.  **Endorsement:** a Lite Peer simulates the chaincode transaction,
    reads current ledger state, generates a read-write set and returns
    its signed endorsement response.
6.  **Submission and ordering:** the client/Gateway submits the endorsed
    transaction to the ordering service. The orderer sequences
    transactions into blocks.
7.  **Validation:** committing peers coordinate with stateless
    Validation Services to check endorsement policy and signatures.
8.  **MVCC validation:** the Committing Peer checks that the versions
    read during simulation have not changed in a conflicting way. A
    concurrent conflicting update can cause a transaction to be marked
    invalid.
9.  **Commit:** the Committing Peer appends the block to the ledger and
    applies the write set of valid transactions to the state database.
10. **Commit result:** the backend waits for or retrieves transaction
    commit status, updates the application workflow projection and
    returns the final/pending status to the frontend.

**Important:** endorsement is a simulation, not the final commit. A
successful endorsement or transaction submission does not by itself mean
the business operation is committed. The application must track the
transaction ID and confirm the commit result.

### 5.4 Drunix invocation from the Express backend

Use a dedicated adapter boundary. Do not scatter Gateway SDK calls
across controllers or frontend code.

Suggested module:

``` text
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

-   `gateway.ts`: owns reusable Gateway/network/contract connections.
-   `identity.ts`: loads the permitted organization identity and signer
    from secure configuration.
-   `contract.ts`: exposes typed, application-oriented contract calls.
-   `transaction-tracker.ts`: persists transaction IDs and submission
    state, awaits asynchronous commit status, and updates PostgreSQL.
-   `events.ts`: handles commit events/status and reconnect behavior.

Use these filenames consistently; do not mix `gateway.ts` with
`blockchain.gateway.ts` or `identity.ts` with `blockchain.identity.ts`.
-   `contracts/*`: typed wrappers for the deployed chaincode functions.

The Drunix TypeScript Gateway sample demonstrates the Fabric Gateway
pattern: connect with gRPC/TLS and an X.509 identity/signer, obtain a
network and contract, use `evaluateTransaction()` for reads, and use
`submitAsync()` followed by `commit.getStatus()` when the application
needs to track final commit status without blocking the request path.
`submitTransaction()` is synchronous: it returns the chaincode response
after commit or throws on failure; it does not return a commit-status
object.

Illustrative pseudocode (adapt imports and connection details to the
exact Drunix sample version):

``` ts
// Illustrative only: confirm exact SDK imports and config in the checked-out repo.
const gateway = connect({
  client: grpcClient,
  identity: organizationIdentity,
  signer: organizationSigner,
  // TLS and connection options from secure configuration
});

const network = gateway.getNetwork(channelName);
const contract = network.getContract(chaincodeName);

// Read-only query
const result = await contract.evaluateTransaction(
  "ReadAsset",
  assetId
);

// Asynchronous write: capture the chaincode result, then await commit status
const commit = await contract.submitAsync("AcknowledgeInvoice", {
  arguments: [invoiceId, acknowledgementReference]
});
const chaincodeResult = commit.getResult();
const status = await commit.getStatus();

if (!status.successful) {
  throw new Error(
    `Transaction ${status.transactionId} failed with validation code ${String(status.code)}`
  );
}

// Persist transaction ID, chaincode result and confirmed commit status in PostgreSQL
return { transactionId: status.transactionId, chaincodeResult, committed: true };
```

Keep Gateway connections reusable rather than reconnecting for every
HTTP request. Add bounded retries only for safe/idempotent operations.
For long-running transactions, return an application transaction/job ID
and expose a status endpoint while the backend tracks the ledger commit
result.

### 5.5 Organization identity, MSP topology and application RBAC

Application roles and Fabric organizations are different concepts. Do
not create one MSP for every business role.

**Initial demonstrator topology decision:** keep the two peer
organizations supplied by the Drunix test-network template. Map them to:

-   `CitiMSP` — Citi's peer organization and operational signing identity.
-   `MarketParticipantMSP` — the shared participant peer organization
    for MSMEs, obligors, municipal issuers, public investors, banks and
    other market participants.

Use the test network's configured ordering-service organization for
ordering responsibilities. Treat NPCI as the network/infrastructure
operator and orderer administrator only to the extent supported by the
checked-out network configuration; do not invent an `NPCIMSP` peer
organization or assume an orderer organization is a peer organization.
If the deployment later requires NPCI to endorse application
transactions, that is a separate topology change requiring an explicit
organization-enrollment and channel-configuration plan.

The following are **application roles**, not separate MSPs:
`ORIGINATOR`, `OBLIGOR`, `VERIFIER`, `BANK_FINANCIER`,
`MUNICIPAL_ISSUER`, `PUBLIC_INVESTOR`, `CITI_OPERATIONS`,
`REGULATOR_OBSERVER` and `NETWORK_ADMIN`.

Where supported by the deployed certificate authority and identity
library, issue trusted certificate attributes such as `role`,
`participantType` and `organizationId`. Chaincode must read and validate
trusted certificate attributes through the client identity; it must
never trust role or MSP values supplied in transaction arguments by the
browser. The Express backend separately enforces user RBAC and maps the
authenticated user's organization membership to the configured signing
identity.

There are three distinct controls:

-   **Application RBAC:** determines what the logged-in human user may do.
-   **MSP identity:** identifies which enrolled Fabric organization signed.
-   **Certificate attributes and endorsement policy:** distinguish
    permitted business roles within an MSP and define required
    organization endorsements.

This is the initial demo topology decision, not a claim that the
two-organization test network is production-ready. Adding peer
organizations requires explicit CA/MSP, channel, peer, anchor-peer,
gossip, endorsement-policy and deployment configuration work.

------------------------------------------------------------------------

## 6. Application data flow and business processes

### 6.1 Common asset data model

Both asset classes should use one common asset envelope with
asset-specific detail records.

``` text
Asset
  assetId
  assetType                 // INVOICE | MUNICIPAL_BOND
  legalInstrumentType       // receivable | debt security | etc.
  issuerOrOriginatorId
  obligorId
  currentOwnerId
  faceValue
  currency
  issueDate
  dueDateOrMaturity
  verificationStatus        // PENDING | VERIFIED | DISPUTED | REJECTED
  pledgeStatus              // FREE | PLEDGED
  lifecycleStatus           // DRAFT | ACTIVE | SETTLED | REDEEMED | CANCELLED
  transferRestrictions
  documentReferences[]
  documentHashes[]
  createdAt
  updatedAt
```

Asset-specific records:

``` text
InvoiceDetails
  assetId
  invoiceNumber
  supplierId
  buyerId
  deliveryReference
  paymentTerms
  acknowledgementStatus
  disputeReason

BondDetails
  assetId
  issuerId
  projectReference
  totalUnits
  unitValue
  couponRate
  couponFrequency
  maturityDate
  distributionStatus

BondHolding
  assetId
  holderId
  units
  acquiredAt
  updatedAt

BondRecordDateSnapshot
  snapshotId
  assetId
  recordDate
  holderId
  eligibleUnits
  entitlementReference
  createdAt

Reservation
  reservationId
  assetId
  buyerOrHolderId
  unitsOrQuantity
  status
  expiresAt
  createdAt
```

For invoices, the common asset's `currentOwnerId` can identify the
single current receivable owner. For municipal bonds, ownership is
many-to-many: the authoritative ledger model must maintain one
`BondHolding` per `(assetId, holderId)` with the number of units held.
Transfers debit the seller's holding and credit the buyer's holding in
one chaincode transaction, while ensuring total outstanding holdings
never exceed `BondDetails.totalUnits`.

For coupon/interest entitlement processing, create an immutable
`BondRecordDateSnapshot` for each applicable record date. It captures
each holder and eligible unit balance as of that date, so later trades
do not change that record-date entitlement. Detailed payment execution
and personal/account data remain in authorized operational systems and
PostgreSQL.

The ledger should hold the shared authoritative fields and necessary
business attributes. PostgreSQL must also retain the durable application
transaction record, not only a read projection: create the business
transaction/workflow record before external side effects, then update it
as offers, approvals, payment events and ledger commits progress. Keep
PostgreSQL and Drunix aligned through transaction IDs, commit events,
idempotency keys, transactional-outbox processing and reconciliation
jobs. Do not assume a single ACID transaction spans PostgreSQL, Drunix
and an external bank.

**Marketplace search and Explore:** serve asset discovery, filtering,
sorting and pagination from PostgreSQL's indexed read projection, not
from Drunix SQL rich queries. For the SQL state-DB behavior described
for the current sample, do not assume rich queries provide general
multi-row search or reliable pagination: validate the exact behavior
against the pinned Drunix revision, and keep the application search path
in PostgreSQL regardless. Keep ledger-side reads deterministic and
key-based: use direct key reads and composite-key range scans for
bounded collections. For example, a due-date index can use a composite
key such as `due~20270214~assetId`. Update the PostgreSQL projection
from confirmed ledger events/transaction status and reconcile it
periodically.

### 6.2 Invoice financing flow

**Scenario:** SteelCo creates a ₹1 crore invoice for goods delivered to
Tata Motors with a 90-day payment term.

``` mermaid
sequenceDiagram
    actor SteelCo
    participant UI as Asset Marketplace
    participant API as Express
    participant DB as PostgreSQL / Object Storage
    participant Drunix as Drunix Gateway + Network
    actor Tata as Tata Motors
    actor CitiBuyer as Citi Buyer / Financier
    actor Bank as Other Bank / Financier
    actor CitiOps as Citi Operations

    SteelCo->>UI: Create invoice, upload evidence and request Citi purchase
    UI->>API: POST invoice + Citi purchase request
    API->>DB: Persist invoice, request and documents metadata in PostgreSQL
    API->>Drunix: CreateAsset / CreateInvoice
    Drunix-->>API: Transaction ID and commit status
    API-->>UI: Invoice registered / pending / committed
    Tata->>UI: Review invoice and acknowledge or dispute
    UI->>API: Acknowledge / Dispute
    API->>Drunix: Record acknowledgement / verification
    Drunix-->>API: Commit result
    API->>DB: Persist acknowledgement and ledger reference in PostgreSQL
    CitiBuyer->>UI: Review direct MSME request and invoice
    UI->>API: Due diligence and purchase decision
    API->>DB: Persist Citi review and purchase offer
    API-->>SteelCo: Citi purchase/discount offer
    SteelCo->>UI: Accept Citi offer
    UI->>API: Accept offer / create trade
    API->>DB: Persist accepted trade and settlement workflow
    API->>Drunix: Check eligibility and reserve, then assign receivable ownership to Citi
    Drunix-->>API: Ledger transaction ID and commit status
    API->>CitiOps: Initiate settlement workflow
    CitiOps-->>API: Funds hold/release status (integration or simulation)
    API->>Drunix: Record settlement / ownership update
    Drunix-->>API: Commit result
    API->>DB: Persist settlement, final status and ledger references
    API-->>UI: Purchase, settlement and ownership status

    Bank->>UI: Optionally browse other verified invoices
    UI->>API: Request financing / purchase
    API->>DB: Persist bank order and workflow
    API->>Drunix: Enforce duplicate-financing and transfer rules
```

**Detailed steps**

1.  SteelCo submits invoice details and supporting evidence through
    Asset Marketplace and selects the option to request a direct purchase
    from Citi.
2.  Express validates the request and immediately persists the invoice,
    purchase request, initial transaction record and document metadata in
    PostgreSQL; original documents are stored privately in object storage.
3.  The backend computes a document hash and submits the invoice asset
    creation transaction to Drunix. PostgreSQL stores the Drunix
    transaction ID and submission/commit status.
4.  After confirmed ledger commit, the invoice is shown as registered on
    the rail. Before commit, it remains pending.
5.  Tata Motors receives the invoice in its assigned queue and
    acknowledges or disputes it. The acknowledgement is a signed,
    attributable business action recorded on Drunix and its corresponding
    business event/status is persisted in PostgreSQL.
6.  Citi's authorized buyer/financier team receives the direct request.
    Citi reviews the invoice, obligor acknowledgement, supporting
    evidence, eligibility, risk and applicable limits. Citi may accept,
    decline or issue a purchase/discount offer to SteelCo.
7.  SteelCo accepts or rejects the offer. Acceptance creates a trade and
    settlement workflow in PostgreSQL before the ledger/payment steps
    proceed. The offer, decision, agreed purchase price/discount and
    related transaction references remain available in the application
    transaction history.
8.  For Citi's direct purchase, chaincode checks that the invoice exists,
    is active, has the required verification status, is not disputed,
    remains transferable and has no conflicting reservation or
    encumbrance. After settlement conditions are met, record an outright
    receivable assignment/ownership transfer from the MSME to Citi. Do
    not describe this purchase as a pledge.

    A pledge is a separate collateral transaction: it encumbers an asset
    to secure a distinct loan while ownership remains with the pledgor.
    Use `PledgeAsset` only for that separate loan/collateral flow, with
    its own lender, secured-obligation reference, amount, status and
    release conditions.
9.  Citi's operations workflow coordinates the payment leg. In a demo,
    this may be simulated. In production, it must connect to an
    authorized regulated payment/banking mechanism. Funds hold, release
    and settlement events are all persisted in PostgreSQL and reconciled
    against Drunix.
10. After the required settlement confirmation, the ledger records the
    resulting ownership/financing state and PostgreSQL records the
    completed trade, payment/settlement outcome, ledger transaction ID
    and final status. At maturity, payment collection and redemption are
    processed and recorded in both systems according to their respective
    responsibilities.

**Alternative financier path:** the same verified invoice may be exposed
to other eligible banks/financiers through the Asset Marketplace if the
MSME's request is not exclusive to Citi or Citi declines it. The
duplicate-financing check remains enforced on Drunix regardless of which
financier purchases the receivable.

**Duplicate-purchase / encumbrance rule:** ownership assignment and
reservation/encumbrance checks must be enforced in chaincode, not as a
separate query followed by an unrelated write. Reservations must include
`expiresAt`; a deterministic expiry process releases an unconsummated
reservation after expiry, and every purchase/transfer operation rejects
expired reservations. MVCC helps reject conflicting writes, but
chaincode must still enforce the business invariant.

A Citi outright purchase transfers/assigns the receivable to Citi.
`PledgeAsset` is reserved for a separate secured-loan use case and does
not itself transfer ownership.

### 6.3 Municipal bond issuance and distribution flow

``` mermaid
sequenceDiagram
    actor Issuer as Chennai Issuer
    participant UI as Asset Marketplace
    participant API as Express
    participant DB as PostgreSQL / Object Storage
    participant Drunix as Drunix Network
    actor Investor
    actor Citi as Citi Operations

    Issuer->>UI: Submit bond issuance
    UI->>API: Create issuance request
    API->>DB: Save documents and issuance workflow
    API->>Drunix: CreateBond / IssueAsset
    Drunix-->>API: Commit result
    API-->>UI: Bond issued / status
    Investor->>UI: Browse bond and purchase units
    UI->>API: Purchase request
    API->>API: Eligibility, KYC status and limits check
    API->>Drunix: Reserve/transfer eligible units
    Drunix-->>API: Ledger transaction status
    API->>Citi: Coordinate primary settlement
    Citi-->>API: Funds settlement status
    API->>Drunix: Record completed distribution/ownership
    Drunix-->>API: Commit result
    API-->>UI: Updated holdings and transaction receipt
```

**Detailed steps**

1.  Municipal issuer submits bond terms, legal references, project
    information and supporting documents.
2.  The backend stores documents privately and creates an issuance
    workflow.
3.  Required verification/legal approvals are completed by authorized
    accountable parties.
4.  Drunix records the bond issuance and its unit structure.
5.  Eligible investors browse the bond listing and request a purchase.
6.  The backend checks onboarding/KYC status, investor category, limits
    and transfer restrictions using the approved compliance source.
7.  Chaincode checks issuance status, available units, buyer eligibility
    reference and supply constraints, then records the
    reservation/transfer state.
8.  Citi coordinates the payment leg. On confirmed settlement, the final
    distribution/ownership record is committed.
9.  The investor's portfolio is updated from the confirmed ledger state.
10. Coupon servicing, secondary transfers and redemption use the same
    asset and ownership records.

### 6.4 Secondary-market sale and DvP flow

The application must treat the payment leg and asset-transfer leg as a
coordinated workflow, not as two unrelated successful API calls.

**Proposed state machine**

``` text
CREATED
  -> ELIGIBILITY_CHECKED
  -> RESERVED (expiresAt set)
  -> FUNDS_HOLD_PENDING
  -> FUNDS_HELD
  -> LEDGER_TRANSFER_PENDING
  -> COMPLETED

Failure paths:
  -> REJECTED
  -> FUNDS_HOLD_FAILED
  -> LEDGER_TRANSFER_FAILED
  -> COMPENSATION_PENDING
  -> EXPIRED
  -> CANCELLED
```

Every reservation/lock carries an explicit `expiresAt` timestamp.
A scheduled backend worker may trigger expiry processing, but the
chaincode transaction releasing the reservation must verify that expiry
has passed. A late payment or transfer cannot consume an expired
reservation; it must restart eligibility and reservation checks.

**Process**

1.  Seller lists an eligible, unencumbered asset/unit.
2.  Buyer submits an offer/order.
3.  Backend validates buyer eligibility and seller ownership.
4.  Chaincode validates the current owner, asset status, restrictions
    and absence of conflicting pledge/transfer; use a reservation/lock
    state if the design requires protection while payment is pending.
5.  Citi/payment integration places a hold on buyer funds.
6.  Once funds are confirmed held, the backend submits the
    ownership-transfer transaction.
7.  After ledger commit, the payment integration releases funds to the
    seller.
8.  Reconciliation verifies that the payment and ownership records
    agree.
9.  On failure, the orchestration workflow executes the defined
    compensation/release path and records the outcome.

**Critical accuracy note:** a normal database transaction cannot make an
external bank transfer and a Drunix ledger commit mathematically atomic
by itself. The prototype should label this as a DvP
orchestration/simulation unless a real payment rail or settlement
mechanism provides the required all-or-nothing guarantee. Use
idempotency keys, transaction locks/reservations, retries, timeouts,
compensation and reconciliation.

### 6.5 Citi custody and asset-servicing flow

1.  Read confirmed ownership/holding state from Drunix.
2.  Maintain custody-facing client and account mappings in the
    authorized operational system.
3.  Calculate entitlements from current holdings and instrument terms.
4.  Receive or simulate underlying payment collections.
5.  Match payment references to the relevant asset/claim.
6.  Calculate coupon, interest, fees, tax and redemption entitlements
    according to the approved instrument rules.
7.  Distribute through the authorized payment mechanism.
8.  Record servicing events and relevant ledger references.
9.  Reconcile operational records against ledger ownership and payment
    status.

### 6.6 Governance and oversight data flow

1.  Drunix network components publish operational status/metrics to
    monitoring infrastructure.
2.  Application services maintain organization, role and policy
    metadata.
3.  Governance administrators access permitted network/configuration
    operations through privileged backend endpoints.
4.  The ledger explorer reads ledger-backed asset and transaction data
    through approved query services.
5.  Regulators access read-only or explicitly scoped views and audit
    reports.
6.  Sensitive personal data is masked or excluded according to the
    observer's authorization.
7.  Administrative changes are logged with actor, organization,
    timestamp, reason and outcome.

------------------------------------------------------------------------

## 7. Smart-contract / chaincode design

### 7.1 Suggested chaincode organization

``` text
trusted-asset-chaincode/
  main.go
  models/
    asset.go
    invoice.go
    bond.go
    bond_holding.go
    bond_record_date_snapshot.go
    ownership.go
    pledge.go
    reservation.go
    settlement.go
  contracts/
    asset_contract.go
    invoice_contract.go
    bond_contract.go
    ownership_contract.go
    settlement_contract.go
    collateral_contract.go
  policies/
    README.md
```

This is a proposed project structure, not an existing Drunix API layout.
Confirm the chaincode packaging and contract conventions against the
checked-out Drunix sample. There is deliberately no general-purpose
`GetAssetsByType` rich-query chaincode function: Explore/search is served
from PostgreSQL. Ledger collection access uses direct keys and
composite-key range scans, with deterministic bounded results.

### 7.2 Initial transaction functions

  -----------------------------------------------------------------------
  Function                            Purpose
  ----------------------------------- -----------------------------------
  `CreateAsset`                       Create the common asset record

  `ReadAsset`                         Read one asset

  `GetBondHoldings`                   Read holder/unit balances for a bond

  `AcknowledgeInvoice`                Record obligor acknowledgement

  `DisputeInvoice`                    Record dispute and reason reference

  `VerifyAsset`                       Record authorized verification
                                      result

  `IssueBond`                         Issue a bond and define total
                                      units/terms

  `ReserveUnits`                      Reserve available units for a
                                      purchase workflow

  `ReleaseReservation`                Release a reservation on
                                      failure/timeout

  `TransferBondUnits`                  Atomically debit seller units and
                                       credit buyer units

  `CreateBondRecordDateSnapshot`      Freeze eligible holder/unit
                                       balances for a record date

  `PledgeAsset`                       Atomically verify eligibility and
                                      pledge an asset

  `ReleasePledge`                     Release an eligible pledge

  `TransferOwnership`                 Transfer ownership after required
                                      preconditions

  `RecordSettlement`                  Record a settlement
                                      outcome/reference

  `RecordCouponPayment`               Record a servicing/coupon event

  `RedeemAsset`                       Mark a matured/paid claim as
                                      redeemed

  `GetOwnershipHistory`               Return ownership history

  `GetAssetStatus`                    Return lifecycle/encumbrance status
  -----------------------------------------------------------------------

### 7.3 Rules that must be enforced in chaincode

-   Asset IDs must be unique.
-   Only an authorized issuer/originator can create the relevant asset
    type.
-   Only the authorized obligor/verifier can attest to the relevant
    real-world fact.
-   A disputed or unverified invoice cannot be financed if the business
    policy requires verified status.
-   An already pledged invoice cannot be pledged again.
-   A transfer requires the seller to be the current owner or authorized
    transferor.
-   The asset must be active and transferable.
-   The buyer must satisfy eligibility restrictions through a trusted,
    authorized attestation/reference.
-   Bond unit supply cannot be exceeded.
-   Bond holdings are maintained per `(assetId, holderId)`; a transfer
    atomically debits the seller and credits the buyer.
-   Total active bond holdings cannot exceed issued `totalUnits`.
-   A record-date snapshot is immutable once created and records each
    holder's eligible units for that date.
-   Reservations carry `expiresAt`; expired reservations cannot be used
    and must be released through a deterministic expiry transaction.
-   A redeemed/retired asset cannot be transferred or pledged.
-   Every lifecycle transition must record actor organization,
    transaction ID/reference and timestamp.
-   Repeated requests must be safe against duplicate processing.

### 7.4 Endorsement-policy design

Endorsement policies must match the **two-peer-organization demo
topology** defined in Section 5.5, not the list of application roles.
Confirm exact policy syntax and available principals against the
deployed channel configuration.

Illustrative policy direction:

-   Invoice creation: `MarketParticipantMSP` endorsement; chaincode
    verifies trusted `role=ORIGINATOR`.
-   Invoice acknowledgement: `MarketParticipantMSP` endorsement;
    chaincode verifies `role=OBLIGOR` and the authorized obligor's
    relationship to the invoice.
-   Verification: endorsement by the configured accountable
    organization; chaincode verifies trusted `role=VERIFIER`. If an
    independent third-party verifier is required, a role attribute
    alone does not provide organizational independence; production
    topology must enroll that verifier as a separate organization or
    use an explicitly governed attestation process.
-   Bond issuance: `MarketParticipantMSP` endorsement; chaincode
    verifies `role=MUNICIPAL_ISSUER` and issuance permissions.
-   Public investor purchase/transfer: check the participant's
    signature/authorization and trusted investor/holder attributes,
    then enforce unit balances in chaincode.
-   Citi purchase, settlement and custody actions: `CitiMSP`
    endorsement where Citi is the accountable actor; chaincode
    verifies the relevant Citi operator role.
-   Pledge/collateral: require applicable asset-owner and lender
    authorization under the configured two-MSP policy; chaincode
    enforces that a pledge secures a separate obligation.
-   Network configuration: restrict to configured network/orderer
    administration identities, outside ordinary marketplace roles.

Certificate attributes authorize business roles within an enrolled MSP;
they do not create new MSPs or provide the same organizational
independence as a separate peer organization. If a requirement needs
independent endorsement from a third organization, expand the Fabric
topology before production rather than simulating independence with a
role attribute.

These are proposed policy rules, not pre-existing policies guaranteed
by Drunix. Implement and test the actual policy syntax, certificate
attributes and identities supported by the deployed network.

------------------------------------------------------------------------

## 8. Data placement: what belongs where

  -----------------------------------------------------------------------
  Data                    Application DB / Object Drunix ledger
                          Storage                 
  ----------------------- ----------------------- -----------------------
  User profile and login  Yes                     No
  settings                                        

  App roles and UI        Yes                     Only where a network
  preferences                                     policy/organization
                                                  fact must be recorded

  Invoice/bond business   Searchable projection   Authoritative shared
  details                 and non-sensitive       asset fields needed for
                          metadata                lifecycle enforcement

  Original invoice/legal  Private object storage  No raw document; store
  documents                                       reference/hash where
                                                  appropriate

  KYC documents and       Protected compliance    Do not store raw PII;
  personal identity data  system / private        use minimal
                          storage                 eligibility/status
                                                  attestations or
                                                  references

  Bank account numbers    Authorized banking      No
  and credentials         systems only            

  Ownership and pledge    Durable app-side        Yes, authoritative
  state                   transaction/holding     shared state
                          records and projections

  Transaction lifecycle   Full business           Yes, ledger-backed
  and provenance          transaction records,    events/state
                          workflow events, status
                          history and ledger refs

  Notifications           Yes                     No

  Operational dashboards  Yes, derived from       Not a dashboard store
  and aggregates          ledger/app/network      
                          metrics                 

  Network configuration   Admin records and audit Ledger/network policy
  and governance          projection              as applicable
  transactions                                    
  -----------------------------------------------------------------------

**Privacy rule:** a hash is not automatically anonymous. Avoid
publishing hashes or references that enable correlation of sensitive
documents or personal records. Apply access control, encryption,
retention and data-minimization policies.

------------------------------------------------------------------------

## 9. Application database: initial logical entities

A practical PostgreSQL schema can begin with:

``` text
users
organizations
memberships
roles
permissions
role_permissions
user_role_assignments
assets
invoice_details
bond_details
bond_holdings_projection
bond_record_date_snapshots
asset_documents
verification_cases
verification_events
marketplace_listings
orders
trade_transactions
invoice_purchase_requests
invoice_purchase_offers
settlement_workflows
settlement_events
business_transactions
business_transaction_events
custody_accounts
custody_positions
pledges
servicing_schedules
servicing_events
compliance_profiles
eligibility_attestations
ledger_transactions
notifications
audit_events
```

### 9.1 Ledger transaction tracking table

Every business operation must first have a durable PostgreSQL
transaction/workflow record. Store enough information to reconcile each
application transaction with Drunix; this table tracks the ledger leg and
must link back to the corresponding business transaction:

``` text
ledger_transactions
  id
  business_transaction_id
  business_reference
  asset_id
  transaction_function
  channel_id
  chaincode_name
  ledger_transaction_id
  submitting_org
  submitted_by_user_id
  submission_status
  commit_status
  validation_code
  submitted_at
  committed_at
  error_code
  error_message
  idempotency_key
```

In addition, `business_transactions` should store the application-side
record for every invoice request, offer, accepted/rejected purchase,
marketplace order, trade, settlement, servicing and other financial
operation. `business_transaction_events` should retain an append-only
status/event history (actor, action, timestamp, amount/currency where
relevant, and references). Link each business transaction to one or more
`ledger_transactions` rows and the applicable payment/bank references.

Do not treat a row in `assets` as proof that a ledger transaction
committed. The app should clearly distinguish `DRAFT`, `SUBMITTED`,
`PENDING_COMMIT`, `COMMITTED` and `FAILED/INVALID` states where
applicable. A business transaction remains in PostgreSQL even if its
ledger submission fails, so the failure, retry or compensation can be
audited and recovered.

------------------------------------------------------------------------

## 10. Backend module structure

``` text
backend/src/
  app.ts
  server.ts
  routes/
    auth.routes.ts
    assets.routes.ts
    invoices.routes.ts
    bonds.routes.ts
    marketplace.routes.ts
    transactions.routes.ts
    settlements.routes.ts
    operations.routes.ts
    governance.routes.ts
  controllers/
  services/
  repositories/
  middleware/
    authentication.ts
    authorization.ts
    error-handler.ts
  validators/
  integrations/
    drunix/
      gateway.ts
      identity.ts
      contract.ts
      transaction-tracker.ts
      events.ts
      types.ts
  prisma/
```

### 10.1 API surface (initial proposal)

**Authentication and profile** - `GET /api/me` -
`GET /api/me/workspaces` - `GET /api/me/permissions`

**Assets** - `POST /api/assets` - `GET /api/assets` -
`GET /api/assets/:assetId` - `GET /api/assets/:assetId/history` -
`POST /api/assets/:assetId/documents`

**Invoices** - `POST /api/invoices` -
`POST /api/invoices/:id/acknowledge` -
`POST /api/invoices/:id/dispute` - `POST /api/invoices/:id/verify`

**Bonds** - `POST /api/bonds` - `POST /api/bonds/:id/issue` -
`GET /api/bonds/:id/units`

**Marketplace** - `GET /api/marketplace/listings` -
`POST /api/listings` - `POST /api/listings/:id/orders` -
`POST /api/listings/:id/cancel`

**Trading / settlement** - `GET /api/transactions` -
`GET /api/transactions/:id` - `GET /api/settlements` -
`POST /api/settlements/:id/confirm-funds` -
`POST /api/settlements/:id/cancel`

**Citi operations** - `GET /api/operations/verification` -
`GET /api/operations/settlements` - `GET /api/operations/custody` -
`GET /api/operations/servicing` - `GET /api/operations/reconciliation`

**Governance** - `GET /api/governance/network` -
`GET /api/governance/organizations` -
`GET /api/governance/transactions` - `GET /api/governance/audit` -
`GET /api/governance/compliance`

These are proposed application REST routes, not Drunix-provided
endpoints. Protect every route with authentication, role/permission
checks, organization scope checks and resource-level authorization.

------------------------------------------------------------------------

## 11. Frontend structure

``` text
frontend/
  src/
    app/
      App.tsx
      router.tsx
      providers/
    layouts/
      AuthLayout.tsx
      WorkspaceLayout.tsx
    pages/
      auth/
        LoginPage.tsx
      marketplace/
        OverviewPage.tsx
        ExplorePage.tsx
        AssetDetailsPage.tsx
        OriginatePage.tsx
        BuyPage.tsx
        SellPage.tsx
        PortfolioPage.tsx
        TransactionsPage.tsx
      operations/
        OverviewPage.tsx
        VerificationPage.tsx
        SettlementPage.tsx
        CustodyPage.tsx
        ServicingPage.tsx
        CollateralPage.tsx
        ReconciliationPage.tsx
      governance/
        OverviewPage.tsx
        NetworkPage.tsx
        OrganizationsPage.tsx
        LedgerExplorerPage.tsx
        CompliancePage.tsx
        AuditPage.tsx
    components/
      ui/
      navigation/
      data-display/
      forms/
    features/
      auth/
      marketplace/
      operations/
      governance/
    services/
      api-client.ts
      auth-client.ts
    hooks/
    types/
    utils/
    main.tsx
  index.html
  vite.config.ts
  package.json
```

### 11.1 Navigation behavior

After login:

1.  Read the authenticated user profile and assigned organization
    memberships.
2.  Retrieve allowed workspaces and permissions from the backend.
3.  Route to the user's configured default workspace.
4.  Render only authorized navigation items and actions.
5.  On every API call, the backend independently rechecks permission and
    data scope.

A user may have multiple roles. If they have access to more than one
workspace, provide a workspace switcher. Do not assume one person can
only ever have one role.

------------------------------------------------------------------------

## 12. Security, privacy and operational controls

-   Use OIDC-based authentication and short-lived access tokens.
-   Enforce RBAC and organization/resource-level authorization in
    Express.
-   Keep Drunix signing identities and private keys server-side.
-   Use TLS/mTLS as required by the network configuration.
-   Store documents in private object storage with short-lived signed
    access URLs.
-   Encrypt sensitive data at rest and in transit.
-   Never store raw KYC documents, personal identity details, bank
    credentials or account numbers in shared ledger state.
-   Use private data collections/transient handling only where supported
    and configured; do not assume transient storage alone provides
    complete privacy governance.
-   Apply rate limits, request validation, idempotency keys and audit
    logging.
-   Use append-only application audit events for user-facing actions,
    while treating Drunix as the ledger source for committed shared
    state.
-   Add reconciliation jobs for ledger/application/payment mismatches.
-   Separate developer, test, staging and production identities and
    certificates.
-   Restrict governance endpoints to privileged roles and require
    additional approval for high-impact network changes.

------------------------------------------------------------------------

## 13. Implementation roadmap

Build in vertical slices. First prove the network and a single asset
lifecycle; then add the second asset class and operational workflows.

### Phase 0 --- Repository and environment validation

**Tasks** - Clone and inspect the current Drunix repository and its
exact branch/version. - Read the architecture document and test-network
README from the checked-out revision. - Build the documented
binaries/prerequisites. - Start the provided test network and create a
channel. - Deploy and invoke the supplied asset-transfer sample. - Run
the TypeScript Gateway and REST examples. - Record actual ports,
certificates, MSP IDs, chaincode names, network topology and environment
variables. - Freeze the initial topology as the two peer organizations
provided by the test-network template (`CitiMSP` and
`MarketParticipantMSP`), and document the configured ordering-service
organization separately. - Define trusted certificate attributes for
originator, obligor, verifier, bank, municipal issuer, public investor,
Citi operations and regulator roles. - Document any role that would
require an additional real peer organization.

**Exit criteria** - Drunix test network starts reliably. - Sample
chaincode can be queried and invoked. - Gateway client connects and
receives transaction commit status. - The actual two-peer-org MSP
topology and orderer organization are recorded and approved. - The
role-to-certificate-attribute mapping and endorsement-policy approach
are documented and tested against sample identities. - Any role
requiring independent organizational endorsement is flagged for a
topology expansion decision before production. - A repeatable local
setup guide exists.

### Phase 1 --- Application foundation and RBAC

**Tasks** - Create React + Vite + TypeScript frontend and Node.js + Express + TypeScript backend. - Set up React Router and shared workspace layouts. - Configure
PostgreSQL and Prisma. - Add OIDC login and user/organization/membership
tables. - Implement authorization middleware and permission-checking service functions. - Build the shared
application shell and exactly three workspaces. - Add demo users for
originator, obligor, bank, issuer, investor, Citi operations, NPCI
administrator and regulator. - Add role-specific navigation and a
workspace switcher for multi-role users.

**Exit criteria** - One login flow works. - Users land in the correct
workspace. - Unauthorized UI actions are hidden and unauthorized API
requests are rejected. - Regulator is read-only by default.

### Phase 2 --- Drunix adapter and common asset contract

**Tasks** - Create the dedicated Drunix integration/adapter layer in Express. - Configure long-lived
Gateway connections and organization identities. - Deploy a custom
common asset chaincode. - Implement `CreateAsset`, `ReadAsset`,
`GetAssetStatus` and `GetOwnershipHistory`. - Track transaction IDs and
commit status in PostgreSQL. - Add application read projections and
reconciliation. - Use key-based reads and composite-key range scans for
ledger-side collection access; serve Explore/search, filtering and
pagination from PostgreSQL projections. - Add integration tests for
valid, invalid and concurrent transactions.

**Exit criteria** - A user action creates an asset through the backend
and Drunix. - The UI differentiates submitted, pending, committed and
failed states. - The application never writes directly to the Drunix
state database.

### Phase 3 --- Invoice financing vertical slice

**Tasks** - Build invoice origination and private document upload. -
Store document hash/reference. - Build obligor acknowledgement and
dispute actions. - Add verification state transitions. - Add
bank/financier marketplace filters. - Implement outright receivable assignment/ownership transfer for
Citi's direct invoice-purchase flow. - Implement a separate
pledge/duplicate-encumbrance path only for secured lending. - Add
reservation expiry and deterministic release. - Add financing workflow
and demo settlement simulation.

**Exit criteria** - SteelCo can create an invoice. - Tata Motors can
acknowledge or dispute it. - A bank can finance a verified invoice
once. - A second pledge attempt is rejected by chaincode. - All status
transitions are traceable.

### Phase 4 --- Municipal bond vertical slice

**Tasks** - Build bond creation and issuance workflow. - Add unit supply
and unit-value rules. - Implement ledger-backed `(assetId, holderId,
units)` holdings. - Build investor eligibility gate (demo
attestation initially). - Add primary distribution and investor
portfolio. - Add secondary listing and purchase workflow. - Add atomic
bond-unit transfers, reservation expiry and record-date holdings
snapshots.

**Exit criteria** - Issuer can create and issue a bond. - Investors can
purchase units within supply limits. - Ownership is reflected in the
ledger and portfolio projection. - Ineligible or over-supply purchases
are rejected.

### Phase 5 --- Citi operations workspace

**Tasks** - Build verification queue and operational review. - Build
settlement/DvP workflow state machine. - Add funds-hold/release
simulation and failure paths. - Add custody holdings and statements. -
Add coupon, payment and redemption servicing. - Add collateral
pledge/release and reconciliation. - Add exception handling and
operational audit.

**Exit criteria** - Citi operators can trace a transaction from
initiation to final state. - Payment simulation and ledger transfer are
not represented as one atomic operation unless technically guaranteed. -
Failed workflows can be recovered/reconciled without duplicate
processing.

### Phase 6 --- Governance and regulatory workspace

**Tasks** - Build network and organization overview. - Add role-scoped
organization/policy administration. - Build ledger explorer and
transaction trace. - Add compliance status and exception monitoring. -
Add regulator read-only views. - Add audit exports and system metrics. -
Protect high-impact administrative operations.

**Exit criteria** - NPCI admin can view/manage only authorized network
functions. - Regulator can inspect permitted ledger/audit data without
mutation access. - All administrative actions are attributable and
audited.

### Phase 7 --- Hardening and final demonstration

**Tasks** - End-to-end tests for invoice and bond flows. - Concurrent
pledge and unit-supply tests. - Invalid endorsement and MVCC conflict
tests. - Retry, timeout, idempotency and compensation tests. - Security
review of role and organization boundaries. - Backup/restore and network
restart tests. - Load test read and write paths. - Prepare seeded demo
data and a scripted walkthrough.

**Exit criteria** - Both asset classes complete their intended lifecycle
in the demo. - The three workspaces tell one consistent end-to-end
story. - Ledger, application and payment simulation states can be
reconciled. - Known limitations are documented honestly.

------------------------------------------------------------------------

## 14. Suggested demonstration journey

A compact demo can show the full rail without navigating through dozens
of unrelated screens:

### Demo A --- Invoice financing

1.  Log in as SteelCo in Asset Marketplace.
2.  Create a ₹1 crore invoice, upload delivery evidence and submit a
    direct purchase request to Citi.
3.  Log in as Tata Motors and acknowledge or dispute the invoice.
4.  Log in as Citi's authorized buyer/financier and review the request,
    perform due diligence and issue a purchase/discount offer.
5.  Log in as SteelCo, accept the offer and initiate the purchase
    settlement workflow.
6.  Show the Citi payment/settlement process and the resulting invoice
    assignment/ownership state.
7.  Optionally show the invoice to another bank if Citi declines or the
    request is non-exclusive; demonstrate that a second financing/pledge
    attempt is rejected by chaincode.
8.  Open PostgreSQL-backed transaction history and Citi Operations to
    show the persisted request, offer, accepted trade, settlement events
    and ledger transaction references/status.
9.  Open Governance and show the corresponding ledger transaction and
    ownership/pledge history.

### Demo B --- Municipal bond

1.  Log in as Chennai issuer and submit a bond.
2.  Show the issued bond and unit supply in Asset Marketplace.
3.  Log in as Investor A and purchase units.
4.  Log in as Investor B and purchase/resell through the secondary
    market.
5.  Show the settlement workflow in Citi Operations.
6.  Show updated ownership, custody position and transaction history.
7.  Log in as regulator and inspect the read-only audit trail.

### Demo C --- Oversight

1.  Log in as NPCI administrator and show network/organization health.
2.  Open a transaction in the ledger explorer.
3.  Log in as regulator and show the same permitted transaction evidence
    in read-only mode.
4.  Demonstrate that the regulator cannot alter the transaction or
    network configuration.

------------------------------------------------------------------------

## 15. Key design decisions to freeze

  -----------------------------------------------------------------------
  Decision                            Final direction
  ----------------------------------- -----------------------------------
  Number of applications              One

  Main workspaces                     Three: Asset Marketplace, Citi
                                      Banking Operations, Governance &
                                      Regulatory Oversight

  Asset model                         One common asset envelope with
                                      invoice/bond extensions

  Frontend-to-ledger access           Never direct; backend-only

  Backend                             Express

  Frontend                            React + Vite + TypeScript

  App database                        PostgreSQL

  Ledger framework                    Drunix

  Chaincode                           Go initially, subject to sample
                                      compatibility

  Ledger state DB                     Use the Drunix deployment's
                                      configured supported state DB;
                                      sample architecture documents
                                      YugabyteDB

  Identity                            OIDC user identity plus
                                      server-controlled two-peer-org MSP
                                      signing identity; business roles
                                      are trusted certificate attributes

  Payment integration                 Simulated initially; real
                                      integration only with authorized
                                      banking/payment rails

  DvP                                 Orchestrated workflow for
                                      prototype; do not claim atomicity
                                      without an actual atomic settlement
                                      mechanism

  Privacy                             Sensitive documents and PII
                                      off-ledger; minimal
                                      references/hashes/attestations
                                      on-ledger

  Governance                          NPCI admin and regulator observer
                                      share workspace but have different
                                      permissions
  -----------------------------------------------------------------------

------------------------------------------------------------------------

## 16. Risks and important implementation cautions

1.  **Drunix version/configuration drift:** sample commands, ports, SDK
    versions and network topology may change. Verify everything against
    the exact checked-out repository revision before coding integration
    assumptions.
2.  **Gateway SDK compatibility:** use the exact package/API versions
    shown in the Drunix TypeScript sample. Treat pseudocode in this
    document as an integration pattern, not copy-paste-ready code.
3.  **Identity mapping:** app roles do not automatically equal MSP
    identities. Maintain an explicit, auditable mapping from
    authenticated organization membership to permitted signing identity.
4.  **External settlement:** a ledger commit and a bank payment are
    separate operations unless a coordinated settlement mechanism
    guarantees otherwise.
5.  **Real-world verification:** chaincode can enforce who may attest
    and preserve the attestation, but cannot independently prove
    physical delivery or project completion.
6.  **Legal and regulatory requirements:** invoices/receivables and
    municipal bonds remain governed by their applicable legal
    instruments and regulatory regimes. A prototype does not establish
    legal permission to issue, fractionalize, distribute or trade
    securities.
7.  **Privacy:** do not put raw KYC, personal data, bank details or
    confidential documents on a shared ledger.
8.  **Concurrency:** test two banks trying to pledge the same invoice
    and two investors trying to buy the final available bond units at
    the same time.
9.  **Application/ledger consistency:** use transaction IDs, commit
    listeners, idempotency and reconciliation rather than assuming the
    app database and ledger update in one database transaction.
10. **Operational recovery:** define how pending, invalid, timed-out and
    partially completed settlement workflows are resumed or compensated.

------------------------------------------------------------------------

## 17. Source basis and further reading

### Project specification

-   `trusted_asset_settlement_rail_complete.md` --- the project's master
    reference document. This blueprint follows its two running examples
    (SteelCo/Tata Motors invoice and Chennai municipal bond), common
    asset lifecycle, Citi's settlement/custody/servicing role, NPCI's
    neutral infrastructure/governance role and the stated limitations
    around verification, regulation and DvP.

### Drunix official sources

-   Drunix repository: https://github.com/npci/drunix
-   Drunix architecture:
    https://github.com/npci/drunix/blob/main/docs/drunix-arch.md
-   Drunix test network:
    https://github.com/npci/drunix/tree/main/drunix-network/test-network
-   Drunix asset-transfer sample:
    https://github.com/npci/drunix/tree/main/drunix-network/asset-transfer-basic
-   TypeScript REST API sample:
    https://github.com/npci/drunix/tree/main/drunix-network/asset-transfer-basic/rest-api-typescript
-   TypeScript Gateway sample:
    https://github.com/npci/drunix/tree/main/drunix-network/asset-transfer-basic/application-gateway-typescript

### Reading notes

-   The architecture description of Lite Peer, Committing Peer,
    Validation Service, KeyDB, YugabyteDB and the endorsement →
    submission → ordering → validation → commit sequence is based on the
    official Drunix architecture document.
-   The exact application modules, REST routes, database tables,
    chaincode functions, demo organizations and implementation phases in
    this blueprint are proposed design decisions for this project. They
    are not asserted to be pre-existing Drunix APIs or NPCI production
    standards.
-   Before implementation, pin the repository commit and record the
    exact network configuration and SDK versions used by the team.

------------------------------------------------------------------------

## 18. Final architecture in one sentence

**One RBAC-controlled application provides an Asset Marketplace for
origination and trading, including direct MSME invoice purchase requests
to Citi and Citi's authorized ability to assess and buy/finance eligible
receivables; a Citi Banking Operations workspace for verification
coordination, settlement, custody and servicing; and a Governance &
Regulatory Oversight workspace for network administration and audit. A
Node.js + Express backend mediates every operation, durably records all
business transactions and workflow events in PostgreSQL, and invokes
Drunix through authorized organization identities. PostgreSQL retains the
application transaction record and Drunix transaction references, while
Drunix records and enforces the shared asset lifecycle and ownership
rules across participating organizations.**
