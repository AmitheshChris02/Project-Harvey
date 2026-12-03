import React, { useRef } from "react";
import { motion, useScroll, useTransform, type MotionValue } from "framer-motion";
import {
  ArrowRight,
  Building2,
  Check,
  LayoutDashboard,
  ShieldCheck,
  Layers,
  ListChecks,
  Activity,
  Users,
  AlertTriangle,
  Store,
} from "lucide-react";

const E: [number, number, number, number] = [0.16, 1, 0.3, 1];

interface Workspace {
  key: "marketplace" | "operations" | "governance";
  path: string;
  number: string;
  kicker: string;
  title: string;
  lede: string;
  features: string[];
  cta: string;
  url: string;
  icon: React.ElementType;
}

const WORKSPACES: Workspace[] = [
  {
    key: "marketplace",
    path: "/marketplace",
    number: "01",
    kicker: "Participant portal",
    title: "Asset marketplace",
    lede: "Where originators tokenise, payers acknowledge, and investors buy — one workspace, scoped by role.",
    features: [
      "Invoice tokenisation from a PDF, parsed and GST IRP-checked",
      "Municipal bond issuance from a single form",
      "Payer desk to acknowledge or dispute an invoice",
      "Direct offers and public listings, priced per unit",
      "Portfolio with holdings, payment schedules and payouts",
    ],
    cta: "Open the marketplace",
    url: "harvey.app/marketplace",
    icon: Store,
  },
  {
    key: "operations",
    path: "/operations",
    number: "02",
    kicker: "Citi custodian desk",
    title: "Citi operations",
    lede: "The regulated desk where Citibank verifies, values and settles every asset before it reaches a buyer.",
    features: [
      "Validation queue: document hash, payer acknowledgement, eligibility",
      "Valuation: financing amount, unit price, min/max units, coupon terms",
      "Approve or reject, with the decision written to the ledger",
      "Atomic settlement of funds against ledger units",
      "Collections at maturity, paid out pro-rata to holders",
    ],
    cta: "Launch the Citi desk",
    url: "harvey.app/operations/validation",
    icon: Building2,
  },
  {
    key: "governance",
    path: "/governance",
    number: "03",
    kicker: "Network & regulator view",
    title: "Governance",
    lede: "A read-only view of the whole rail for NPCI administrators and regulator observers.",
    features: [
      "Admitted participants and financial institutions on the channel",
      "Ledger transactions by commit status, and anything stuck in flight",
      "Failed settlements and rejected or disputed assets",
      "Participants still waiting to be admitted",
      "Audit trail of every state change",
    ],
    cta: "Enter the portal",
    url: "harvey.app/governance",
    icon: ShieldCheck,
  },
];

const MarketplaceMock = () => (
  <div className="wm-body">
    <aside className="wm-side">
      <span className="on">
        <Store size={12} /> Market
      </span>
      <span>
        <Layers size={12} /> My assets
      </span>
      <span>
        <ListChecks size={12} /> To review
      </span>
      <span>
        <Activity size={12} /> Portfolio
      </span>
    </aside>
    <div className="wm-main">
      <div className="wm-chips">
        <span className="on">All</span>
        <span>Invoices</span>
        <span>Bonds</span>
        <span>Verified</span>
      </div>
      {[
        { id: "INV-2026-0143", t: "Automotive steel", s: "SteelCo → Tata Motors · 90 d", v: "₹70,000 / unit", b: "Verified", tone: "green" },
        { id: "MUN-CHN-2041", t: "Water treatment", s: "Chennai Municipal Corp · 8.00%", v: "₹5,000 / unit", b: "62% placed", tone: "blue" },
        { id: "INV-2026-0150", t: "Gearbox assemblies", s: "Precision Gears → Ashok Leyland · 60 d", v: "₹48,200 / unit", b: "Valuing", tone: "amber" },
      ].map((r, i) => (
        <motion.div
          key={r.id}
          className="wm-list-row"
          initial={{ opacity: 0, x: 20 }}
          whileInView={{ opacity: 1, x: 0 }}
          viewport={{ once: true }}
          transition={{ delay: 0.2 + i * 0.12, duration: 0.5, ease: E }}
        >
          <div>
            <span className="wm-mono">{r.id}</span>
            <b>{r.t}</b>
            <small>{r.s}</small>
          </div>
          <div className="wm-right">
            <b className="wm-mono-strong">{r.v}</b>
            <span className={`wm-badge ${r.tone}`}>{r.b}</span>
          </div>
        </motion.div>
      ))}
    </div>
  </div>
);

