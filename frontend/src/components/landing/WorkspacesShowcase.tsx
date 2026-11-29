import React, { useState } from "react";
import { LayoutDashboard, Building2, ShieldCheck, Check, ArrowRight } from "lucide-react";
import { Badge, Button } from "../ui";

const FEATURES = {
  marketplace: [
    "MSME invoice origination with SHA-256 document evidence",
    "Direct obligor delivery attestation and dispute desks",
    "Municipal green bond issuance and fractional distribution",
    "Peer-to-peer secondary market with instant DvP",
    "Investor portfolio and coupon maturity calendar",
  ],
  operations: [
    "Regulated DvP liquidity holds and atomic swap orchestration",
    "Institutional custody ledger with segregated client balances",
    "Automated coupon distribution and maturity redemption",
    "Collateral agency with multi-party lien registration",
    "End-of-day reconciliation against Drunix block state",
  ],
  governance: [
    "Real-time node topology and Raft orderer health",
    "Membership service provider and certificate lifecycle",
    "Immutable block explorer with no private data",
    "Compliance audit trail with tamper detection",
    "SEBI and RBI observer exports for regulatory filings",
  ],
};

export const WorkspacesShowcase: React.FC<{ onLaunchWorkspace?: (path: string) => void }> = ({
  onLaunchWorkspace,
}) => {
  const [activeTab, setActiveTab] = useState<"marketplace" | "operations" | "governance">("marketplace");

  return (
    <div>
      <div className="section-head">
        <span className="kicker">One app</span>
        <h2>Three workspaces, one record</h2>
        <p>
          Hiding buttons is not security. Signed organisation boundaries are enforced by the backend across three
          specialised views of the same ledger.
        </p>
      </div>

      <div className="ws-tabs" role="tablist" aria-label="Workspaces">
        <button
          role="tab"
          aria-selected={activeTab === "marketplace"}
          onClick={() => setActiveTab("marketplace")}
          className="ws-tab"
        >
          <LayoutDashboard size={13} /> Asset marketplace
        </button>
        <button
          role="tab"
          aria-selected={activeTab === "operations"}
          onClick={() => setActiveTab("operations")}
          className="ws-tab"
        >
          <Building2 size={13} /> Citi operations
        </button>
        <button
          role="tab"
          aria-selected={activeTab === "governance"}
          onClick={() => setActiveTab("governance")}
          className="ws-tab"
        >
          <ShieldCheck size={13} /> Governance
        </button>
      </div>

      {activeTab === "marketplace" && (
        <div className="ws-body" role="tabpanel">
          <div>
            <span className="kicker">Workspace 01 · Participant portal</span>
            <h3>Asset marketplace</h3>
            <p>
              The common workspace for discovering, originating, verifying, discounting, and trading claims.
            </p>

            <ul className="feature-list">
              {FEATURES.marketplace.map((feat) => (
                <li key={feat}>
                  <Check size={12} /> <span>{feat}</span>
                </li>
              ))}
            </ul>

            {onLaunchWorkspace && (
              <div className="mt-5">
                <Button onClick={() => onLaunchWorkspace("/marketplace")}>
                  Open the marketplace <ArrowRight size={12} />
                </Button>
              </div>
            )}
          </div>

          <div className="mini-sheet">
            <div className="mini-head">
              <span>Verified assets</span>
              <span className="font-mono text-[10px] text-ink-muted">status = verified</span>
            </div>

            <div className="mini-row">
              <div>
                <b>INV-2026-0143 · Automotive steel</b>
                <span className="sub">SteelCo → Tata Motors · 90 days</span>
              </div>
              <div className="right">
                <span className="amount">₹72,50,000</span>
                <div className="mt-1">
                  <Badge tone="green">Verified</Badge>
                </div>
              </div>
            </div>

            <div className="mini-row">
              <div>
                <b>MUN-CHN-2041 · Water treatment</b>
                <span className="sub">Chennai Municipal Corp · 8.00% semi-annual</span>
              </div>
              <div className="right">
                <span className="amount">₹5,000 / unit</span>
                <div className="mt-1">
                  <Badge tone="blue">62% placed</Badge>
                </div>
              </div>
            </div>

            <div className="mini-row">
              <div>
                <b>INV-2026-0150 · Gearbox</b>
                <span className="sub">Precision Gears → Ashok Leyland · 60 days</span>
              </div>
              <div className="right">
                <span className="amount">₹48,20,000</span>
                <div className="mt-1">
                  <Badge tone="amber">Offer pending</Badge>
                </div>
              </div>
            </div>

            <div className="mini-foot">
              <span>Prisma repository</span>
              <span>Idempotency key on</span>
            </div>
          </div>
        </div>
      )}

      {activeTab === "operations" && (
        <div className="ws-body" role="tabpanel">
          <div>
            <span className="kicker">Workspace 02 · Regulated banking core</span>
            <h3>Citi banking operations</h3>
            <p>
              The institutional desk where Citibank acts as settlement agent, custodian, and asset servicer.
            </p>

            <ul className="feature-list">
              {FEATURES.operations.map((feat) => (
                <li key={feat}>
                  <Check size={12} /> <span>{feat}</span>
                </li>
              ))}
            </ul>

            {onLaunchWorkspace && (
              <div className="mt-5">
                <Button onClick={() => onLaunchWorkspace("/operations")}>
                  Launch the Citi desk <ArrowRight size={12} />
                </Button>
              </div>
            )}
          </div>

          <div className="mini-sheet">
            <div className="mini-head">
              <span>DvP settlement queue</span>
              <span className="font-mono text-[10px] text-ink-muted">CITI-MUMBAI-01</span>
            </div>

            <div className="mini-metrics">
              <div className="mini-metric">
                <span>Escrow hold</span>
                <b>₹70,00,000</b>
              </div>
              <div className="mini-metric">
                <span>Assets in custody</span>
                <b>₹62.5 Cr</b>
              </div>
              <div className="mini-metric">
                <span>Held for</span>
                <b>INV-0143</b>
              </div>
            </div>

            <div className="p-3.5">
              <div className="badge amber">Coupon servicing</div>
              <p className="mt-2 text-[11.5px] leading-relaxed text-ink-soft">
                Chennai municipal ₹500 Cr bond: a ₹20,00,000 coupon pool routed automatically across 1,248 investor
                accounts.
              </p>
            </div>
          </div>
        </div>
      )}

      {activeTab === "governance" && (
        <div className="ws-body" role="tabpanel">
          <div>
            <span className="kicker">Workspace 03 · Network and regulator portal</span>
            <h3>Governance and oversight</h3>
            <p>
              A transparency portal for NPCI administrators and observers at RBI, SEBI, and IFSCA.
            </p>

            <ul className="feature-list">
              {FEATURES.governance.map((feat) => (
                <li key={feat}>
                  <Check size={12} /> <span>{feat}</span>
                </li>
              ))}
            </ul>

            {onLaunchWorkspace && (
              <div className="mt-5">
                <Button onClick={() => onLaunchWorkspace("/governance")}>
                  Enter the portal <ArrowRight size={12} />
                </Button>
              </div>
            )}
          </div>

          <div className="mini-sheet">
            <div className="mini-head">
              <span>Drunix network health</span>
              <span className="font-mono text-[10px] text-passbook">4 of 4 peers endorsing</span>
            </div>

            <div className="mini-metrics">
              <div className="mini-metric">
                <span>Block</span>
                <b>#4,183</b>
              </div>
              <div className="mini-metric">
                <span>Transactions</span>
                <b>14,290</b>
              </div>
              <div className="mini-metric">
                <span>Commit</span>
                <b>740 ms</b>
              </div>
            </div>

            <div className="px-3.5 py-3 font-mono text-[10.5px] leading-relaxed text-ink-soft">
              <div className="text-[9.5px] uppercase tracking-[0.06em] text-ink-muted mb-1.5">Recent commits</div>
              <div>#4183 · 0x7d4c… · INV-2026-0143 · financed</div>
              <div>#4182 · 0x3a82… · MUN-CHN-2041 · 20 units bought</div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
