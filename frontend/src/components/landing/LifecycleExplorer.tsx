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
  Sparkles,
  ArrowRight,
} from "lucide-react";

interface Stage {
  number: string;
  name: string;
  shortDesc: string;
  invoiceExample: string;
  bondExample: string;
  icon: any;
  color: string;
  legalAnchor: string;
}

const STAGES: Stage[] = [
  {
    number: "01",
    name: "Origination",
    shortDesc: "Creation of the legally binding real-world claim.",
    invoiceExample: "SteelCo delivers ₹1 Cr automotive steel to Tata Motors with 90-day payment term.",
    bondExample: "Chennai Municipal Corporation authorises ₹500 Cr bond for water-treatment infrastructure.",
    icon: FileText,
    color: "#38bdf8",
    legalAnchor: "Commercial Sales of Goods Act / Municipal Council Resolution",
  },
  {
    number: "02",
    name: "Verification",
    shortDesc: "Accountable, legally liable entity attests to real-world delivery / milestone.",
    invoiceExample: "Tata Motors digitally acknowledges delivery challan and e-way bill validity.",
    bondExample: "Independent engineer certifies completion of Phase 1 water treatment piping.",
    icon: ShieldCheck,
    color: "#34d399",
    legalAnchor: "Digital Signature Act (IT Act 2000) & Auditor Attestation",
  },
  {
    number: "03",
    name: "Legal Wrapping",
    shortDesc: "Mapping claim to existing recognized Indian financial instrument (no synthetic tokens).",
    invoiceExample: "Structured as an actionable Trade Receivable under Trade Receivables Discounting norms.",
    bondExample: "Structured as an official Debt Security under SEBI (Issue and Listing of Municipal Debt) Regulations.",
    icon: Scale,
    color: "#a78bfa",
    legalAnchor: "SEBI / RBI Regulatory Frameworks",
  },
  {
    number: "04",
    name: "Ledger Issuance",
    shortDesc: "Permanent, immutable record minted to NPCI Drunix distributed ledger.",
    invoiceExample: "Invoice claim asset minted with unencumbered status (FREE) on tasr-claims-channel.",
    bondExample: "1,000,000 units @ ₹5,000 face value registered with Raft consensus endorsement.",
    icon: Cpu,
    color: "#2dd4bf",
    legalAnchor: "NPCI Drunix Enterprise Hyperledger Fabric World State",
  },
  {
    number: "05",
    name: "Distribution",
    shortDesc: "Offer displayed only to KYC/AML-verified eligible financiers or retail buyers.",
    invoiceExample: "Discovered by Citibank and approved NBFCs; duplicate-financing locked.",
    bondExample: "Offered to public retail citizens (e.g. Priya Capital) in ₹5,000 fractional units.",
    icon: Users,
    color: "#f59e0b",
    legalAnchor: "DPDPA Compliant KYC & Onboarding Registry",
  },
  {
    number: "06",
    name: "DvP Settlement",
    shortDesc: "Indivisible simultaneous transfer of real bank INR and digital claim title.",
    invoiceExample: "Citi releases ₹70,00,000 to SteelCo; title transfers to Citi custody instantaneously.",
    bondExample: "Investor pays ₹5,000 via Citi hold; 1 bond unit credited to investor portfolio.",
    icon: Repeat,
    color: "#10b981",
    legalAnchor: "BIS Standard Delivery-versus-Payment via Regulated Citi Core",
  },
  {
    number: "07",
    name: "Servicing",
    shortDesc: "Automated routing of collections, interest coupons, and tax deductions.",
    invoiceExample: "Tata Motors pays ₹1 Cr at 90 days; Citi servicer automatically credits owner.",
    bondExample: "Water user fee revenue collected; 8.00% annual coupon auto-distributed to all unit holders.",
    icon: TrendingUp,
    color: "#38bdf8",
    legalAnchor: "Citi Token Services for Trade & Servicing Engine",
  },
  {
    number: "08",
    name: "Secondary Transfer",
    shortDesc: "Liquid peer-to-peer resale with instant ownership updating on ledger.",
    invoiceExample: "Financier resells receivable tranche to another institution before maturity.",
    bondExample: "Priya sells 20 bond units to another citizen on TASR secondary market @ ₹5,100.",
    icon: RefreshCw,
    color: "#ec4899",
    legalAnchor: "Secondary Market Liquidity Rail without Issuing Municipal Approval",
  },
  {
    number: "09",
    name: "Collateral Pledge",
    shortDesc: "Pledging verified claims for working-capital credit without transferring ownership.",
    invoiceExample: "MSME pledges verified invoice to obtain an overdraft; Drunix sets status: PLEDGED.",
    bondExample: "Bondholder pledges bond units as margin security with a depository.",
    icon: Lock,
    color: "#eab308",
    legalAnchor: "Citi Collateral Agent & Drunix Multi-Party Encumbrance Lock",
  },
  {
    number: "10",
    name: "Redemption & Retirement",
    shortDesc: "Final repayment completed; digital claim permanently retired to prevent reuse.",
    invoiceExample: "Tata Motors settles invoice in full; claim record marked SETTLED and retired.",
    bondExample: "15-year maturity reached; Chennai repays ₹5,000 principal per unit; bond retired.",
    icon: CheckCircle,
    color: "#64748b",
    legalAnchor: "Permanent Cryptographic Decommissioning (No Re-Pledging)",
  },
];

