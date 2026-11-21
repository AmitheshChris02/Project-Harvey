# Chaincode Build Plan and Architecture Corrections (Drunix facts applied)

19 Nov 2026. Based on the Drunix investigation report (public main branch, no pinned checkout) applied to Blueprint v0.1 and the UML set. Section 1 says what changed. Section 2 says exactly which UML file to edit. Section 3 is the chaincode plan. Section 4 is the Node hardening checklist.

---

## 1. What the Drunix facts changed

| # | Finding | Impact | Decision |
| --- | --- | --- | --- |
| 1 | No pinned checkout was inspected | Report reflects public main, not our commit | Pin tag v1.0.0 (release page lists commit 3fb2b13). After checkout run `git rev-parse HEAD` and `git describe --tags`, write both into `infra/drunix/PINNED_COMMIT.md` |
| 2 | Compose file requests images `npcioss/drunix-*:1.0.0`, but `make docker` builds `ARCH-1.0.0-snapshot-SHA` tags | Network will not start with freshly built images | Try `docker pull` of the :1.0.0 images first. If not published, build with `make docker` and retag each image (peer, orderer, vscc, ccenv, tools, baseos) to :1.0.0 |
| 3 | Prereq scripts require Docker version 28 or lower | A newer Docker in WSL fails the check | Run `docker version` first. Install Docker Engine 28.x (or Docker Desktop with engine 28) |
| 4 | Sample chaincode uses go 1.23.0, fabric-contract-api-go/v2 v2.2.0, fabric-chaincode-go/v2 v2.0.0, fabric-protos-go-apiv2 v0.3.4 | Fixes our dependency set | Copy these exact versions into our go.mod. Do not use a newer Go directive |
| 5 | `deployCC` flags: -c, -ccn, -ccp, -ccl, -ccv, -ccs (default auto), -ccep, -cci, -cccg. Languages: go, java, javascript, typescript. Also `deployCCAAS` | Confirms the deploy path. No sample of per-function or key-level endorsement | One chaincode-wide policy: AND of Org1MSP.member and Org2MSP.member. Record as a demo simplification |
| 6 | CA mode exists (`up -ca`), but only plain users are registered. Custom attributes and ClientIdentity usage were not found | Desk and role separation cannot depend on certificate attributes yet | Registry-first identity on the ledger (see 3.3). Certificate attributes become an optional upgrade after the spike |
| 7 | Yugabyte (sqldb) rich query support not found | JSON selector queries are unsafe | No GetQueryResult anywhere. Only key reads and partial composite-key scans. Drop GetAssetHistory from the required catalog; history comes from our AuditEvent table |
| 8 | Lite Peer has no local ledger. Sample connects to LP (localhost:7051). LP forwards commit-status requests to the CP. No event or replay sample | Event streaming may need the CP (7061) and is unproven | Projections are driven by the submit result and commit status, not by the event stream. Event listener becomes optional |
| 9 | Gateway sample: Node 20 or later, @hyperledger/fabric-gateway ^1.10.0, @grpc/grpc-js ^1.14.0, TypeScript \~5.4. Flow is submitAsync, getResult, getStatus (status.successful, status.code) | Confirms our tracker design | Copy the sample connection pattern |
| 10 | No Windows or WSL2 guidance. Bash 4 required | Setup risk | Linux filesystem inside WSL2. Check script permissions and line endings if scripts fail |

Network facts to use in config: orgs Org1MSP and Org2MSP. Org1 LP `lp1.org1` host port 7051, CP `cp.org1` 7061, VSCC `vs1.org1` 7071. Org2 LP `lp1.org2` 9051, CP `cp.org2` 9061, VSCC `vs1.org2` 9071. Orderer `orderer.example.com` 7050 (admin 7053). Yugabyte containers `yugabyte-org1` and `yugabyte-org2`. KeyDB containers `hlf_keydb_org1msp` and `hlf_keydb_org2msp`. Peer host alias for TLS: `peer0.org1.example.com`. Bring-up: `./network.sh up createChannel -c mychannel -s yugabyte`, add `-ca` for CA mode. Teardown: `./network.sh down`, which is destructive.

---

## 2. UML edits: which file, what to change

