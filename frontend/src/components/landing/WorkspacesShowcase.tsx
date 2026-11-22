import React, { useState } from "react";
import { LayoutDashboard, Building2, ShieldCheck, Check, ArrowRight, Activity, Wallet, Lock, Sparkles } from "lucide-react";

export const WorkspacesShowcase: React.FC<{ onLaunchWorkspace?: (path: string) => void }> = ({ onLaunchWorkspace }) => {
  const [activeTab, setActiveTab] = useState<"marketplace" | "operations" | "governance">("marketplace");

  return (
    <div className="py-8">
      <div className="text-center max-w-2xl mx-auto mb-10">
        <span className="px-3 py-1 rounded-full text-[10px] font-bold uppercase tracking-wider bg-blue-500/10 text-blue-400 border border-blue-500/30 inline-flex items-center gap-1.5 mb-3">
          <Sparkles size={12} /> Architectural Cohesion
        </span>
        <h2 className="text-2xl md:text-4xl font-extrabold text-white tracking-tight">
          One App. Three Unified Workspaces.
        </h2>
        <p className="text-xs md:text-sm text-slate-400 mt-2">
          Hiding buttons is not security. Our backend RBAC enforces cryptographically signed organization boundaries across three specialized views.
        </p>
      </div>

      {/* Tabs */}
      <div className="flex justify-center mb-8">
        <div className="flex p-1.5 bg-slate-900/90 border border-white/10 rounded-2xl max-w-lg w-full">
          <button
            onClick={() => setActiveTab("marketplace")}
            className={`flex-1 flex items-center justify-center gap-2 py-2.5 rounded-xl text-xs font-bold transition-all ${
              activeTab === "marketplace"
                ? "bg-teal-600 text-white shadow-[0_0_20px_rgba(20,184,166,0.3)]"
                : "text-slate-300 hover:text-white"
            }`}
          >
            <LayoutDashboard size={14} /> Asset Marketplace
          </button>
          <button
            onClick={() => setActiveTab("operations")}
            className={`flex-1 flex items-center justify-center gap-2 py-2.5 rounded-xl text-xs font-bold transition-all ${
              activeTab === "operations"
                ? "bg-amber-600 text-white shadow-[0_0_20px_rgba(245,158,11,0.3)]"
                : "text-slate-300 hover:text-white"
            }`}
          >
            <Building2 size={14} /> Citi Operations
          </button>
          <button
            onClick={() => setActiveTab("governance")}
            className={`flex-1 flex items-center justify-center gap-2 py-2.5 rounded-xl text-xs font-bold transition-all ${
              activeTab === "governance"
                ? "bg-purple-600 text-white shadow-[0_0_20px_rgba(168,85,247,0.3)]"
                : "text-slate-300 hover:text-white"
            }`}
          >
            <ShieldCheck size={14} /> Governance & Oversight
          </button>
        </div>
      </div>

      {/* Workspace Display Card */}
      <div className="rounded-2xl bg-gradient-to-b from-slate-900/80 to-[#09101d] border border-white/10 p-6 md:p-8 shadow-2xl">
        {activeTab === "marketplace" && (
          <div className="grid lg:grid-cols-12 gap-8 items-center">
            <div className="lg:col-span-5 space-y-4">
              <span className="px-2.5 py-1 rounded-full text-[10px] font-mono uppercase tracking-wider bg-teal-500/10 text-teal-400 border border-teal-500/30">
                Workspace 01 · Participant Portal
              </span>
              <h3 className="text-2xl font-bold text-white">Asset Marketplace</h3>
              <p className="text-xs text-slate-300 leading-relaxed">
                The common participant workspace for discovering, originating, verifying, discounting, and trading verified asset claims.
              </p>

              <div className="space-y-2 pt-2">
                {[
                  "MSME 3-step invoice origination with document SHA-256 evidence anchoring",
                  "Direct obligor delivery attestation & dispute resolution desks",
                  "Municipal green bond issuance & fractional unit distribution",
                  "Secondary P2P marketplace for liquid exit with instant DvP",
                  "Real-time investor portfolio tracker with coupon maturity calendar",
                ].map((feat, i) => (
                  <div key={i} className="flex items-start gap-2 text-xs text-slate-300">
                    <Check size={14} className="text-teal-400 flex-shrink-0 mt-0.5" />
                    <span>{feat}</span>
                  </div>
                ))}
              </div>

              {onLaunchWorkspace && (
                <div className="pt-3">
                  <button
                    onClick={() => onLaunchWorkspace("/marketplace")}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-bold bg-teal-600 text-white hover:bg-teal-500 transition shadow"
                  >
                    Open Asset Marketplace <ArrowRight size={13} />
                  </button>
                </div>
              )}
            </div>

            {/* Interactive Mock Interface Preview */}
            <div className="lg:col-span-7 rounded-xl bg-[#070d18] border border-white/10 p-5 shadow-inner space-y-3 font-sans">
              <div className="flex items-center justify-between pb-3 border-b border-white/10 text-xs">
                <span className="font-semibold text-white">Explore Verified Assets</span>
                <span className="text-[10px] font-mono text-teal-400">Live Query: status=VERIFIED</span>
              </div>

              {/* Sample Mock Table Rows */}
              <div className="space-y-2">
                <div className="p-3 rounded-lg bg-slate-900/60 border border-white/5 flex items-center justify-between text-xs">
                  <div>
                    <div className="font-bold text-white">INV-2026-0143 · Automotive Steel</div>
                    <div className="text-[10px] text-slate-400">SteelCo &rarr; Tata Motors | 90 Days</div>
                  </div>
                  <div className="text-right">
                    <div className="font-bold text-white">₹72,50,000</div>
                    <span className="text-[9px] px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                      VERIFIED & FREE
                    </span>
                  </div>
                </div>

                <div className="p-3 rounded-lg bg-slate-900/60 border border-white/5 flex items-center justify-between text-xs">
                  <div>
                    <div className="font-bold text-white">MUN-CHN-2041 · Chennai Water Treatment</div>
                    <div className="text-[10px] text-slate-400">Municipal Corporation | 8.00% Semi-Annual</div>
                  </div>
                  <div className="text-right">
                    <div className="font-bold text-white">₹5,000 / unit</div>
                    <span className="text-[9px] px-2 py-0.5 rounded-full bg-blue-500/20 text-blue-300 border border-blue-500/30">
                      62% DISTRIBUTED
                    </span>
                  </div>
                </div>

                <div className="p-3 rounded-lg bg-slate-900/60 border border-white/5 flex items-center justify-between text-xs">
                  <div>
                    <div className="font-bold text-white">INV-2026-0150 · Heavy Engineering Gearbox</div>
                    <div className="text-[10px] text-slate-400">Precision Gears &rarr; Ashok Leyland | 60 Days</div>
                  </div>
                  <div className="text-right">
                    <div className="font-bold text-white">₹48,20,000</div>
                    <span className="text-[9px] px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 border border-amber-500/30">
                      OFFER PENDING
                    </span>
                  </div>
                </div>
              </div>

              <div className="pt-2 text-[10px] text-slate-500 flex justify-between">
                <span>Backed by Prisma Repository transactions</span>
                <span>Idempotency-Key enabled</span>
              </div>
            </div>
          </div>
        )}

        {activeTab === "operations" && (
          <div className="grid lg:grid-cols-12 gap-8 items-center">
            <div className="lg:col-span-5 space-y-4">
              <span className="px-2.5 py-1 rounded-full text-[10px] font-mono uppercase tracking-wider bg-amber-500/10 text-amber-400 border border-amber-500/30">
                Workspace 02 · Regulated Banking Core
              </span>
              <h3 className="text-2xl font-bold text-white">Citi Banking Operations</h3>
              <p className="text-xs text-slate-300 leading-relaxed">
                Dedicated institutional operations suite empowering Citibank as the regulated settlement agent, custodian, and asset servicer.
              </p>

              <div className="space-y-2 pt-2">
                {[
                  "Regulated DvP liquidity holds and atomic swap orchestrations",
                  "Institutional custody ledger with client segregated balances",
                  "Automated coupon distributions & maturity redemption routing",
                  "Collateral agency engine: multi-party lien registration and encumbrance locks",
                  "End-of-day bank reconciliation against Drunix block state",
                ].map((feat, i) => (
                  <div key={i} className="flex items-start gap-2 text-xs text-slate-300">
                    <Check size={14} className="text-amber-400 flex-shrink-0 mt-0.5" />
                    <span>{feat}</span>
                  </div>
                ))}
              </div>

              {onLaunchWorkspace && (
                <div className="pt-3">
                  <button
                    onClick={() => onLaunchWorkspace("/operations")}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-bold bg-amber-600 text-white hover:bg-amber-500 transition shadow"
                  >
                    Launch Citi Desk <ArrowRight size={13} />
                  </button>
                </div>
              )}
            </div>

            {/* Mock Banking Operations Visual */}
            <div className="lg:col-span-7 rounded-xl bg-[#070d18] border border-white/10 p-5 shadow-inner space-y-3 font-sans">
              <div className="flex items-center justify-between pb-3 border-b border-white/10 text-xs">
                <span className="font-semibold text-white">Citi DvP Settlement Queue</span>
                <span className="text-[10px] font-mono text-amber-400">Node: CITI-MUMBAI-01</span>
              </div>

              <div className="grid grid-cols-2 gap-3 text-xs">
                <div className="p-3 rounded-lg bg-slate-900/60 border border-white/5">
                  <span className="text-[10px] text-slate-400">Escrow Hold Balance</span>
                  <div className="text-lg font-bold text-white mt-1">₹70,00,000</div>
                  <span className="text-[10px] text-emerald-400">Locked for INV-2026-0143</span>
                </div>
                <div className="p-3 rounded-lg bg-slate-900/60 border border-white/5">
                  <span className="text-[10px] text-slate-400">Custodial Assets Held</span>
                  <div className="text-lg font-bold text-white mt-1">₹62.5 Crore</div>
                  <span className="text-[10px] text-blue-400">Municipal Units + Receivables</span>
                </div>
              </div>

              <div className="p-3 rounded-lg bg-amber-500/10 border border-amber-500/20 text-xs">
                <div className="font-semibold text-amber-300 mb-1">Coupon Servicing Schedule</div>
                <div className="text-[11px] text-slate-300">
                  Chennai Municipal ₹500 Cr bond: ₹20,00,000 coupon pool auto-routed across 1,248 retail investor wallets.
                </div>
              </div>
            </div>
          </div>
        )}

        {activeTab === "governance" && (
          <div className="grid lg:grid-cols-12 gap-8 items-center">
            <div className="lg:col-span-5 space-y-4">
              <span className="px-2.5 py-1 rounded-full text-[10px] font-mono uppercase tracking-wider bg-purple-500/10 text-purple-400 border border-purple-500/30">
                Workspace 03 · Network & Regulator Portal
              </span>
              <h3 className="text-2xl font-bold text-white">Governance & Regulatory Oversight</h3>
              <p className="text-xs text-slate-300 leading-relaxed">
                Real-time transparency portal for NPCI infrastructure administrators and regulatory observers (RBI, SEBI, IFSCA).
              </p>

              <div className="space-y-2 pt-2">
                {[
                  "Real-time NPCI Drunix node topology & Raft orderer health monitoring",
                  "Membership Service Provider (MSP) and certificate lifecycle oversight",
                  "Immutable cryptographic block explorer with zero private data leakage",
                  "Live compliance audit trail with tamper-detection alerts",
                  "SEBI & RBI observer dashboards with one-click export for regulatory filings",
                ].map((feat, i) => (
                  <div key={i} className="flex items-start gap-2 text-xs text-slate-300">
                    <Check size={14} className="text-purple-400 flex-shrink-0 mt-0.5" />
                    <span>{feat}</span>
                  </div>
                ))}
              </div>

              {onLaunchWorkspace && (
                <div className="pt-3">
                  <button
                    onClick={() => onLaunchWorkspace("/governance")}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-bold bg-purple-600 text-white hover:bg-purple-500 transition shadow"
                  >
                    Enter Governance Portal <ArrowRight size={13} />
                  </button>
                </div>
              )}
            </div>

            {/* Mock Governance & Topology Visual */}
            <div className="lg:col-span-7 rounded-xl bg-[#070d18] border border-white/10 p-5 shadow-inner space-y-3 font-sans">
              <div className="flex items-center justify-between pb-3 border-b border-white/10 text-xs">
                <span className="font-semibold text-white">Drunix Network Health</span>
                <span className="text-[10px] font-mono text-emerald-400">All 4 Peers Endorsing ✓</span>
              </div>

              <div className="grid grid-cols-3 gap-2 text-xs">
                <div className="p-2.5 rounded-lg bg-slate-900/60 border border-white/5 text-center">
                  <span className="text-[10px] text-slate-400">Current Block</span>
                  <div className="text-base font-bold text-purple-300 font-mono mt-0.5">#4,183</div>
                </div>
                <div className="p-2.5 rounded-lg bg-slate-900/60 border border-white/5 text-center">
                  <span className="text-[10px] text-slate-400">Total Txns</span>
                  <div className="text-base font-bold text-white font-mono mt-0.5">14,290</div>
                </div>
                <div className="p-2.5 rounded-lg bg-slate-900/60 border border-white/5 text-center">
                  <span className="text-[10px] text-slate-400">Avg Commit</span>
                  <div className="text-base font-bold text-emerald-400 font-mono mt-0.5">740 ms</div>
                </div>
              </div>

              <div className="p-3 rounded-lg bg-slate-900/80 border border-white/10 text-xs font-mono space-y-1">
                <div className="text-[10px] text-slate-400 uppercase">Recent Committed Block Events:</div>
                <div className="text-[11px] text-slate-300">
                  Block #4183 &bull; Tx 0x7d4c... &bull; Asset: INV-2026-0143 &bull; State: FINANCED
                </div>
                <div className="text-[11px] text-slate-300">
                  Block #4182 &bull; Tx 0x3a82... &bull; Asset: MUN-CHN-2041 &bull; Buy: 20 units
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
