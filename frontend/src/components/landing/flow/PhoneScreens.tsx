import React from "react";
import { motion } from "framer-motion";
import {
  ArrowLeftRight,
  BadgeCheck,
  Bell,
  Building2,
  Check,
  FileText,
  Globe,
  KeyRound,
  Landmark,
  Loader2,
  Lock,
  Radio,
  ShieldCheck,
  Users,
} from "lucide-react";

const E: [number, number, number, number] = [0.16, 1, 0.3, 1];

const fade = (delay: number) => ({
  initial: { opacity: 0, y: 10 },
  animate: { opacity: 1, y: 0 },
  transition: { delay, duration: 0.45, ease: E },
});

const pop = (delay: number) => ({
  initial: { scale: 0, opacity: 0 },
  animate: { scale: 1, opacity: 1 },
  transition: { delay, type: "spring" as const, stiffness: 420, damping: 20 },
});

const Row: React.FC<{ k: string; v: React.ReactNode; delay?: number; ok?: boolean }> = ({ k, v, delay = 0, ok }) => (
  <motion.div className="ph-row" {...fade(delay)}>
    <span>{k}</span>
    <b>
      {ok && <Check size={11} />}
      {v}
    </b>
  </motion.div>
);

const UploadScreen = () => (
  <div className="ph-stack">
    <div className="ph-drop">
      <div className="ph-file">
        <span className="ph-file-ic">
          <FileText size={16} />
        </span>
        <div className="ph-file-meta">
          <b>INV-2026-0143.pdf</b>
          <span>412 KB · e-way bill attached</span>
        </div>
      </div>
      <div className="ph-bar">
        <motion.i initial={{ scaleX: 0 }} animate={{ scaleX: 1 }} transition={{ duration: 1.1, ease: E }} />
      </div>
      <motion.span className="ph-micro" {...fade(1.1)}>
        Parsed · 4 fields extracted
      </motion.span>
    </div>
    <div className="ph-card">
      <div className="ph-card-h">Extracted fields</div>
      <Row k="Invoice no." v="INV-2026-0143" delay={1.2} />
      <Row k="Payer" v="Tata Motors Ltd" delay={1.3} />
      <Row k="Amount" v="₹72,50,000" delay={1.4} />
      <Row k="Due" v="14 Mar 2027" delay={1.5} />
    </div>
  </div>
);

const ReviewScreen = () => (
  <div className="ph-stack">
    <div className="ph-card">
      <div className="ph-card-h">
        Confirm details <span className="ph-link">Edit</span>
      </div>
      <Row k="Supplier" v="SteelCo Pvt Ltd" ok delay={0.1} />
      <Row k="GSTIN" v="33AABCS…1Z5" ok delay={0.2} />
      <Row k="Payer" v="Tata Motors Ltd" ok delay={0.3} />
      <Row k="Amount" v="₹72,50,000" ok delay={0.4} />
    </div>
    <div className="ph-verify">
      <span className="ph-verify-ic">
        <motion.span className="ph-spin" initial={{ opacity: 1 }} animate={{ opacity: 0 }} transition={{ delay: 1.3, duration: 0.2 }}>
          <Loader2 size={16} />
        </motion.span>
        <motion.span {...pop(1.35)}>
          <Check size={16} />
        </motion.span>
      </span>
      <div className="ph-verify-txt">
        <b>GST IRP check</b>
        <span className="ph-swap">
          <motion.span initial={{ opacity: 1 }} animate={{ opacity: 0 }} transition={{ delay: 1.3, duration: 0.2 }}>
            Checking IRN…
          </motion.span>
          <motion.span initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 1.35, duration: 0.3 }}>
            IRN matched · e-invoice valid
          </motion.span>
        </span>
      </div>
    </div>
  </div>
);

const SignScreen = () => (
  <div className="ph-stack">
    <div className="ph-card">
      <div className="ph-card-h">Authorised signatory</div>
      <svg viewBox="0 0 220 60" className="ph-sig" aria-hidden="true">
        <motion.path
          d="M8 42 C 28 10, 40 52, 58 30 S 86 8, 96 34 S 120 50, 132 26 S 160 14, 170 36 S 196 44, 212 20"
          fill="none"
          stroke="#141c18"
          strokeWidth="2"
          strokeLinecap="round"
          initial={{ pathLength: 0 }}
          animate={{ pathLength: 1 }}
          transition={{ duration: 1.2, ease: "easeInOut" }}
        />
      </svg>
      <div className="ph-key">
        <KeyRound size={11} /> ed25519 · 7f3a…c91d
      </div>
    </div>
    <motion.div className="ph-receipt" {...fade(1.3)}>
      <div className="ph-chain">
        {[0, 1, 2].map((i) => (
          <motion.span
            key={i}
            className={i === 2 ? "new" : undefined}
            initial={{ opacity: 0, x: -8 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ delay: 1.45 + i * 0.14, ease: E }}
          />
        ))}
      </div>
      <div className="ph-receipt-meta">
        <b>RegisterAsset · committed</b>
        <span>block #4,183 · tx 9f3e…b1c2</span>
      </div>
    </motion.div>
    <motion.div className="ph-ok" {...fade(1.9)}>
      <Lock size={12} /> Unencumbered on Drunix
    </motion.div>
  </div>
);