const OperationsMock = () => (
  <div className="wm-body">
    <aside className="wm-side">
      <span>
        <LayoutDashboard size={12} /> Desk
      </span>
      <span className="on">
        <ListChecks size={12} /> Queue
      </span>
      <span>
        <Activity size={12} /> Settle
      </span>
    </aside>
    <div className="wm-main">
      <div className="wm-table">
        <div className="h">
          <span>Asset</span>
          <span>Stage</span>
          <span>Face</span>
        </div>
        {[
          ["INV-2026-0143", "Verify", "₹72.5L", "blue"],
          ["MUN-CHN-2041", "Value", "₹500 Cr", "amber"],
          ["INV-2026-0150", "Verify", "₹48.2L", "blue"],
          ["INV-2026-0147", "Decision", "₹31.0L", "green"],
        ].map(([id, st, face, tone], i) => (
          <motion.div
            key={id}
            className={i === 0 ? "sel" : undefined}
            initial={{ opacity: 0 }}
            whileInView={{ opacity: 1 }}
            viewport={{ once: true }}
            transition={{ delay: 0.15 + i * 0.1 }}
          >
            <span className="wm-mono">{id}</span>
            <span className={`wm-badge ${tone}`}>{st}</span>
            <span className="wm-mono">{face}</span>
          </motion.div>
        ))}
      </div>
      <motion.div
        className="wm-panel"
        initial={{ opacity: 0, y: 14 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true }}
        transition={{ delay: 0.6, duration: 0.5, ease: E }}
      >
        <span className="wm-label">Checks · INV-2026-0143</span>
        {["Document hash", "Payer acknowledgement", "Eligibility"].map((c, i) => (
          <span key={c} className="wm-check">
            <motion.i
              initial={{ scale: 0 }}
              whileInView={{ scale: 1 }}
              viewport={{ once: true }}
              transition={{ delay: 0.9 + i * 0.25, type: "spring", stiffness: 400, damping: 18 }}
            >
              <Check size={9} strokeWidth={3} />
            </motion.i>
            {c}
          </span>
        ))}
      </motion.div>
    </div>
  </div>
);

const BARS = [
  { label: "Committed", v: 92 },
  { label: "Pending", v: 6 },
  { label: "Failed", v: 2 },
];

const GovernanceMock = () => (
  <div className="wm-body">
    <aside className="wm-side">
      <span className="on">
        <ShieldCheck size={12} /> Overview
      </span>
      <span>
        <Users size={12} /> Participants
      </span>
      <span>
        <AlertTriangle size={12} /> Exceptions
      </span>
    </aside>
    <div className="wm-main">
      <div className="wm-kpis">
        <div>
          <span>Admitted participants</span>
          <b>12</b>
        </div>
        <div>
          <span>Institutions</span>
          <b>5</b>
        </div>
        <div>
          <span>Stuck in flight</span>
          <b>0</b>
        </div>
      </div>
      <div className="wm-panel">
        <span className="wm-label">Ledger transactions by commit status</span>
        {BARS.map((b, i) => (
          <div key={b.label} className="wm-bar">
            <span>{b.label}</span>
            <span className="track">
              <motion.i
                className={`b${i}`}
                initial={{ width: 0 }}
                whileInView={{ width: `${b.v}%` }}
                viewport={{ once: true }}
                transition={{ delay: 0.3 + i * 0.15, duration: 0.9, ease: E }}
              />
            </span>
            <span className="wm-mono">{b.v}%</span>
          </div>
        ))}
      </div>
      <div className="wm-feed">
        <span className="wm-mono">#4183 · INV-2026-0143 · REGISTERED</span>
        <span className="wm-mono">#4182 · MUN-CHN-2041 · 20 units settled</span>
      </div>
    </div>
  </div>
);

