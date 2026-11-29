import React, { useState } from "react";
import {
  FileText,
  ShieldCheck,
  Scale,
  Cpu,
  Users,
  Repeat,
  RefreshCw,
  Lock,
  CheckCircle,
  TrendingUp,
  ArrowRight,
} from "lucide-react";

interface Stage {
  number: string;
  name: string;
  shortDesc: string;
  invoiceExample: string;
  bondExample: string;
  icon: React.ElementType;
  legalAnchor: string;
}

const STAGES: Stage[] = [
  {
    number: "01",
    name: "Origination",
    shortDesc: "The legally binding real-world claim comes into existence.",
    invoiceExample: "SteelCo delivers ₹1 Cr of automotive steel to Tata Motors on 90-day terms.",
    bondExample: "Chennai Municipal Corporation authorises a ₹500 Cr bond for water treatment.",
    icon: FileText,
    legalAnchor: "Commercial Sales of Goods Act / Municipal Council Resolution",
  },
  {
    number: "02",
    name: "Verification",
    shortDesc: "An accountable, legally liable party attests to delivery.",
    invoiceExample: "Tata Motors acknowledges the delivery challan and e-way bill.",
    bondExample: "An independent engineer certifies completion of phase-one piping.",
    icon: ShieldCheck,
    legalAnchor: "IT Act 2000 digital signature and auditor attestation",
  },
  {
    number: "03",
    name: "Legal wrapping",
    shortDesc: "The claim is mapped to a recognised Indian financial instrument, not a synthetic token.",
    invoiceExample: "Structured as an actionable trade receivable under discounting norms.",
    bondExample: "Structured as a debt security under the SEBI municipal debt regulations.",
    icon: Scale,
    legalAnchor: "SEBI and RBI regulatory frameworks",
  },
  {
    number: "04",
    name: "Ledger issuance",
    shortDesc: "A permanent, immutable record is written to the Drunix ledger.",
    invoiceExample: "The receivable is minted with unencumbered status on tasr-claims-channel.",
    bondExample: "1,000,000 units at ₹5,000 face value registered under Raft consensus.",
    icon: Cpu,
    legalAnchor: "NPCI Drunix Enterprise Hyperledger Fabric world state",
  },
  {
    number: "05",
    name: "Distribution",
    shortDesc: "The offer is shown only to KYC and AML verified participants.",
    invoiceExample: "Discovered by Citibank and approved NBFCs; duplicate financing locked.",
    bondExample: "Offered to retail citizens in ₹5,000 fractional units.",
    icon: Users,
    legalAnchor: "DPDPA compliant KYC and onboarding registry",
  },
  {
    number: "06",
    name: "DvP settlement",
    shortDesc: "Bank money and claim title transfer together, or not at all.",
    invoiceExample: "Citi releases ₹70,00,000 to SteelCo; title moves to Citi custody.",
    bondExample: "The investor pays ₹5,000 from a Citi hold; one unit is credited.",
    icon: Repeat,
    legalAnchor: "BIS delivery-versus-payment standard via regulated Citi core",
  },
  {
    number: "07",
    name: "Servicing",
    shortDesc: "Collections, coupons, and tax deductions are routed automatically.",
    invoiceExample: "Tata Motors pays ₹1 Cr at 90 days; the servicer credits the owner.",
    bondExample: "Water user fees are collected and the 8.00% coupon is distributed.",
    icon: TrendingUp,
    legalAnchor: "Citi token services for trade and servicing engine",
  },
  {
    number: "08",
    name: "Secondary transfer",
    shortDesc: "Holders resell peer to peer, and ownership updates on the ledger instantly.",
    invoiceExample: "A financier resells a receivable tranche before maturity.",
    bondExample: "Priya sells 20 units to another citizen at ₹5,100 on the secondary market.",
    icon: RefreshCw,
    legalAnchor: "Secondary market liquidity without fresh municipal approval",
  },
  {
    number: "09",
    name: "Collateral pledge",
    shortDesc: "Verified claims secure working capital without transferring ownership.",
    invoiceExample: "An MSME pledges a verified invoice for an overdraft; status becomes pledged.",
    bondExample: "A bondholder pledges units as margin with a depository.",
    icon: Lock,
    legalAnchor: "Citi collateral agency and Drunix encumbrance lock",
  },
  {
    number: "10",
    name: "Redemption",
    shortDesc: "Final repayment is made and the claim is retired so it cannot be reused.",
    invoiceExample: "Tata Motors settles in full; the record is marked settled and retired.",
    bondExample: "At maturity Chennai repays ₹5,000 per unit and the bond is retired.",
    icon: CheckCircle,
    legalAnchor: "Permanent decommissioning, with no re-pledging",
  },
];

export const LifecycleExplorer: React.FC = () => {
  const [activeIdx, setActiveIdx] = useState<number>(0);
  const activeStage = STAGES[activeIdx];
  const Icon = activeStage.icon;

  return (
    <div>
      <div className="section-head">
        <span className="kicker">Architectural note</span>
        <h2>One lifecycle, ten stages</h2>
        <p>
          Why build separate systems for invoices and municipal debt? The same rules run 90-day receivables,
          15-year bonds, and whatever is tokenised next.
        </p>
      </div>

      <div className="stage-tabs" role="tablist" aria-label="Lifecycle stages">
        {STAGES.map((s, idx) => (
          <button
            key={s.number}
            role="tab"
            id={`stage-tab-${s.number}`}
            aria-selected={idx === activeIdx}
            aria-controls="stage-panel"
            onClick={() => setActiveIdx(idx)}
            className="stage-tab"
          >
            <span className="n">{s.number}</span>
            {s.name}
          </button>
        ))}
      </div>

      <div
        className="lifecycle-sheet"
        id="stage-panel"
        role="tabpanel"
        aria-labelledby={`stage-tab-${activeStage.number}`}
      >
        <div className="lifecycle-main">
          <div className="flex items-start justify-between gap-4">
            <span className="stage-number">{activeStage.number}</span>
            <Icon size={20} className="text-slate-400 mt-1" aria-hidden="true" />
          </div>

          <h3>{activeStage.name}</h3>
          <p>{activeStage.shortDesc}</p>

          <div className="anchor-note">
            <span>Legal anchor</span>
            {activeStage.legalAnchor}
          </div>

          <div className="flex items-center gap-2 mt-5">
            <button
              className="btn"
              onClick={() => setActiveIdx((prev) => (prev > 0 ? prev - 1 : STAGES.length - 1))}
            >
              Previous
            </button>
            <button
              className="btn btn-primary"
              onClick={() => setActiveIdx((prev) => (prev < STAGES.length - 1 ? prev + 1 : 0))}
            >
              Next stage <ArrowRight size={12} />
            </button>
          </div>
        </div>

        <div className="lifecycle-examples">
          <div className="example">
            <div className="example-head">
              <b>MSME invoice</b>
              <span>90-day term</span>
            </div>
            <h4>SteelCo → Tata Motors</h4>
            <p>{activeStage.invoiceExample}</p>
            <div className="example-foot">
              <span>INV-2026-0143</span>
              <span>₹72.5 lakh</span>
            </div>
          </div>

          <div className="example">
            <div className="example-head">
              <b>Municipal bond</b>
              <span>15-year term</span>
            </div>
            <h4>Chennai water facility</h4>
            <p>{activeStage.bondExample}</p>
            <div className="example-foot">
              <span>MUN-CHN-2041</span>
              <span>₹500 crore</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