const AcknowledgeScreen = () => (
  <div className="ph-stack">
    <motion.div className="ph-notice" {...fade(0.05)}>
      <Bell size={12} /> SteelCo listed you as the payer
    </motion.div>
    <div className="ph-card">
      <div className="ph-inv-top">
        <div>
          <span className="ph-mono">INV-2026-0143</span>
          <b>Automotive steel · 120 t</b>
        </div>
        <span className="ph-amt">₹72.5L</span>
      </div>
      <Row k="Supplier" v="SteelCo Pvt Ltd" delay={0.2} />
      <Row k="Due" v="14 Mar 2027" delay={0.3} />
      <Row k="Delivery challan" v="Matched" ok delay={0.5} />
      <Row k="E-way bill" v="Matched" ok delay={0.65} />
    </div>
    <div className="ph-btn-row">
      <span className="ph-btn">Dispute</span>
      <motion.span
        className="ph-btn solid"
        animate={{ scale: [1, 1.05, 1] }}
        transition={{ repeat: Infinity, duration: 1.8, delay: 0.9 }}
      >
        Genuine ✓
      </motion.span>
    </div>
  </div>
);

const CHECKS = ["Document hash matches anchor", "Payer acknowledgement on ledger", "Eligibility rules pass", "No encumbrance recorded"];

const VerifyScreen = () => (
  <div className="ph-stack">
    <div className="ph-card">
      <div className="ph-inv-top">
        <div>
          <span className="ph-mono">INV-2026-0143</span>
          <b>SteelCo → Tata Motors</b>
        </div>
        <span className="ph-tag">1 of 6</span>
      </div>
    </div>
    <div className="ph-card">
      <div className="ph-card-h">Verification checklist</div>
      {CHECKS.map((c, i) => (
        <div className="ph-check" key={c}>
          <motion.span className="ph-tick" {...pop(0.35 + i * 0.4)}>
            <Check size={10} strokeWidth={3} />
          </motion.span>
          <span>{c}</span>
        </div>
      ))}
    </div>
    <motion.div className="ph-ok" {...fade(2)}>
      <ShieldCheck size={13} /> All checks passed
    </motion.div>
  </div>
);

const ValueScreen = () => (
  <div className="ph-stack">
    <div className="ph-card">
      <div className="ph-card-h">Valuation terms</div>
      <Row k="Face value" v="₹72,50,000" delay={0.1} />
      <Row k="Financing amount" v="₹70,00,000" delay={0.25} />
      <Row k="Unit price" v="₹70,000" delay={0.4} />
      <Row k="Units" v="min 1 · max 100" delay={0.55} />
    </div>
    <motion.div className="ph-card" {...fade(0.7)}>
      <div className="ph-card-h">Investor return</div>
      <div className="ph-meter-bar">
        <motion.i
          style={{ background: "#1f6854" }}
          initial={{ width: 0 }}
          animate={{ width: "96.55%" }}
          transition={{ delay: 0.85, duration: 1, ease: E }}
        />
        <motion.i
          style={{ background: "#c99a3f" }}
          initial={{ width: 0 }}
          animate={{ width: "3.45%" }}
          transition={{ delay: 1.7, duration: 0.5, ease: E }}
        />
      </div>
      <div className="ph-meter-legend">
        <span>Paid to originator 96.55%</span>
        <span>Discount 3.45%</span>
      </div>
    </motion.div>
  </div>
);

const DecideScreen = () => (
  <div className="ph-stack">
    <motion.div className="ph-offer" {...fade(0.05)}>
      <span>Citi offers</span>
      <b>₹70,00,000</b>
      <span>for ₹72,50,000 face · paid on settlement</span>
    </motion.div>
    <div className="ph-card">
      <div className="ph-card-h">Payment schedule</div>
      <Row k="14 Mar 2027" v="Principal · ₹72,50,000" delay={0.4} />
      <motion.div className="ph-sched-note" {...fade(0.6)}>
        1 scheduled payment · paid pro-rata to unit holders
      </motion.div>
    </div>
    <div className="ph-btn-row">
      <span className="ph-btn">Reject</span>
      <motion.span className="ph-btn solid" {...pop(0.9)}>
        Accept
      </motion.span>
    </div>
  </div>
);