const MOCKS: Record<Workspace["key"], React.FC> = {
  marketplace: MarketplaceMock,
  operations: OperationsMock,
  governance: GovernanceMock,
};

const WorkspaceCard: React.FC<{
  ws: Workspace;
  index: number;
  total: number;
  progress: MotionValue<number>;
  onLaunch?: (path: string) => void;
}> = ({ ws, index, total, progress, onLaunch }) => {
  const slot = useRef<HTMLDivElement>(null);
  const { scrollYProgress: enter } = useScroll({ target: slot, offset: ["start end", "start start"] });

  // As later cards slide over this one, it recedes: shrinks and dims.
  const targetScale = 1 - (total - 1 - index) * 0.045;
  const scale = useTransform(progress, [index / total, 1], [1, targetScale]);
  const dim = useTransform(progress, [index / total, (index + 1) / total], [0, index === total - 1 ? 0 : 0.35]);

  const mockRotX = useTransform(enter, [0, 1], [28, 6]);
  const mockRotY = useTransform(enter, [0, 1], [-22, -8]);
  const mockY = useTransform(enter, [0, 1], [90, 0]);

  const Mock = MOCKS[ws.key];
  const Icon = ws.icon;

  return (
    <div ref={slot} className="ws-slot" style={{ top: `calc(86px + ${index * 26}px)` }}>
      <motion.article className="ws-card" data-tone={ws.key} style={{ scale }}>
        <div className="ws-card-copy">
          <div className="ws-card-top">
            <span className="ws-card-n">{ws.number}</span>
            <span className="ws-card-kicker">
              <Icon size={13} /> {ws.kicker}
            </span>
          </div>
          <h3>{ws.title}</h3>
          <p>{ws.lede}</p>
          <ul>
            {ws.features.map((f, i) => (
              <motion.li
                key={f}
                initial={{ opacity: 0, x: -14 }}
                whileInView={{ opacity: 1, x: 0 }}
                viewport={{ once: true, margin: "-40px" }}
                transition={{ delay: 0.08 * i, duration: 0.45, ease: E }}
              >
                <Check size={12} /> {f}
              </motion.li>
            ))}
          </ul>
          {onLaunch && (
            <button className="ws-card-cta" onClick={() => onLaunch(ws.path)}>
              {ws.cta} <ArrowRight size={14} />
            </button>
          )}
        </div>

        <div className="ws-card-visual">
          <motion.div
            className="wm-window"
            style={{ rotateX: mockRotX, rotateY: mockRotY, y: mockY, transformPerspective: 1400 }}
          >
            <div className="wm-chrome">
              <i />
              <i />
              <i />
              <span className="wm-url">{ws.url}</span>
            </div>
            <Mock />
          </motion.div>
        </div>
        <motion.div className="ws-card-dim" style={{ opacity: dim }} aria-hidden="true" />
      </motion.article>
    </div>
  );
};

export const WorkspacesShowcase: React.FC<{ onLaunchWorkspace?: (path: string) => void }> = ({
  onLaunchWorkspace,
}) => {
  const stack = useRef<HTMLDivElement>(null);
  const { scrollYProgress } = useScroll({ target: stack, offset: ["start start", "end end"] });

  return (
    <div>
      <div className="ws-intro">
        <span className="kicker">One app</span>
        <h2>
          Three workspaces,
          <br />
          one record.
        </h2>
        <p>
          Hiding buttons is not security. Signed organisation boundaries are enforced by the backend across three
          specialised views of the same ledger.
        </p>
      </div>

      <div ref={stack} className="ws-stack">
        {WORKSPACES.map((ws, i) => (
          <WorkspaceCard
            key={ws.key}
            ws={ws}
            index={i}
            total={WORKSPACES.length}
            progress={scrollYProgress}
            onLaunch={onLaunchWorkspace}
          />
        ))}
        <div className="ws-stack-hold" aria-hidden="true" />
      </div>
    </div>
  );
};
