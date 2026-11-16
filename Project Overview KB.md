# The Trusted Asset & Settlement Rail — Complete Reference Document

## A plain-language, end-to-end explanation of the problem, the solution, the players, and the payoff

---

## How to use this document

This is the master reference for the entire idea. Every teammate should be able to read this top to bottom and understand:

- Exactly what problem we are solving, with real numbers and real examples (no abstractions).
- Exactly how the solution works, both technically and financially.
- Exactly who is involved, what each party does, and why they would agree to be involved.
- Exactly how fraud, legal risk, and regulation are handled.
- Exactly what happens when we want to add a new asset type later (real estate, commodities, treasury bills) — and why that doesn't require rebuilding anything.

We use two running examples throughout the entire document: **an MSME invoice (SteelCo + Tata Motors)** and **a municipal bond (Chennai water-treatment project)**. Every concept is explained using these two examples so nothing stays abstract.

---

# PART A — THE PROBLEM

## A.1 The one-sentence problem statement

India has excellent infrastructure for moving **money** (UPI, IMPS, RTGS, NEFT). India has **no shared infrastructure for moving claims** — a claim being any legal right to receive money in the future, such as an invoice, a bond, a warehouse receipt, or a share of infrastructure revenue.

Because there is no shared infrastructure for claims, every time a claim needs to be checked, financed, sold, or settled, each institution involved has to independently redo the same verification work from scratch. This repeated, duplicated verification work is the actual source of cost, delay, and lost opportunity — not the “risk” of the underlying asset.

## A.2 Walkthrough Example 1 — The Invoice, in full detail

**The setup:** SteelCo (an MSME) manufactures and delivers ₹1,00,00,000 (₹1 crore) worth of steel components to Tata Motors. Tata Motors' standard payment term is 90 days from delivery.

**What SteelCo actually owns the moment goods are delivered:**

SteelCo does not have cash. SteelCo has a legally enforceable right to receive ₹1 crore from Tata Motors in 90 days. This right is called a **receivable**. A receivable is a real, valuable, legally recognized asset — it is just not cash yet.

**Why SteelCo cannot simply wait 90 days:**

SteelCo has to pay its own workers, buy raw materials for the next order, and pay electricity bills every month — not every 90 days. If all of SteelCo's money is tied up waiting for Tata Motors to pay, SteelCo's entire business operation stalls. This exact situation, repeated across millions of small businesses in India, is called the **“MSME working-capital gap”**, and it is one of the largest, most well-documented financing problems in the Indian economy.

**What SteelCo does today, step by step:**

| Day | Action | Explanation |
|---|---|---|
| Day 0 | SteelCo delivers goods and raises an invoice | The invoice is a document stating “Tata Motors owes SteelCo ₹1 crore, payable in 90 days.” |
| Day 2–9 | SteelCo approaches a bank or an NBFC (Non-Banking Financial Company) asking to be paid now | SteelCo needs the money immediately, in exchange for giving the bank the right to collect the ₹1 crore later. This is called **“invoice discounting”** or **“invoice factoring”**. The bank is essentially buying the receivable from SteelCo at a discount. |
| Day 2–10 | The bank's internal team manually checks several things | The exact list below — this is the step that actually causes delay. |
| Day 10 | If everything checks out, the bank pays SteelCo approximately ₹97,00,000 (₹97 lakh) instead of the full ₹1 crore | The ₹3 lakh difference is the bank's fee for taking on the verification work and the risk of waiting 90 days. |
| Day 90 | Tata Motors pays the full ₹1 crore — but now it pays the bank, not SteelCo, because the bank now owns the receivable | The bank keeps the ₹3 lakh as its profit on this transaction. |

**Exactly what the bank manually checks between Day 2 and Day 10 (this is the actual bottleneck):**

1. Is this invoice genuinely issued for goods that were actually delivered? (Fake invoices are a real, common fraud pattern.)
2. Has Tata Motors actually acknowledged and accepted this invoice as valid and payable?
3. Has SteelCo already taken financing against this exact same invoice from a different bank? (This is called **“duplicate financing”** or **“double-pledging”**, and it is one of the most damaging fraud patterns in Indian trade finance — a dishonest supplier presents the same invoice to multiple banks and collects financing multiple times against one real payment.)
4. Is Tata Motors financially healthy enough to be trusted to pay in 90 days?
5. Are there any legal disputes attached to this invoice (e.g., Tata Motors claims the goods were defective)?

**The critical insight:** none of these five checks are about whether SteelCo or Tata Motors are fundamentally risky. Tata Motors is a large, creditworthy company that will almost certainly pay. The cost and delay exist because **the verification process has no shared memory** — every bank that SteelCo (or any other MSME) approaches has to perform these same five checks independently, with no way to instantly confirm facts that may have already been established elsewhere.

## A.3 Walkthrough Example 2 — The Municipal Bond, in full detail

**The setup:** The city of Chennai needs ₹500 crore to build a water-treatment plant. Once built, the plant will generate revenue for 15 years through water-usage charges collected from citizens and businesses connected to the new supply.

**How Chennai raises this money today:**

Chennai issues a **municipal bond** — essentially a formal, legally documented IOU. Chennai says: “Lend us ₹500 crore now. We will pay you interest every year, and return your principal after 15 years, using the revenue this water plant generates.”

