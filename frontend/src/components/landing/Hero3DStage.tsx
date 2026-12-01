import React, { useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Check, FileText, Landmark, Lock } from "lucide-react";
import { Badge } from "../ui";

type Kind = "invoice" | "bond";

const DATA: Record<
  Kind,
  {
    serial: string;
    title: string;
    badge: string;
    stamp: string;
    eyebrow: string;
    amount: string;
    terms: string;
    rows: [string, string][];
    hash: string;
    chips: [string, string, string];
  }
> = {
  invoice: {
    serial: "INV-2026-0143",
    title: "Verified trade receivable",
    badge: "Verified",
    stamp: "VERIFIED",
    eyebrow: "Face value",
    amount: "₹72,50,000",
    terms: "Payable in 90 days",
    rows: [
      ["Supplier", "SteelCo Pvt Ltd"],
      ["Obligor", "Tata Motors Ltd"],
      ["Encumbrance", "None recorded"],
    ],
    hash: "0x7d4c…9f3a",
    chips: ["Payer acknowledged", "Discount 3.45% · 90 days", "Atomic DvP · 780 ms"],
  },
  bond: {
    serial: "MUN-CHN-2041",
    title: "Municipal debt security",
    badge: "Listed",
    stamp: "LISTED",
    eyebrow: "Issue size",
    amount: "₹500 crore",
    terms: "8.00% p.a., semi-annual coupon",
    rows: [
      ["Issuer", "Chennai Municipal Corp"],
      ["Retail unit", "₹5,000 per unit"],
      ["Encumbrance", "None recorded"],
    ],
    hash: "0x3a82…d10f",
    chips: ["Custodian verified", "Coupon 8.00% · semi-annual", "1,00,000 retail units"],
  },
};

const AUTO_FLIP_MS = 5200;

const Side: React.FC<{ kind: Kind; active: boolean; onExplore?: (id: string) => void }> = ({
  kind,
  active,
  onExplore,
}) => {
  const d = DATA[kind];
  return (
    <div className={`instrument inst-side${kind === "bond" ? " back" : ""}${active ? "" : " inactive"}`} aria-hidden={!active}>
      <div className="instrument-head">
        <div>
          <div className="instrument-serial">{d.serial}</div>
          <div className="instrument-title">{d.title}</div>
        </div>
        <Badge tone="green">{d.badge}</Badge>
      </div>

      <div className="instrument-face">
        <div className="eyebrow">{d.eyebrow}</div>
        <div className="amount">{d.amount}</div>
        <div className="terms">{d.terms}</div>
      </div>

      <dl className="instrument-rows">
        {d.rows.map(([k, v]) => (
          <div className="instrument-row" key={k}>
            <dt>{k}</dt>
            <dd>{v}</dd>
          </div>
        ))}
      </dl>

      <div className="instrument-foot">
        <span className="flex items-center gap-1.5">
          <Lock size={11} /> NPCI Drunix
        </span>
        <span className="flex items-center gap-3">
          <span>{d.hash}</span>
          {onExplore && (
            <button
              className="text-passbook hover:underline underline-offset-2"
              tabIndex={active ? 0 : -1}
              onClick={() => onExplore(d.serial)}
            >
              View record
            </button>
          )}
        </span>
      </div>

      <motion.div
        className="inst-stamp"
        initial={{ scale: 2.4, opacity: 0, rotate: -34 }}
        animate={active ? { scale: 1, opacity: 1, rotate: -12 } : { scale: 2.4, opacity: 0, rotate: -34 }}
        transition={active ? { delay: 0.75, type: "spring", stiffness: 520, damping: 20 } : { duration: 0 }}
        aria-hidden="true"
      >
        <b>{d.stamp}</b>
        <small>NPCI · DRUNIX</small>
      </motion.div>
    </div>
  );
};

/**
 * The specimen instrument as a two-sided 3D card: invoice on the front, bond
 * on the back. It flips on its own until the visitor picks one.
 */
export const Hero3DStage: React.FC<{ onExploreAsset?: (id: string) => void }> = ({ onExploreAsset }) => {
  const [kind, setKind] = useState<Kind>("invoice");
  const [auto, setAuto] = useState(true);
  const isInvoice = kind === "invoice";

  useEffect(() => {
    if (!auto || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const id = window.setInterval(() => setKind((k) => (k === "invoice" ? "bond" : "invoice")), AUTO_FLIP_MS);
    return () => window.clearInterval(id);
  }, [auto]);

  const choose = (k: Kind) => {
    setAuto(false);
    setKind(k);
  };

  const chips = DATA[kind].chips;

  return (
    <div className="inst-root w-full max-w-[470px] mx-auto">
      <div className="flex justify-center mb-3">
        <div className="seg" role="group" aria-label="Instrument type">
          <button aria-pressed={isInvoice} onClick={() => choose("invoice")}>
            <FileText size={12} /> MSME invoice
          </button>
          <button aria-pressed={!isInvoice} onClick={() => choose("bond")}>
            <Landmark size={12} /> Municipal bond
          </button>
        </div>
      </div>

      <div className="inst-stage">
        <span className="inst-ghost g2" aria-hidden="true" />
        <span className="inst-ghost g1" aria-hidden="true" />

        <motion.div
          className="inst-flip"
          initial={false}
          animate={{ rotateY: isInvoice ? 0 : 180 }}
          transition={{ type: "spring", stiffness: 55, damping: 13, mass: 1 }}
        >
          <Side kind="invoice" active={isInvoice} onExplore={onExploreAsset} />
          <Side kind="bond" active={!isInvoice} onExplore={onExploreAsset} />
        </motion.div>

        {chips.map((c, i) => (
          <span key={i} className={`inst-chip c${i}`} aria-hidden="true">
            <AnimatePresence mode="wait" initial={false}>
              <motion.span
                key={c}
                className="inst-chip-inner"
                initial={{ opacity: 0, y: 10, scale: 0.9 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: -8, scale: 0.95 }}
                transition={{ delay: 0.35 + i * 0.12, duration: 0.35 }}
              >
                <i>
                  <Check size={10} strokeWidth={3} />
                </i>
                {c}
              </motion.span>
            </AnimatePresence>
          </span>
        ))}
      </div>
    </div>
  );
};