export const LifecycleExplorer: React.FC = () => {
  const [activeIdx, setActiveIdx] = useState<number>(0);
  const activeStage = STAGES[activeIdx];
  const Icon = activeStage.icon;

  return (
    <div className="py-8">
      <div className="text-center max-w-2xl mx-auto mb-10">
        <span className="px-3 py-1 rounded-full text-[10px] font-bold uppercase tracking-wider bg-teal-500/10 text-teal-400 border border-teal-500/30 inline-flex items-center gap-1.5 mb-3">
          <Sparkles size={12} /> Architectural Breakthrough
        </span>
        <h2 className="text-2xl md:text-4xl font-extrabold text-white tracking-tight">
          One Universal 10-Stage Lifecycle
        </h2>
        <p className="text-xs md:text-sm text-slate-400 mt-2">
          Why build separate apps for invoices and municipal debt? On Project Harvey, the exact same lifecycle rules
          power 90-day trade receivables, 15-year municipal bonds, and future real-world assets.
        </p>
      </div>

      {/* Stage Navigator Horizontal Scroller */}
      <div className="flex gap-2 overflow-x-auto pb-4 no-scrollbar mb-6 px-2">
        {STAGES.map((s, idx) => {
          const StageIcon = s.icon;
          const isSelected = idx === activeIdx;
          return (
            <button
              key={s.number}
              onClick={() => setActiveIdx(idx)}
              className={`flex-shrink-0 flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl border text-xs font-semibold transition-all ${
                isSelected
                  ? "bg-slate-800 text-white border-teal-500/50 shadow-[0_0_20px_rgba(20,184,166,0.25)]"
                  : "bg-slate-900/60 text-slate-400 border-white/5 hover:bg-slate-800/60 hover:text-slate-200"
              }`}
            >
              <span
                className="w-5 h-5 rounded-md flex items-center justify-center text-[10px] font-mono font-bold"
                style={{
                  backgroundColor: isSelected ? s.color : "rgba(255,255,255,0.06)",
                  color: isSelected ? "#ffffff" : s.color,
                }}
              >
                {s.number}
              </span>
              <span>{s.name}</span>
            </button>
          );
        })}
      </div>

      {/* Active Stage Detailed Card */}
      <div className="rounded-2xl bg-gradient-to-b from-slate-900/90 to-[#0b1325] border border-white/10 p-6 md:p-8 shadow-2xl relative overflow-hidden">
        <div
          className="absolute -top-24 -right-24 w-72 h-72 rounded-full blur-3xl opacity-20 pointer-events-none"
          style={{ backgroundColor: activeStage.color }}
        />

        <div className="grid lg:grid-cols-12 gap-6 items-center">
          {/* Left Column: Stage Summary */}
          <div className="lg:col-span-5 space-y-4">
            <div className="flex items-center gap-3">
              <div
                className="w-12 h-12 rounded-xl flex items-center justify-center text-white shadow-lg"
                style={{ backgroundColor: activeStage.color }}
              >
                <Icon size={24} />
              </div>
              <div>
                <span className="text-xs font-mono tracking-widest uppercase font-bold text-slate-400">
                  Stage {activeStage.number} of 10
                </span>
                <h3 className="text-2xl font-bold text-white tracking-tight">{activeStage.name}</h3>
              </div>
            </div>

            <p className="text-sm text-slate-300 leading-relaxed">{activeStage.shortDesc}</p>

            <div className="p-3 rounded-xl bg-white/[0.04] border border-white/5 text-xs">
              <div className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider mb-1">
                Legal & Compliance Anchor
              </div>
              <div className="text-teal-300 font-medium font-mono text-[11px]">{activeStage.legalAnchor}</div>
            </div>

            <div className="flex items-center gap-2 pt-2">
              <button
                onClick={() => setActiveIdx((prev) => (prev > 0 ? prev - 1 : STAGES.length - 1))}
                className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-slate-800 text-slate-300 hover:text-white border border-white/10 transition"
              >
                &larr; Previous Stage
              </button>
              <button
                onClick={() => setActiveIdx((prev) => (prev < STAGES.length - 1 ? prev + 1 : 0))}
                className="px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-teal-600 text-white hover:bg-teal-500 transition flex items-center gap-1 font-bold shadow"
              >
                Next Stage <ArrowRight size={13} />
              </button>
            </div>
          </div>

          {/* Right Column: Comparative Asset Examples */}
          <div className="lg:col-span-7 grid sm:grid-cols-2 gap-4">
            {/* Example 1: MSME Invoice */}
            <div className="rounded-xl bg-[#080d19]/80 border border-teal-500/20 p-5 relative overflow-hidden group hover:border-teal-500/40 transition">
              <div className="flex items-center justify-between pb-3 mb-3 border-b border-white/10">
                <span className="text-[10px] font-bold uppercase tracking-wider text-teal-400 font-mono">
                  Example 1: MSME Invoice
                </span>
                <span className="text-[10px] text-slate-400 font-mono">90-Day Term</span>
              </div>
              <div className="font-bold text-sm text-white mb-1.5">SteelCo &rarr; Tata Motors</div>
              <p className="text-xs text-slate-300 leading-relaxed">{activeStage.invoiceExample}</p>
              <div className="mt-4 pt-3 border-t border-white/5 flex items-center justify-between text-[10px] text-teal-400/80 font-mono">
                <span>Asset: INV-2026-0143</span>
                <span>₹72.5 Lakh</span>
              </div>
            </div>

            {/* Example 2: Municipal Bond */}
            <div className="rounded-xl bg-[#080d19]/80 border border-blue-500/20 p-5 relative overflow-hidden group hover:border-blue-500/40 transition">
              <div className="flex items-center justify-between pb-3 mb-3 border-b border-white/10">
                <span className="text-[10px] font-bold uppercase tracking-wider text-blue-400 font-mono">
                  Example 2: Municipal Bond
                </span>
                <span className="text-[10px] text-slate-400 font-mono">15-Year Term</span>
              </div>
              <div className="font-bold text-sm text-white mb-1.5">Chennai Water Facility</div>
              <p className="text-xs text-slate-300 leading-relaxed">{activeStage.bondExample}</p>
              <div className="mt-4 pt-3 border-t border-white/5 flex items-center justify-between text-[10px] text-blue-400/80 font-mono">
                <span>Asset: MUN-CHN-2041</span>
                <span>₹500 Crore</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