**Who actually buys municipal bonds today:**

Almost exclusively large institutions — banks, insurance companies, pension funds, and specialized infrastructure-debt funds. The reasons an ordinary person cannot participate are:

1. **Minimum investment size.** Municipal bonds are typically structured and sold in large denominations because it is administratively expensive to service millions of tiny individual investors — tracking each person's holdings, paying each person their small share of interest, and handling each person's paperwork costs more, per rupee, than servicing one large institutional investor.
2. **No liquid secondary market.** If an institution needs to exit before 15 years, it must privately find another large institutional buyer, negotiate a price, and complete a slow paperwork-based transfer. There is no efficient, continuous marketplace where a bond-holder can quickly sell to the next willing buyer.
3. **Low visibility into fund usage.** Even institutional investors and the public often cannot see, in real time, which specific milestone of construction the money has actually been spent on. This creates a “trust gap” — investors worry that funds may be misused, delayed, or diverted, especially for government-linked projects where oversight has historically been inconsistent.

**What this means financially for Chennai:**

Because the pool of possible investors is small (institutions only) and those institutions demand a return that compensates them for illiquidity and opacity risk, Chennai ends up paying a **higher interest rate** than it would if millions of ordinary citizens could easily and safely invest small amounts. A higher interest rate means a more expensive project, which eventually gets passed on to citizens through higher water charges or taxes.

**The critical insight:** the fundamental problem is not that municipal bonds are unsafe or that Chennai is a bad borrower. The problem is **administrative cost of servicing small investors at scale**, and the absence of a safe, liquid secondary market — almost the exact same two root causes as the invoice example, just operating over 15 years instead of 90 days.

## A.4 The shared root cause behind both examples

Strip away the specific details and both examples come down to exactly the same three structural gaps:

1. **No shared, trusted record of “who owns this claim right now, and has it already been pledged or sold?”** (In the invoice case: duplicate financing. In the bond case: unclear, slow ownership transfer when someone wants to sell.)
2. **No efficient way to split a large claim into small, affordable pieces that ordinary investors can buy.** (In the invoice case: this is less relevant since invoices are usually financed by one institution. In the bond case: this is the core problem blocking retail participation.)
3. **No fast, trustworthy way to transfer both the claim and the money at the same moment, especially for a resale.** (In both cases: once the original deal is done, exiting or reselling the position is slow and manual.)

This is why, across this entire document, we talk about building **one shared system** that fixes these three gaps once, rather than building a separate app for invoices and a separate app for bonds.

---

# PART B — THE SOLUTION: WHAT “THE RAIL” ACTUALLY IS

## B.1 What we mean by “a rail” — using UPI as the reference point

Before UPI existed, sending money from a customer of Bank A to a customer of Bank B was slow, manual, and inconsistent, because every bank had its own separate systems and there was no shared standard for how banks should talk to each other about a single transaction.

UPI's actual innovation was not a new app. UPI's innovation was: **a shared, standardized record-keeping and messaging system that every bank agreed to plug into, operated neutrally by NPCI, so that money from A to B works identically no matter which two banks are involved.**

Our proposal does the exact same thing, but for **claims** instead of **money**. Instead of recording “₹500 was sent from Account A to Account B,” our system records “Claim X (an invoice, or a bond unit) exists, is currently owned by Investor Y, has these specific restrictions, and here is the complete, tamper-proof history of everyone who has ever owned it.”

We call this shared system **the rail**.

## B.2 What the rail is made of, technically — four layers explained in plain language

### Layer 1 — The permissioned ledger (built on Drunix)

A ledger is simply a record book. A **“permissioned”** ledger means that only specific, known, approved organizations are allowed to write entries into it — unlike public cryptocurrency blockchains (like Bitcoin), where anyone anonymous can participate. In our system, the only organizations allowed to operate a node (a connection point that can read and write to the ledger) are known, legally registered entities: banks, Citi, verified asset originators, custodians, and regulator-observers.

**Why this matters:** every single entry in the ledger can always be traced back to exactly which real, legally accountable organization wrote it. There is no anonymity anywhere in this system. This is the opposite of how public cryptocurrency works, and it is the single most important design decision in the entire architecture.