| File | Edit |
| --- | --- |
| `01_system_context.puml` | In the Drunix node, replace the two components ORG1 and ORG2 with six: per org LP, CP and VSCC, labelled with container name and port (lp1.org1 :7051, cp.org1 :7061, vs1.org1 :7071, lp1.org2 :9051, cp.org2 :9061, vs1.org2 :9071). Point the `GW -->` arrow at the Org1 LP only. Add `orderer.example.com :7050` to the orderer label. Relabel the databases as two Yugabyte instances and two KeyDB instances. Rename the dotted arrow `GW ..> WORK : commit events` to `commit results (events optional)`. Add a note: Docker Engine 28 or lower |
| `02_class_domain_identity_assets.puml` | In `SigningIdentity` add fields `enrollmentId : string`, `clientId : string` (ledger client identity ID) and `registeredOnLedger : bool` |
| `08_class_drunix_integration.puml` | (a) `DrunixConfig`: add `peerHostAlias`, `peerEndpoint (LP, localhost:7051)`, `eventPeerEndpoint (CP, optional)`. (b) Mark `EventListener` with the stereotype `<<optional>>`. (c) Add class `ResultProjector` with `applyResult(txResult)` and the arrow `TransactionTracker --> ResultProjector`. (d) `ContractClient` methods become `evaluate`, `submitAsync`, `getResult`, `getCommitStatus`. (e) Delete `getAssetHistory` from `QueryContract`. (f) Add `IdentityContract` with `bootstrapGovernance`, `registerIdentity`, `suspendIdentity`, and an arrow from `DrunixLedgerAdapter`. (g) Note on `GatewayPool`: contracts are obtained as getContract(chaincodeName, contractName) |
| `09_class_chaincode.puml` | (a) In package authz replace `Identity` and `Policy` with interface `IdentityProvider` (mspId, clientId, roles, desks), class `RegistryIdentityProvider`, class `CertAttrIdentityProvider` marked optional, and ledger object `IdentityRecord` (mspId, clientId, roles, desks, status). Keep `Policy`. (b) Add a `Guard` class in authz: idempotency, identity, halt, state checks in that order. (c) In package contract add `IdentityContract` (BootstrapGovernance, RegisterIdentity, SuspendIdentity) and `ApprovalContract` (Approve). (d) Delete `GetAssetHistory`. (e) Add class `WriteResult` (assetId, newState, version, keysChanged, txTimestamp) returned by every write. (f) Note on `Events`: one event envelope per transaction, carrying a list of sub-events |
| `20_seq_registration_admission.puml` | Replace the single CA step with two: `SVC -> CA : fabric-ca-client register + enroll (infra script)` then `SVC -> GW : registerIdentity(clientId, mspId, roles, desks)` followed by `GW -> CC : RegisterIdentity` |
| `30_seq_ledger_tx_lifecycle.puml` | After the valid-commit branch, replace `CP --> EVT : chaincode event` with `GW -> SVC : result payload (getResult)` and `SVC -> DB : projection from result`. Add a message `GW -> LP : commit status (LP forwards to CP)`. Mark the event listener note as optional. Remove the line `EVT -> SVC : advance workflow` and have the tracker advance the workflow |
| `31_seq_dispute_halt_reconcile.puml` | Change `RS -> GW : readAsset(each) / getAssetHistory` to `RS -> GW : readAsset(each)` |
| `04_class_domain_servicing_controls.puml` | `EventCheckpoint` stays but add the note `used only if the optional event listener is enabled` |

No change needed to 03, 05, 06, 07, 10 to 16, 21 to 29, 40 to 42.

Blueprint sections to update: 2.7 (registry-first identity), 2.8 (image pull or retag, Docker 28, binaries step), 3.4 (add `IDENT` and `APPR` keys), 3.9 (drop GetAssetHistory, add IdentityContract and Approve), 3.10 (single AND policy), 4.5 (events.ts optional, ResultProjector).

---

## 3. Chaincode build plan

### 3.1 Honest scope

The full catalog is about 45 functions plus tests. Finishing everything tonight is not realistic without cutting quality. The plan below delivers a walking skeleton tonight (tiers 1) and the rest tomorrow. The tiers are cut so that every night-one function is part of the pitch's core path: SteelCo invoice to Citi (Mode B) and a public fractional offering, both settled by DvP.

| Tier | Scope | Target |
| --- | --- | --- |
| 1 | Identity, approvals, definitions, participants, asset and verification, valuation anchor, split, offering open, reserve, close, funds-hold, transfer, settlement record, reads | Tonight |
| 2 | Secondary trade reservations, pledge, halt, dispute and revoke, maturity, snapshot, payer funding, entitlements, payout status, redeem | Tomorrow |
| 3 | Auction and syndicate allocation rules, cancel and expiry batches, reference-value hooks, hardening | After tier 2 |

