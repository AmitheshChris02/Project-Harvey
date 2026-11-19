# Trusted Asset & Settlement Rail - UML Diagram Set

Generated from the Backend and Drunix Implementation Blueprint (Parts 3 to 7).
Scope: backend, chaincode, data model, state machines and flows. Frontend excluded.

## How to render
- `src/` holds the PlantUML sources. `_style.puml` is the shared style, every diagram includes it.
- Keep all files in one folder. Render with: `java -jar plantuml.jar -tpng src/*.puml`
- Needs Java and Graphviz (dot). Tested with PlantUML 1.2025.4.
- VS Code: install the PlantUML extension, open a .puml file, press Alt+D.
- `png/` holds pre-rendered images.

## Index

| # | File | Shows | Blueprint ref |
|---|---|---|---|
| 01 | system_context | Deployment view: UI, backend, PostgreSQL, ports, Drunix network | Parts 2, 4 |
| 02 | class_domain_identity_assets | Participants, desks, Asset Type Definition, Asset, Holding | Part 5.1, 5.2 |
| 03 | class_domain_offering_trading | Valuation, Offering, Reservation, Trade, Settlement, Pledge, simulated bank | Part 5.3, 5.4 |
| 04 | class_domain_servicing_controls | Snapshots, payout, approvals, discrepancy, halt, tracking tables | Part 5.5, 5.6 |
| 05 | class_ports_adapters | Ports and simulated or real adapters | Part 4.4 |
| 06 | class_services | Generic services and their port dependencies | Part 4.8 |
| 07 | class_core_strategies | Definition loader, strategy registries, rules | Part 4.3 |
| 08 | class_drunix_integration | Gateway layer, tracker, listener, typed contracts | Part 4.5 |
| 09 | class_chaincode | Go packages, functions, world-state objects | Part 3 |
| 10-16 | state_* | Asset, offering, reservation, ledger tx, settlement, payout, discrepancy and approval | Part 6 |
| 20 | seq_registration_admission | Registration, KYB, admission, desks, identity | 7.1 |
| 21 | seq_definition_activation | Asset type definition proposal to activation | 7.2 |
| 22 | seq_origination_verification | Origination, hashing, verification pipeline | 7.3 |
| 23 | seq_valuation_split_offering | Valuation, split, offering open | 7.4, 7.5 |
| 24 | seq_invoice_purchase_mode_b | SteelCo to Citi outright purchase | 7.5 to 7.7 |
| 25 | seq_dvp_settlement | DvP orchestrator with all failure branches | 7.7, 4.9 |
| 26 | seq_public_offering | Subscription, reservation, closing, allocation | 7.6 |
| 27 | seq_secondary_trade | Orders, price band, matching, DvP | 7.8 |
| 28 | seq_pledge | Pledge and release | 7.9 |
| 29 | seq_maturity_payout | Maturity, collection, payout, redemption | 7.10 |
| 30 | seq_ledger_tx_lifecycle | Intent, outbox, endorse, order, commit, project | 4.6 |
| 31 | seq_dispute_halt_reconcile | Dispute, revocation, halt, reconciliation | 7.11, 7.12 |
| 40 | activity_asset_lifecycle | End-to-end flowchart for any asset type | 7 |
| 41 | activity_dvp | DvP decision flow | 7.7 |
| 42 | activity_collection_payout | Collection and payout decision flow | 7.10 |

## Colour legend (class diagrams)
Green = ledger-authoritative. Blue = PostgreSQL. Orange = object storage. Purple = configuration. Yellow = plugin. Pink = simulated.

## Items still marked verify
Drunix SDK names, certificate-attribute support and per-function endorsement policy are unverified against the real repository. Diagrams 08 and 09 will need small adjustments once the pinned commit is checked.