Drunix (NPCI's open-sourced blockchain framework) is the specific technology we use to build this permissioned ledger, because it is specifically engineered for exactly this kind of multi-organization, high-scale, enterprise use case.

### Layer 2 — The shared data format (schema)

Every single claim recorded on the rail — whether it's a 90-day invoice or a 15-year municipal bond — is recorded using the exact same structure:

```text
Asset ID: [unique identifier]
Asset type: [invoice / municipal bond unit / future types]
Original face value: [amount]
Current owner: [legally identified entity or individual]
Obligor (who must eventually pay): [legally identified entity]
Due date / maturity: [date]
Verification status: [verified / pending / disputed]
Lien / pledge status: [free / pledged to X / sold to Y]
Transfer restrictions: [who is legally allowed to own this]
Complete ownership history: [every past owner, in order, with timestamps]
```

**Why using one shared format for every asset type matters enormously:** it means the exact same underlying software that checks “has this invoice already been pledged elsewhere?” is the exact same software that checks “has this bond unit already been sold to someone else?” We do not need to write separate logic for each new asset class — we only need to define what goes into these same fields for the new asset type. This is the single biggest reason this system can support new asset types in the future (real estate, commodities, treasury bills) without being redesigned. We explain this in full in Part H.

### Layer 3 — Automatic rule enforcement (smart contracts)

A smart contract, in plain language, is simply a rule written directly into the ledger software that gets automatically checked and enforced every single time someone tries to do something, with no human needing to manually check it.

Concrete example: when a bank tries to finance SteelCo's invoice, the ledger automatically checks the **“Lien / pledge status”** field. If it already says “pledged to Bank X,” the ledger **automatically and instantly refuses** the second financing attempt. No human at the second bank needs to call SteelCo's first bank and ask — the shared ledger already knows, because the first banking action was recorded the moment it happened.

This single rule — automatic duplicate-financing rejection — directly solves the biggest fraud risk described in Part A.2.

### Layer 4 — The connection to real bank money (this is where Citi enters)

Everything described in Layers 1–3 only moves **digital records** around. At some point, real Indian Rupees have to actually move from one regulated bank account to another. The ledger, by itself, cannot do this — a ledger is not a bank, and it does not hold a banking license. This is exactly where Citi's role becomes essential, and we explain it fully in Part C and Part D.

## B.3 What the rail means financially — where the savings actually come from

It is important to be precise here, because “tokenization creates value” is a vague and ultimately misleading claim if left unexplained. The real financial mechanism is this:

**Verification cost drops because it is done once and reused, instead of being repeated and re-paid for by every single participant.**

In the invoice example: today, the ₹3 lakh discount SteelCo accepts is essentially the cost of the bank's verification work and risk-bearing, redone from scratch. On the rail, once Tata Motors digitally acknowledges the invoice as genuine and valid (a one-time action), and once the “not already pledged” check becomes an instant, automatic lookup instead of a multi-day manual investigation, **every future financier who looks at this invoice inherits that already-verified fact for free.** The actual verification work that used to cost days and a percentage of the invoice value now costs milliseconds and a much smaller fee.

In the municipal bond example: today, Chennai (or its registrar) has to manually track every single bondholder, calculate their share of interest, mail or process their payments, and handle their paperwork if they want to sell. If Chennai had one million retail bondholders instead of ten institutional ones, this administrative cost would be enormous under the current annual paper-based approach. On the rail, this entire process — tracking ownership, calculating entitlements, distributing interest — is automated by the ledger and Citi's servicing layer. The **marginal cost of servicing the one-millionth bondholder is close to zero**, because it is just one more entry in an automated, shared system, not one more person a human administrator has to manually track.

This is the honest, non-hand-wavy answer to “where does the value come from”: **the rail does not create new money out of nothing. It removes duplicated, manual verification and administrative cost, and it is that removed cost which becomes available as lower financing cost for SteelCo, lower borrowing cost for Chennai, and new, profitable, low-cost servicing revenue for Citi and NPCI's network of banks.**

## B.4 Primary settlement vs. secondary settlement — precisely defined

**Primary settlement** is the very first time a claim is created and sold. SteelCo selling its invoice to a bank for the first time is a primary settlement. Chennai selling a bond unit to an investor for the first time is a primary settlement. Money flows from the buyer to the seller, and the claim record transfers from the seller to the buyer, for the first time.

**Secondary settlement** is every transaction that happens **after** that, where the claim changes hands again, between two people who are not the original issuer. Example: three years after buying the Chennai bond unit, Investor A wants cash. Investor B, who is willing to buy the bond unit from A for ₹5,200 (it may have gained value, or A may just need the cash urgently and accept a small discount). This transaction — A selling to B — is a **secondary settlement**. Chennai, the original issuer, is not involved in this transaction at all. But the ledger must correctly update its ownership record, because when Chennai eventually pays interest or returns the principal, it must pay whoever currently and legitimately owns the bond unit — which is now B, not A.

**Why secondary settlement is the actual fix for liquidity:** without a safe, fast, trustworthy way to do secondary settlement, buying a 15-year bond means your money is genuinely locked for 15 years with no realistic way out. This is precisely why ordinary people avoid long-duration investment today — not because the underlying asset is bad, but because there is no exit option. A rail that makes secondary settlement fast, safe, and automatic is what actually makes long-duration assets investable.

**Exactly how a secondary settlement executes, step by step, technically:**

1. Investor B agrees to buy Investor A's bond unit for ₹5,200.
2. The ledger automatically checks: is Investor B a legally eligible investor (has Investor B passed KYC/AML checks)? Is Investor A the legitimate, current, unencumbered owner of this specific bond unit (no conflicting claims, not already pledged)?
3. Once these checks pass, the regulated settlement agent places a hold on ₹5,200 in Investor B's account.
4. Two things then happen **at the exact same instant, as a single, indivisible action**: Citi releases the ₹5,200 to Investor A, and the ledger updates the bond unit's ownership record from A to B.
5. If, for any reason, either part of step 4 cannot be completed (for example, Investor B's funds disappear at the last moment, or the ledger detects a conflicting claim), **neither part happens** — Investor A keeps the bond unit, and Investor B's funds are released back, unharmed.
6. From this point forward, when Chennai pays interest or final redemption, it automatically goes to Investor B, because the ledger's ownership record — which everyone, including Chennai's registrar and Citi's servicing system, reads from — now correctly shows B as the owner.

This all-or-nothing, simultaneous exchange of money and ownership is formally called **“Delivery versus Payment,” or DvP**. It is not a new concept we invented — it is an existing, well-established principle that global regulators (including the Bank for International Settlements) already require for safe securities settlement. We are applying an already-trusted principle to a new category of assets, not inventing a new risk model.

**Why this specifically requires Citi, and cannot be done by a pure software platform alone:** a software platform can match a willing buyer with a willing seller and can update ownership records. But a software platform, by itself, has no legal ability to actually move real, regulated Indian Rupees between two bank accounts in a way that is legally final and binding — that requires a banking license. Citi, as a regulated bank, is the only type of entity in this entire system that can step 4 (the simultaneous money movement) legally real and legally binding. This is the precise, specific reason Citi's role in this architecture is not optional or symbolic — it is structurally necessary.

## B.5 Why people would actually trust this system — three concrete, non-hand-wavy reasons

It is tempting to say “because it's on a blockchain, it's secure” — this is a weak argument that experienced judges and bankers will immediately challenge. The real reasons to trust this system are:

**Reason 1 — Every participant is a known, legally accountable organization, not anonymous software.** If a bank falsely confirms an invoice is genuine when it is not, that bank is legally and financially liable for that false statement — in exactly the same way it would be liable today if it made the same false statement on paper. The ledger does not remove this accountability. It makes accountability **provable and auditable**, because every single action is permanently and traceably linked to exactly which organization performed it.

**Reason 2 — Regulators keep their full existing authority; they are not replaced or bypassed.** RBI, SEBI, and IFSCA retain every power they currently have over banks, securities, and financial instruments. What changes is that they get a better, faster, more complete audit trail than paper-based systems currently provide. We explicitly do not claim to operate outside regulatory oversight in this system.

**Reason 3 — The atomic settlement guarantee (DvP) removes the single most common fear in any financial transaction: “I paid, and I did not receive what I was promised.”** Because the money and the ownership record move together, as a single indivisible action, this specific fear is structurally eliminated by the mechanism itself, not by trusting any one party's reputation.

---

# PART C — THE KEY PLAYERS, AND EXACTLY WHAT EACH ONE DOES

## C.1 Full player map

| Player | Exact role in the system | Why they participate |
|---|---|---|
| **Asset Originator** (e.g., SteelCo, or the city of Chennai) | Creates the original claim by delivering goods/services (invoice) or issuing debt against a revenue-generating project (bond) | Gets faster, cheaper access to cash/capital than today |
| **Obligor / Buyer** (e.g., Tata Motors) | The party legally required to eventually pay the claim's full value | Benefits indirectly — a more efficient supply chain, good long-term supplier relationships |
| **Verifier** (e.g., Tata Motors' own acknowledgment system, a project auditor, a government inspector for milestone certification) | Confirms, with their own legal accountability attached, that the underlying real-world fact is true (goods were delivered, construction milestone was completed) | Performs a role they already perform today (e.g., accepting an invoice, certifying construction progress) — we are just recording their confirmation permanently and shareably |
| **Investor / Financier** (e.g., a bank financing SteelCo's invoice, or a retail investor buying a Chennai bond unit) | Provides capital in exchange for ownership of the claim and the right to receive its future payment | Gets access to a verified, lower-risk, often higher-yield asset than previously accessible to them |
| **Citi** | Acts as the regulated settlement agent, custodian, and asset servicer — described in full detail in Part D | Gains large-scale, recurring fee revenue across custody, settlement, and servicing |
| **NPCI** | Operates the shared permissioned ledger infrastructure (built on Drunix) and defines the common technical standards every participant must follow | Extends its national-infrastructure mission from payments to asset claims |
| **Regulators** (RBI, SEBI, IFSCA, data protection board) | Retain full oversight authority; define which rules every claim type must follow; can observe the ledger for audit purposes | Gains a more transparent, better-audited financial system without losing any existing regulatory authority |
| **Other banks / NBFCs** | Can also operate as financiers, verifiers, or even alternative settlement agents, following the same shared standards Citi uses | Gain access to a shared verified-claims registry that reduces their own underwriting and verification costs |

## C.2 The complete lifecycle every claim goes through, stage by stage

This exact sequence of ten stages applies identically to an invoice, a municipal bond, and every future asset type we add later. This single, reusable lifecycle is the core engineering reason this system is **“a rail,” not “an app.”**

1. **Origination** — the real-world claim is created. (SteelCo delivers goods and raises an invoice. Chennai formally issues a bond against water-treatment revenue.)
2. **Verification** — an accountable party confirms the claim is real. (Tata Motors digitally acknowledges the invoice. A project auditor certifies a construction milestone.)
3. **Legal wrapping** — the system determines exactly what legal instrument this claim actually is. (A receivable under existing trade-finance law. A debt security under SEBI's municipal bond regulations.) This step ensures we are never inventing a new, legally ambiguous category of asset.
4. **Issuance** — a digital claim record, following the shared data format described in Part B.2, is created and permanently written onto the Drunix ledger.
5. **Distribution** — the claim is offered to eligible buyers only; the system automatically checks each potential buyer's KYC/AML eligibility status before allowing them to purchase.
6. **Settlement (primary, via DvP)** — the buyer's money and the claim's ownership transfer simultaneously, orchestrated by Citi, exactly as described in Part B.4.
7. **Servicing** — ongoing management of the claim throughout its life: collecting Tata Motors' eventual ₹1 crore payment and correctly routing it to whoever currently owns the invoice; collecting Chennai's water-charge revenue and distributing annual interest to whoever currently owns each bond unit. Citi performs this role, described fully in Part D.
8. **Secondary transfer (optional)** — if a current owner wants to exit early, they can sell to another eligible buyer, following the exact same DvP mechanism described in Part B.4, with the ledger's ownership record updated accordingly.
9. **Collateral use (optional)** — a currently-owned, unencumbered claim can be pledged as security for a separate loan, with the ledger automatically locking it so it cannot also be sold or pledged elsewhere at the same time.
10. **Redemption / retirement** — when Tata Motors finally pays the invoice in full, or when Chennai's bond reaches maturity and pays back the principal, the digital claim is permanently marked as closed and retired on the ledger, so it can never be reused, resold, or pledged again.

---

# PART D — CITI'S ROLE AND STRATEGIC POSITIONING, IN FULL DETAIL

## D.1 What Citi does not do in this system

Citi does not own, build, or operate the investor-facing marketplace application. Citi does not decide which invoices or bonds get listed. Citi is not a consumer-facing fintech company in this architecture. This distinction matters because it keeps Citi inside its actual regulatory and business strengths, rather than asking it to behave like a startup.

## D.2 What Citi DOES do — four concrete, revenue-generating roles

**Role 1 — Regulated cash settlement agent**

Every time money needs to move — the original financing payment, a secondary sale, an interest payment, a final redemption — Citi is the regulated bank that actually holds, reserves, releases, and moves the real Indian Rupees, and legally guarantees the DvP (simultaneous money-and-ownership transfer) described in Part B.4.

**Role 2 — Custodian**

Citi maintains the authoritative, legally recognized record of exactly which institutional or individual client legally owns which digital claim, keeping each client's holdings properly segregated and protected, and able to produce official statements and records for audits.

**Role 3 — Asset servicer**

When Tata Motors eventually pays SteelCo's invoice, or when Chennai's water-treatment revenue comes in, Citi is the party that receives that real-world payment, matches it to the correct claim on the ledger, calculates exactly how much each current claim-holder is entitled to, deducts any applicable fees or taxes, and distributes the correct amount to each holder — fully automatically, instead of a manual registrar process.

**Role 4 — Collateral agent**

If an institution wants to use its already-owned, verified claims (invoices, bond units) as security for a separate loan, Citi verifies there is no existing conflicting claim on it, locks it on the ledger so it cannot be double-used, and releases the lock once the separate loan is repaid.

## D.3 Why this is not a new or risky ask for Citi — it is their own stated 2030 direction

Citi has already publicly described exactly this direction in its own research and announced products:

- **“Tokenization 2030”** — Citi's own published research explicitly frames the next decade of transaction banking around tokenized settlement, custody, and capital-market efficiency, as a core banking business line, not as speculative cryptocurrency activity.
- **“Citi Token Services for Cash”** — an already-existing Citi product enabling near-real-time, 24/7 movement of liquidity between Citi's own branches globally, specifically designed so that clients never need to hold public cryptocurrency or manage separate crypto wallets.
- **“Citi Token Services for Trade”** — an already-existing Citi product aimed at reducing trade transaction processing time from multiple days down to minutes.
- **“Custody” (announced 2026)** — Citi's own newly announced custody platform, explicitly focused on near-real-time custody, instant settlement, and real-time asset servicing, operating across more than 160 markets, backed by more than $2 billion of annual platform investment by Citi.

Our proposal is the concrete, India-specific proving ground for exactly this already-stated direction. We are not asking Citi to build something unfamiliar or speculative — we are proposing that Citi apply its own existing Token Services and Custody+ capabilities to a new, large, previously-untapped category of Indian assets (MSME receivables and municipal bonds first, with more asset classes following, described fully in Part H).

## D.4 Why Citi strategically benefits beyond just transaction fees

By becoming the trusted settlement-and-custody layer across **multiple, unrelated** asset classes (invoices today, municipal bonds today, and eventually warehouse receipts, infrastructure debt, treasury bills, commodities, and real estate), Citi becomes the **default institutional partner** that every future asset class on this rail needs — rather than each new use case needing to separately negotiate its own banking relationship. This positions Citi ahead of competing global custody banks specifically inside India's asset-tokenization space, at the exact moment India's regulator IFSCA is actively drafting the rules that will govern this space — meaning early, credible participation gives Citi real influence over how those rules get written, rather than having to adapt to rules written without its input later.

---

# PART E — NPCI'S ROLE AND STRATEGIC POSITIONING, IN FULL DETAIL

## E.1 NPCI's exact role — infrastructure operator and standards-setter, never the application owner

This mirrors precisely how NPCI operates UPI today: NPCI does not own any bank's customer-facing app, and it does not decide what any individual transaction is for. It operates the **shared switch and the shared standard** that every bank's app must correctly speak in order to participate. Our proposal gives NPCI the exact same role, one layer up — operating the shared Drunix-based ledger and defining the shared data format (described in Part B.2) and shared rules (described in Part B.2, Layer 3) that every participating bank, originator, and verifier must use.

## E.2 Concretely, what NPCI provides

1. **The permissioned network itself** — the actual running Drunix infrastructure that banks, Citi, originators, verifiers, and regulator-observers connect to as nodes.
2. **The common technical standard** — the exact shared format every asset's record must follow (Asset ID, ownership history, lien status, and so on, as shown in Part B.2), so that a bank's system built to handle invoices can, with no redesign, also correctly read and process a municipal bond record, because both follow the identical structure.
3. **Neutral, non-exclusive governance** — because NPCI (not any single bank) operates the shared standard, multiple banks beyond Citi can eventually also act as financiers, custodians, or settlement agents on the same rail, using the same rules. This directly addresses a concern Indian regulators (specifically RBI) have already publicly raised about concentration risk — the risk of one single institution controlling an entire critical financial system. By keeping the standard open and NPCI-operated, we prevent that concentration risk by design, which makes this a stronger, more fundable pitch to regulators than a single-bank-owned, closed platform would be.

## E.3 Why this benefits NPCI strategically

NPCI's foundational mission has always been building shared, population-scale financial infrastructure for India (UPI for payments, RuPay for cards, FASTag for tolls, Bharat BillPay for bill payments). NPCI has already open-sourced Drunix specifically as an enterprise-grade distributed ledger framework, signalling institutional intent to extend its mission beyond moving money into supporting broader distributed-ledger-based financial applications. Our proposal gives NPCI a credible, concrete, population-scale use case for Drunix — extending its proven **“shared rail, not shared app”** model from payments into asset ownership and settlement, which is a natural and strategically consistent next step for the organization, not a departure from its mission.

---

# PART F — HOW FRAUD AND RISK ARE ACTUALLY HANDLED

## F.1 The most important principle to understand first: what the ledger can and cannot do

The ledger can reliably guarantee that a recorded fact has not been secretly changed, and that the same claim has not been used twice. The ledger **cannot independently discover whether a real-world fact is true** — for example, it cannot, by itself, know whether SteelCo's goods were genuinely delivered to Tata Motors, or whether Chennai's construction milestone was genuinely completed. That real-world truth must come from an accountable, named, legally liable party (Tata Motors' own acknowledgment system, an independent project auditor) and is then permanently and tamper-evidently recorded. This distinction — the ledger preserves submitted facts perfectly, but does not independently verify real-world truth — must always be stated honestly, because claiming otherwise is both inaccurate and is exactly the kind of overclaim that experienced reviewers will immediately challenge.

## F.2 Specific fraud patterns and exactly how each is addressed

| Fraud pattern | How it happens today | How the rail prevents or reduces it |
|---|---|---|
| **Duplicate / double financing** | A supplier presents the same genuine invoice to two different banks and collects financing twice against one real future payment | The ledger's shared lien-status field is checked automatically and instantly before any new financing is approved; once pledged, a second attempt is automatically and immediately rejected by the system itself, with no manual cross-checking required |
| **Fake invoice (goods never actually delivered)** | A supplier fabricates a fake invoice for goods that were never produced or shipped | The invoice only becomes “verified” on the ledger once the named buyer (e.g., Tata Motors) digitally acknowledges it; an unacknowledged invoice is clearly marked as unverified, and financiers can choose not to finance unverified claims |
| **Retroactive record tampering** | In paper or simple database systems, a dishonest insider can quietly alter a past record (e.g., change who owns an asset, or erase a pledge) | Every entry on the ledger is cryptographically linked to the entry before it, so altering any past record would break this chain in a way that is immediately detectable by every other participant on the network |
| **Unauthorized or ineligible buyers** | An entity that is not legally allowed to hold a particular type of financial instrument (due to KYC/AML failure, sanctions, or investor-category restrictions) manages to acquire it anyway | Every transfer is automatically checked against KYC/AML and eligibility rules before it is allowed to execute; an ineligible buyer's transaction is rejected by the system itself before any money or ownership moves |
| **Payment without delivery, or delivery without payment** | In a sale, one party pays but does not receive the asset, or delivers the asset but is not paid, due to timing gaps or counterparty failure | The Delivery-versus-Payment (DvP) mechanism described in Part B.4 makes the exchange of money and ownership a single, indivisible action — either both happen together, or neither happens at all |
| **Misuse of raised funds (specifically relevant to the municipal bond example)** | Money raised for one stated purpose (e.g., a water-treatment plant) is spent on something else, or released before work is actually done | Fund disbursement can be tied directly to verified milestones recorded on the ledger by an independent auditor or inspector, so money is released in stages only as each milestone is confirmed, rather than being handed over in one lump sum |

## F.3 The honest limits of this system, stated explicitly

We intentionally and openly acknowledge what this system does not solve, because acknowledging real limits is what makes the rest of the claims credible:

- **Tokenization does not, by itself, create liquidity.** A claim can be perfectly recorded and instantly transferable, and still have no willing buyers if nobody wants it. Liquidity ultimately still depends on having enough genuine, informed investors who trust the underlying asset.
- **Tokenization does not replace the need for real-world verification.** If the named verifying party (e.g., Tata Motors, or a project auditor) is dishonest or colludes in the fraud, the ledger will faithfully and permanently record the false information it is given. The system's integrity still depends on real, legally accountable verifiers performing their job honestly — exactly as the existing financial system already depends on this today.
- **Splitting a large asset into many small, tradeable pieces can itself trigger securities regulation.** Turning a ₹500 crore municipal bond into many small retail-affordable units is very likely to count as issuing a regulated security under Indian law, and must be structured accordingly from day one, not treated as an afterthought.
- **Faster settlement reduces the time available to catch mistakes.** Because DvP makes transactions final and instantaneous, there is less opportunity to detect and reverse an honest error after the fact compared to a slower, multi-day manual process — this trade-off must be managed with strong checks **before** a transaction executes, since reversing it afterward is much harder by design.

---

# PART G — LEGAL AND REGULATORY POSITIONING, IN FULL DETAIL

## G.1 The core legal principle: we never invent a new category of asset

Every single digital claim issued on this rail is explicitly mapped to an **already-existing** type of legal instrument recognized under Indian law. We do not create a new, legally ambiguous category called “a token.” Instead:

- An invoice-based claim is legally structured as a **receivable**, following the same legal framework that already governs instruments like those used in India's existing Trade Receivables Discounting System platforms.
- A municipal bond unit is structured as a **debt security**, following SEBI's existing regulations that already govern municipal bond issuance.
- Depending on the specific structure chosen, a claim might instead legally be a **beneficial interest in a trust or a special-purpose vehicle (SPV)** that holds the underlying asset, or simply a **collateral/security interest** (a pledge) rather than full ownership.

The digital record on the ledger is always a **faithful, synchronized mirror** of an underlying legal right that is separately and independently enforceable in Indian courts — the ledger makes that right easier to verify, transfer, and service, but the ledger itself is never the sole source of legal truth; the underlying legal documentation always remains authoritative.

## G.2 Which regulator governs which part of this system

| Regulator | What they govern in this system |
|---|---|
| **RBI (Reserve Bank of India)** | Payment settlement rules, bank and NBFC lending activity, and systemic concerns like interoperability and concentration risk (which our NPCI-operated, non-exclusive standard directly addresses, as explained in Part E.2) |
| **SEBI (Securities and Exchange Board of India)** | Anything that is legally classified as a security — specifically, fractional municipal bond units and any secondary trading of them; our bond use case is deliberately designed to operate inside SEBI's existing municipal debt securities framework from the start |
| **IFSCA (International Financial Services Centres Authority)** | Has already published official consultation papers specifically focused on the tokenization of real-world assets, covering issuance, custody, trading, clearing, settlement, and risk management; our entire architecture is designed as a concrete, workable answer to this already-active regulatory consultation, not a hypothetical proposal made in a vacuum |
| **Data Protection Board (under India's DPDPA Act)** | Governs how personal data collected during KYC and investor onboarding must be handled, stored, and protected; every part of this system that touches personal identity data is designed to comply with this law from the start |
| **Registrar of Companies / Municipal authorities** | Remain the final, authoritative legal record for underlying company and municipal obligations; the ledger is always a synchronized mirror of this legal reality, never a replacement for it |

## G.3 How disputes and liability are handled

Every organization that operates a node on the rail (a bank, an originator, a verifier) is contractually and legally liable for whatever it attests to on the ledger, in exactly the same way it would already be liable today for a false statement made on paper. The ledger does not create new liability or remove existing liability — it makes it far easier to prove, after the fact, exactly which organization attested to which specific fact, which should make disputes faster and cheaper to resolve, not slower or more complicated. Jurisdiction and dispute-resolution procedures for any disagreement follow whatever legal framework already governs that specific type of underlying asset (existing commercial law for invoice disputes, SEBI's existing debt-securities dispute framework for bond disputes) — we do not propose any new, separate “blockchain court” or alternative legal system.

---

# PART H — HOW FUTURE ASSET TYPES PLUG IN WITHOUT CHANGING ANYTHING

This is one of the most important technical and business points in the entire proposal, so it deserves its own dedicated section.

## H.1 Why this is possible at all

As explained in Part B.2 (Layer 2), every single claim on the rail — regardless of what real-world asset it represents — is stored using the exact same underlying structure: an Asset ID, a current owner, an obligor, a due date, a verification status, a lien status, transfer restrictions, and a complete ownership history. The lifecycle every claim passes through (Part C.2's ten stages: origination, verification, legal wrapping, issuance, distribution, settlement, servicing, secondary transfer, collateral use, redemption) is also identical regardless of asset type.

This means that adding a new asset type to the rail is **not** a software re-engineering project. It is a much smaller, much faster exercise of answering two questions for the new asset type:

1. **Who is the accountable verifier for this new asset type, and what specific real-world fact are they confirming?** (For a warehouse receipt: the licensed warehouse operator confirms the quantity and quality of stored grain. For infrastructure debt: an independent engineer confirms a project has reached commercial operation. For a treasury bill: this is already a well-established, government-backed instrument requiring comparatively simple verification. For real estate: a land registry or title-verification authority confirms clear legal ownership.)
2. **What existing legal instrument does this new asset's claim map to?** (A warehouse receipt maps to existing warehouse-receipt financing law. Infrastructure debt maps to existing project-finance debt instruments. A treasury bill is already a standard government security. A real-estate claim maps to a structured ownership or beneficial-interest instrument under existing property and securities law.)

Once these two questions are answered for a new asset type, that asset type can be issued, verified, settled, serviced, and redeemed using **the exact same underlying ledger, the exact same smart-contract enforcement logic, and the exact same Citi settlement-and-custody relationship** that already handles invoices and municipal bonds. Nothing about the core rail needs to be rebuilt.

## H.2 Why this matters enormously for the business case

This is precisely what turns this proposal from **“a useful tool for two specific asset types”** into genuine, durable, large-scale infrastructure. Every additional asset type that plugs into the rail in the future drives more transaction volume flowing through the exact same settlement, custody, and servicing relationship with Citi, and through the exact same standards-governed role held by NPCI — meaning the value of the rail, and the revenue it generates for Citi and the broader banking ecosystem, grows with each new asset type added, without a proportional increase in the cost of building and maintaining the underlying system. This is the same economic pattern that made UPI itself so valuable over time: the shared rail got more valuable as more types of payments (person-to-person, person-to-merchant, bill payments, toll payments) were added onto the same underlying infrastructure, without needing a new underlying payment system for each one.

## H.3 The concrete future roadmap this enables

- **Phase 1 (what we build and demonstrate first):** MSME invoices and municipal bonds, proving the rail works for both a very short-duration, institution-facing asset and a long-duration, retail-facing asset.
- **Phase 2:** Warehouse receipts (helping farmers and commodity holders access financing without selling goods immediately at low prices) and infrastructure debt for already-operational projects with predictable revenue (such as an existing solar farm with a signed power-purchase agreement).
- **Phase 3:** Treasury bills, broader commodities, and real estate — the full set of asset classes explicitly named in the hackathon's own stated focus areas, each added as an extension of the same underlying rail rather than as a separate, newly built system.

---

# PART I — WHAT EVERYONE ACTUALLY GETS OUT OF THIS, SUMMARIZED CLEARLY

| Stakeholder | What they get |
|---|---|
| **SteelCo and other MSMEs** | Cash from their invoices in a much shorter time, at a smaller discount, because duplicate-financing checks and buyer-verification happen once, fast, and are reused by every bank |
| **Retail investors (ordinary citizens)** | The ability to invest small, affordable amounts into previously institution-only assets like municipal bonds, with a genuine, fast way to exit early if they need their money back |
| **Chennai and other municipal/government bodies** | Lower borrowing costs, because a larger, more confident pool of investors (institutional and retail) is willing to lend; and higher public trust, because fund disbursement is tied to verified milestones rather than released as an unaccountable lump sum |
| **Traditional banks and NBFCs** | Lower underwriting and verification costs, because they can rely on a shared, already-verified claims registry instead of independently re-investigating every single claim from scratch, which in turn lets them profitably serve smaller, previously unprofitable customers |
| **Citi** | New, large-scale, recurring fee revenue from settlement, custody, and asset-servicing activity across multiple asset classes and thousands of individual claims — not a one-time deal, but an ongoing, scalable business line directly aligned with Citi's own already-published 2030 Token Services and Custody+ products |
| **NPCI** | A credible, population-scale extension of its national-infrastructure mission from moving money (UPI) to moving verified asset claims, using its own open-sourced Drunix technology, while avoiding the single-institution concentration risk that regulators have flagged |
| **Regulators (RBI, SEBI, IFSCA)** | A more transparent, better-audited financial system with a complete, tamper-evident record of every claim's history, without losing any of their existing regulatory authority — and, specifically for IFSCA, a concrete, workable answer to their own already-published consultation on real-world-asset tokenization |

---

# PART J — ONE-PAGE SUMMARY FOR ANYONE WHO ONLY READS THIS SECTION

India can move **money** instantly through UPI, but it cannot move **claims** — invoices, bonds, and other legal rights to future payment — with the same speed, trust, or low cost. This gap forces every bank, every time, to manually re-verify facts that have often already been verified elsewhere, which is the real, hidden source of financing delay and cost across the Indian economy.

We propose a shared, permissioned ledger (built on NPCI's Drunix framework) that records every claim using one common structure and one common lifecycle, so that completely different asset types — a 90-day MSME invoice and a 15-year municipal bond — can be issued, verified, financed, settled, serviced, resold, and redeemed on the exact same underlying system, with no need to rebuild anything for each new asset type added later.

Citi's role is to be the regulated settlement agent, custodian, and asset servicer that makes the real movement of Indian Rupees legally binding and simultaneous with the transfer of ownership — a role directly consistent with Citi's own already-published “Tokenization 2030” strategy and its existing Token Services and Custody products. NPCI's role is to operate the shared, neutral infrastructure and technical standard that every bank, originator, and verifier connects to — exactly the same role it already plays for UPI, extended from payments to asset ownership.

Every claim remains mapped to an already-existing, well-understood legal instrument, every regulator keeps its full existing authority, and the system is explicit about what it can and cannot guarantee — it proves that recorded facts have not been tampered with or duplicated, but it still depends on honest, accountable, real-world verifiers to establish the underlying truth in the first place.

The result is lower financing costs for small businesses, lower borrowing costs for municipalities, new investment access for ordinary retail investors, and a new, large, durable, recurring revenue business for Citi and the broader Indian banking ecosystem — all running on one shared rail that future asset classes (warehouse receipts, infrastructure debt, treasury bills, commodities, real estate) can plug into without any fundamental redesign.