const ROUTES = [
  { icon: Globe, t: "Public marketplace", s: "Any eligible buyer" },
  { icon: Landmark, t: "Custodian only", s: "Citi takes every unit" },
  { icon: Building2, t: "Specific institution", s: "One named counterparty" },
  { icon: Users, t: "All institutions", s: "Every onboarded bank" },
  { icon: Radio, t: "Every channel", s: "All of the above" },
];

const DistributeScreen = () => (
  <div className="ph-stack">
    <div className="ph-card">
      <div className="ph-card-h">Choose a route</div>
      {ROUTES.map(({ icon: Icon, t, s }, i) => (
        <motion.div key={t} className={`ph-route${i === 0 ? " sel" : ""}`} {...fade(0.08 + i * 0.08)}>
          <span className="ic">
            <Icon size={13} />
          </span>
          <div>
            <b>{t}</b>
            <small>{s}</small>
          </div>
          <span className="ph-radio">{i === 0 && <motion.i {...pop(0.6)} />}</span>
        </motion.div>
      ))}
    </div>
    <motion.div className="ph-sched-note center" {...fade(0.8)}>
      100 units · ₹70,000 each · opens on Drunix
    </motion.div>
  </div>
);

const PurchaseScreen = () => (
  <div className="ph-stack">
    <div className="ph-card">
      <div className="ph-inv-top">
        <div>
          <span className="ph-mono">INV-2026-0143</span>
          <b>Trade receivable · 90 d</b>
        </div>
        <span className="ph-verified">
          <BadgeCheck size={11} /> Verified
        </span>
      </div>
      <Row k="Unit price" v="₹70,000" delay={0.1} />
      <Row k="Available" v="100 / 100 units" delay={0.2} />
      <div className="ph-stepper">
        <span>−</span>
        <b>
          20
          <small>units</small>
        </b>
        <span>+</span>
      </div>
      <Row k="You pay" v="₹14,00,000" delay={0.35} />
      <Row k="At maturity" v="₹14,50,000" delay={0.45} />
    </div>
    <motion.div className="ph-settle" {...fade(1.1)}>
      <ArrowLeftRight size={13} /> Funds ⇄ units · atomic
      <em>
        780 ms <Check size={11} />
      </em>
    </motion.div>
  </div>
);

const PayoutScreen = () => (
  <div className="ph-stack">
    <div className="ph-payout">
      <span className="ph-ring">
        <svg viewBox="0 0 40 40" aria-hidden="true">
          <circle cx="20" cy="20" r="16" fill="none" stroke="rgba(255,255,255,0.15)" strokeWidth="4" />
          <motion.circle
            cx="20"
            cy="20"
            r="16"
            fill="none"
            stroke="#d8b765"
            strokeWidth="4"
            strokeLinecap="round"
            initial={{ pathLength: 0 }}
            animate={{ pathLength: 1 }}
            transition={{ duration: 1.2, ease: E }}
          />
        </svg>
        <b>20%</b>
      </span>
      <div>
        <span>Payout received · 14 Mar</span>
        <strong>₹14,50,000</strong>
        <span>Tata Motors paid ₹72,50,000</span>
      </div>
    </div>
    <div className="ph-card ph-table">
      <div className="h">
        <span>Holder</span>
        <span>Units</span>
        <span>Payout</span>
      </div>
      <motion.div className="you" {...fade(0.5)}>
        <span>You</span>
        <span>20</span>
        <span>₹14,50,000</span>
      </motion.div>
      <motion.div {...fade(0.65)}>
        <span>3 other holders</span>
        <span>80</span>
        <span>₹58,00,000</span>
      </motion.div>
      <motion.div className="tot" {...fade(0.8)}>
        <span>Total</span>
        <span>100</span>
        <span>₹72,50,000</span>
      </motion.div>
    </div>
    <motion.div className="ph-retired" {...fade(1.1)}>
      <Lock size={11} /> Asset retired · can never be re-pledged
    </motion.div>
  </div>
);

export const SCREENS: Record<string, React.FC> = {
  upload: UploadScreen,
  review: ReviewScreen,
  sign: SignScreen,
  acknowledge: AcknowledgeScreen,
  verify: VerifyScreen,
  value: ValueScreen,
  decide: DecideScreen,
  distribute: DistributeScreen,
  purchase: PurchaseScreen,
  payout: PayoutScreen,
};