### 3.2 Module setup

```
chaincode/trusted-asset/
  go.mod            module trustedasset, go 1.23.0, contract-api-go/v2 v2.2.0,
                    chaincode-go/v2 v2.0.0, protos-go-apiv2 v0.3.4 (copy from the sample)
  main.go           registers the named contracts
  model/ keys/ authz/ engine/ contract/ events/ tests/
```

Rules: no third-party libraries beyond the sample's. Run `go mod vendor` before `deployCC` if the script needs it (spike will show). Contracts are registered as separate named contracts, so the backend calls `getContract(chaincodeName, contractName)`. Contract names: IdentityContract, ApprovalContract, GovernanceContract, AssetContract, ValuationContract, OfferingContract, SettlementContract, PledgeContract, ServicingContract, QueryContract.

### 3.3 Identity decision: registry first

Certificate attributes are not demonstrated in the repo, so desk and role separation must not depend on them.

1. Every identity is enrolled through fabric-ca (use `up -ca`). Our own `infra/drunix/identities.sh` calls fabric-ca-client the same way the repo does (register with a name, secret and type client, then enroll). One enrollment per desk or role, for example citi-valuation-maker, citi-valuation-checker.
2. Chaincode derives the caller key from the MSP ID plus the client identity ID (via the contract context's client identity). Spike confirms the exact call.
3. `IdentityRecord` is stored under `IDENT~mspId~clientId` with roles, desks and status. Only a governance identity can write it.
4. `Guard.identity` loads the record and rejects unknown or suspended callers.
5. Bootstrap problem: `BootstrapGovernance` succeeds only while no governance identity exists, and registers the caller as governance. `bootstrap.sh` calls it immediately after deploy. It is disabled by a config key afterwards.
6. If the spike shows attributes work, add `CertAttrIdentityProvider` behind the same interface. No other code changes.

### 3.4 Conventions every function follows

1. Guard order: idempotency key, identity, role and desk, halt (market-facing functions), state machine, business rules, write, event, idempotency record.
2. Inputs are one JSON struct argument. Money is int64 paise. Units are int64. Rates are int64 basis points. No floats.
3. Time comes only from the transaction timestamp.
4. Every write returns `WriteResult` (changed keys with version, new state, timestamp) so the backend projects from the result.
5. Errors are stable codes from `ledger-contract/errors.json` (ERR\_UNAUTHORIZED, ERR\_INVALID\_STATE and the rest in Blueprint 3.12).
6. One event envelope per transaction, with a list of sub-events.
7. No GetQueryResult, no GetHistoryForKey. Partial composite-key scans only, always bounded (cap 500 results per scan in the demo).
8. Hot-key rule: Asset records change rarely, Holdings are per holder, the Offering counter is the one intentionally serialized key.

### 3.5 Key set (keys/keys.go, the only place keys are built)

ASSET(assetId), HOLD(assetId, holderId), HOLDBY(holderId, assetId), OFFER(assetId, offeringId), RES(offeringId, reservationId), ALLOC(offeringId, allocationId), VAL(assetId, valuationId), ATT(assetId, gateCode, attestationId), FUNDHOLD(settlementRef), DEF(typeCode, version), DEFACTIVE(typeCode), PART(participantId), IDENT(mspId, clientId), APPR(kind, subjectRef, approverKey), IDEM(clientKey), HALT(scope, target). Tier 2 adds PLEDGE, SNAP, SNAPENT, ENT, FUND.

### 3.6 Tier 1 function specs

#### Invoice registration through confirmed commit

The invoice's first ledger write is `AssetContract.RegisterAsset`. Use the draft creation, document attestation, and submission sequence in the general catalog below for workflows that require a ledger draft. For invoices, implement and test the atomic registration path in the asset build slice. The [invoice flow](planning_and_integration/invoice_flow.md) specifies the request, private proof, and result.

| Public Go function | Responsibility |
| --- | --- |
| `AssetContract.RegisterAsset` | Authorize the submitter before returning any cached result. Resolve the active definition and admitted parties. Check the supplier approval, issuer trust, proof signature, and matching fields using the definition's evidence rules. For GST invoices, derive the fingerprint from supplier GSTIN, financial year, document type, and document number and extract the IRN from signed evidence. |
| `QueryContract.ReadAsset` | Return confirmed asset state under the channel's access policy. |
| `QueryContract.ReadRegistrationResult` | Allow the original submitter or an authorized operator to recover the committed result within its operation scope. |
| `IdentityContract.RegisterParticipantSigningKey` | An authorized administrator binds a key to a participant, signer, and signing purpose after verifying proof of possession. |
| `GovernanceContract.RegisterIssuerKey` | Governance binds an issuer key to approved evidence formats and asset types. Support revocation and rotation for both key registries, preserving historical key IDs. |

Use §3.2's repository-root Go module. Place Gateway entry points in `contract/`, request and result types in `model/`, authority checks in `authz/`, deterministic signature and evidence checks in `engine/`, and all composite-key constructors in `keys/`. Express obtains external evidence before calling the Gateway.

For registration, read `ASSET(assetId)`, `CLAIM(typeCode, fingerprint)`, and `EXTREF(sourceNamespace, verifiedReference)` before writing. For a GST IRN, use the common GST IRN namespace across approved portals. Write these records plus `IDEM(submitterScope, operationId)` in one transaction. Bind the retry entry to a digest covering the request and proof references. Return the saved result for an identical retry and reject a different payload under the same ID.

Test altered signed fields, changed PDF hashes, unauthorized or revoked keys, replay, and concurrent registration of the same claim on the pinned network. Verify private proof delivery to the intended endorsers and settle canonical signing bytes before freezing the function signature.

Caller is a desk or role resolved from `IdentityRecord`. Each row names the main preconditions and the state written.

| Contract.Function | Caller | Preconditions | Writes | Main errors |
| --- | --- | --- | --- | --- |
| IdentityContract.BootstrapGovernance | preconfigured deployment identity, once | verify configured identity, no governance identity exists, bootstrap flag on | IDENT | ERR\_ALREADY\_EXISTS |
| IdentityContract.RegisterIdentity | governance | desk conflict rule: not two of VERIFICATION, VALUATION, PURCHASE | IDENT | ERR\_DESK\_CONFLICT |
| IdentityContract.SuspendIdentity | governance | record exists | IDENT status | ERR\_NOT\_FOUND |
| ApprovalContract.Approve | roles allowed for the kind | subject exists, approver not creator, not already approved by caller | APPR | ERR\_MAKER\_CHECKER |
| GovernanceContract.UpsertParticipant | governance |  | PART |  |
| GovernanceContract.ProposeDefinition | governance | strategy keys in the compiled registry, rules internally consistent | DEF (draft) | ERR\_UNKNOWN\_STRATEGY |
| GovernanceContract.ActivateDefinition | governance | two distinct approvals (legal and policy) present | DEF active, DEFACTIVE | ERR\_MAKER\_CHECKER |
| AssetContract.CreateAsset | originator | active definition, originator and obligor admitted, fingerprint not present | ASSET draft, HOLD for originator with units 0 | ERR\_DUPLICATE\_FINGERPRINT |
| AssetContract.AttestDocumentHash | originator | asset draft or submitted | ATT | ERR\_INVALID\_STATE |
| AssetContract.SubmitAsset | originator | required document attestations present | ASSET submitted |  |
| AssetContract.RecordVerification | role or desk named by the definition's gate | gate is the next one, doc hash matches, attestor not the same as buyer on this asset | ATT, ASSET (verified when last blocking gate passes) | ERR\_DOC\_HASH\_MISMATCH |
| ValuationContract.AnchorValuation | valuation desk checker | maker approval by a different identity exists, arithmetic check (unit price times units equals value within one unit), asset verified | VAL | ERR\_MAKER\_CHECKER |
| OfferingContract.FreezeSplit | owner | asset verified, split allowed by the definition, retention within maximum | ASSET units, HOLD originator units = total | ERR\_INVALID\_SPLIT |
| OfferingContract.OpenOffering | owner | valuation valid (PUBLIC) and price equals anchored unit price, mode and holder classes allowed, offered units not above free units | OFFER, HOLD originator reservedUnits, ASSET in distribution | ERR\_VALUATION\_EXPIRED, ERR\_PRICE\_MISMATCH |
| OfferingContract.ReserveUnits | eligible participant | window open, not halted, lot and per-holder cap, units available, funds-hold reference supplied | RES, OFFER availableUnits | ERR\_INSUFFICIENT\_UNITS, ERR\_CAP\_EXCEEDED |
| OfferingContract.ReleaseReservation | reservation owner or scheduler | reservation HELD | RES, OFFER availableUnits |  |
| OfferingContract.CloseOffering | owner or scheduler | window ended or fully reserved | OFFER closed or cancelled, ALLOC records |  |
| SettlementContract.RecordFundsHold | operations desk | reservation or trade exists | FUNDHOLD |  |
| SettlementContract.CommitTransfer | operations desk | matching funds-hold, not halted, seller free units, no pledge conflict | HOLD seller and buyer, HOLDBY indexes, ASSET state when first allocation lands | ERR\_HOLD\_MISSING, ERR\_HALTED |
| SettlementContract.RecordSettlement | operations desk | transfer committed | FUNDHOLD closed |  |
| SettlementContract.RecordSettlementFailure | operations desk |  | FUNDHOLD failed |  |
| QueryContract.ReadAsset, ReadHolding, ListHoldingsByAsset, ListHoldingsByHolder, ReadOffering, ReadDefinition, ReadActiveDefinition, ReadIdentity | any admitted |  | none |  |

Note on primary settlement: the originator holds all units after FreezeSplit. OpenOffering marks the offered units as reserved on the originator's holding once. Each primary allocation is then a CommitTransfer from the originator to the buyer. Whole invoice purchase (Mode B) is the same path with one unit.

### 3.7 Time-boxed order of work

| Block | Time | Work | Exit check |
| --- | --- | --- | --- |
| 0 Spikes | 90 min | Section 3.8 | SPIKE\_RESULTS.md complete, decisions in section 1 confirmed or changed |
| 1 Foundation | 90 min | go.mod, model, keys, errors, `engine/units.go` (split, largest-remainder pro-rata), `engine/lifecycle.go` table, Guard, idempotency, WriteResult. Unit tests for units and lifecycle | `go test ./...` green |
| 2 Control plane | 90 min | Identity, Approval, Governance, definitions, participants. Seed definitions for INVOICE and MUNICIPAL\_BOND as JSON test fixtures. Mocked-stub tests | Both definitions load. Unknown strategy key rejected |
| 3 Asset path | 120 min | CreateAsset to RecordVerification, AnchorValuation, FreezeSplit. Tests for duplicate fingerprint, hash mismatch, maker-checker, invalid split | Asset reaches VERIFIED then split frozen in tests |
| 4 Offering and DvP | 150 min | OpenOffering, ReserveUnits, Release, CloseOffering, RecordFundsHold, CommitTransfer, RecordSettlement. Invariant tests (units conserved) | Mode B and public offering pass in tests |
| 5 Deploy | 60 min | `deployCC` to the real network, run a TypeScript script that executes Mode B end to end | Script passes against the network |
| Day 2 |  | Tier 2 in this order: halt, pledge, secondary reservations, servicing (maturity, snapshot, funding, entitlements, payout status, redeem), dispute and revoke. Then network concurrency tests | Section 3.10 checklist |

If time runs short on night one, cut in this order: ReleaseReservation, SuspendIdentity, RecordSettlementFailure. Never cut idempotency, Guard, or invariant tests.

### 3.8 Spike block (do first, 90 minutes)

Write a tiny `chaincode/spike` with one contract and deploy it with `deployCC`. Record pass or fail in `SPIKE_RESULTS.md`.

| Spike | Pass criteria | If it fails |
| --- | --- | --- |
| S1 Network | `./network.sh up createChannel -c mychannel -s yugabyte -ca` runs with Docker 28 and :1.0.0 images | Retag images (section 1, row 2). Check Bash 4 and line endings |
| S2 Sample | Sample basic chaincode deploys and the TypeScript Gateway sample runs | Fix environment before anything else |
| S3 Named contracts | Backend can call a function through getContract(name, contractName) | Fall back to one contract struct with prefixed function names |
| S4 Client identity | Spike function returns MSP ID and a stable client identity ID per enrolled user | Switch authz key to the certificate fingerprint. Registry design stays |
| S5 Attributes (optional) | An attribute set at registration is readable in chaincode | Keep registry only |
| S6 State access | Put, get, composite key and partial scan all work on Yugabyte. Test the paginated scan | Use bounded plain scans with the 500 cap |
| S7 Unsupported APIs | Record behaviour of GetQueryResult and GetHistoryForKey (expected unsupported) | Already designed around them |
| S8 Timestamp and event | GetTxTimestamp works. SetEvent works with an envelope payload | Drop events entirely. Result payload carries everything |
| S9 Endorsement | With the AND policy, the Gateway client gets both organizations to endorse a transaction submitted through the Org1 LP | Add explicit endorsing organizations in the client, or set the policy to Org1 only for the demo and record it |
| S10 Events | Stream chaincode events from the LP and from the CP, with a start block | Keep events optional (already the plan) |
| S11 Redeploy | Redeploy with a higher -ccv and automatic sequence while the backend keeps running | Pass explicit -ccs |

Deploy command shape, to be confirmed by S1 and S11:

```bash
cd drunix/drunix-network/test-network
./network.sh deployCC -ccn trusted-asset -ccp ../../../chaincode/trusted-asset -ccl go -ccv 1.0 -ccep "AND('Org1MSP.member','Org2MSP.member')"
```

If the iteration loop is too slow, read the `deployCCAAS` usage in the test network help; running the chaincode as an external service may allow faster restarts. Not verified.

### 3.9 Test plan

| Layer | Tests |
| --- | --- |
| engine/units | Split divisibility and remainder, minimum unit value, cap, pro-rata with remainders and a fixed tie-break, sum of allocations equals available units, no negative values |
| engine/lifecycle | Every legal transition passes, every other fails |
| authz | Unknown identity, suspended identity, desk conflict, maker equals checker, buyer attested the same asset |
| contract (mocked stub) | Each function: happy path, each error code, written keys, returned WriteResult, idempotent replay returns the original result |
| invariants | After random sequences of reserve, release, close, transfer: units conserved, reservedUnits never above units, availableUnits between zero and offered |
| network | Two buyers reserve the last units: one wins. Two financiers accept one invoice: one wins. Replay with the same idempotency key has one effect |

### 3.10 Definition of done for the chaincode

1. `go vet` and `go test ./...` pass. Coverage of engine above 90 percent.
2. Both seed definitions activate through the governance flow with no type-specific branch in any contract (grep check).
3. `ledger-contract/functions.json`, `events.json` and `errors.json` match the code. A test fails on mismatch.
4. Deployed to the test network with the AND policy. Mode B and a public offering complete from a TypeScript script.
5. Concurrency scenarios pass on the network.
6. `SPIKE_RESULTS.md` and the pinned commit are committed.

### 3.11 Risks and fallbacks

| Risk | Fallback |
| --- | --- |
| Registry identity cannot distinguish enrolled users | Use certificate fingerprint as the key |
| Both-organization endorsement is awkward from the Gateway | Endorse with Org1 only in the demo and record it |
| Hot Offering key causes many conflicts | Backend retry with jitter. Later: shard availableUnits into buckets |
| Large reservation lists in CloseOffering | Cap at 500 per offering in the demo. Later: paged close |
| Time overrun | Cut order in 3.7. Ship tier 1 and the deploy script first |

---

## 4. Node architecture hardening checklist (enterprise grade)

These follow from the Drunix facts and decide how we build the backend next.

1. **Single writer to the ledger.** Only the backend submits transactions, so projections can be driven by the commit result. The event stream stays optional.
2. **Gateway layer.** One pooled client per signing identity, created lazily, with gRPC deadlines on evaluate, endorse, submit and commit-status. Peer host alias and TLS root from configuration. Graceful shutdown closes clients.
3. **Tracker as the source of truth for ledger calls.** States INTENT, SUBMITTED, COMMITTED, INVALID, UNKNOWN persisted before submit. Unknown results are resolved by querying the ledger, never assumed.
4. **Idempotency at every boundary.** HTTP key, ledger key and bank key derived from the business transaction and step.
5. **Transactional outbox** in PostgreSQL with a polling worker (SKIP LOCKED). Redis and BullMQ only when load requires.
6. **Modular monolith, separate processes.** API process and worker process share code, deploy separately. No service imports Prisma directly.
7. **Typed contract.** `ledger-contract/*.json` generates or verifies the TypeScript wrappers. A contract test runs in CI.
8. **Configuration and secrets.** Validated environment schema at startup (fail fast). Identity keys outside the repo.
9. **Resilience.** Retry with backoff only on safe errors (MVCC conflict, transient network). Circuit breaker around the Gateway and the bank port. Health and readiness endpoints that check PostgreSQL, the Gateway and the worker lag.
10. **Observability.** Correlation ID across HTTP request, business transaction and ledger transaction. Structured logs, metrics on tracker states and settlement failures.
11. **Database discipline.** Prisma migrations only, constraints from Blueprint 5.7, append-only audit table.
12. **Test pyramid.** Pure unit tests for core rules and strategies, service tests on the in-memory ledger adapter, nightly integration tests on the real network, failure drills.

Next planning step after the spikes: a Node implementation plan in the same format as section 3 (file by file, time-boxed), starting with the Gateway layer and tracker.
