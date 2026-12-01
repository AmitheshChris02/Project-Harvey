import React, { useRef } from "react";
import { motion } from "framer-motion";

const E: [number, number, number, number] = [0.16, 1, 0.3, 1];

const PILLARS = [
  {
    code: "SEBI",
    title: "Municipal debt securities",
    body: "Issued under the SEBI regulations for issue and listing of municipal debt.",
    ref: "SEBI (ILDM) Regulations, 2015",
  },
  {
    code: "RBI",
    title: "Trade receivables",
    body: "Structured as enforceable receivables, discounted through regulated banks.",
    ref: "Factoring Regulation Act, 2011",
  },
  {
    code: "IFSCA",
    title: "Real-world asset rails",
    body: "Engineered against IFSCA's consultation on asset tokenisation.",
    ref: "IFSCA tokenisation consultation",
  },
  {
    code: "DPDPA",
    title: "Privacy by architecture",
    body: "No personal KYC data is written to the shared ledger.",
    ref: "Digital Personal Data Protection Act, 2023",
  },
];

/** Cursor-following spotlight + tilt; writes CSS vars directly so it never re-renders. */
const PillarCard: React.FC<{ p: (typeof PILLARS)[number]; i: number }> = ({ p, i }) => {
  const ref = useRef<HTMLDivElement>(null);

  const onMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const el = ref.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width;
    const y = (e.clientY - r.top) / r.height;
    el.style.setProperty("--mx", `${x * 100}%`);
    el.style.setProperty("--my", `${y * 100}%`);
    el.style.setProperty("--rx", `${(0.5 - y) * 8}deg`);
    el.style.setProperty("--ry", `${(x - 0.5) * 10}deg`);
  };
  const onLeave = () => {
    ref.current?.style.setProperty("--rx", "0deg");
    ref.current?.style.setProperty("--ry", "0deg");
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 40 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: "-60px" }}
      transition={{ delay: i * 0.1, duration: 0.7, ease: E }}
    >
      <div ref={ref} className="pillar-card" onMouseMove={onMove} onMouseLeave={onLeave}>
        <span className="pillar-code">{p.code}</span>
        <div className="pillar-copy">
          <b>{p.title}</b>
          <p>{p.body}</p>
          <span className="pillar-ref">{p.ref}</span>
        </div>
      </div>
    </motion.div>
  );
};

const SEAL_TEXT = "ENFORCEABLE · UNDER · INDIAN · LAW · REAL · CLAIMS · ";

export const LegalPillars: React.FC = () => (
  <div className="legal">
    <div className="legal-head">
      <div>
        <span className="kicker">Enforceable under Indian law</span>
        <h2>
          Real legal claims,
          <br />
          not synthetic tokens.
        </h2>
      </div>
      <svg className="legal-seal" viewBox="0 0 120 120" aria-hidden="true">
        <defs>
          <path id="seal-circle" d="M60,60 m-46,0 a46,46 0 1,1 92,0 a46,46 0 1,1 -92,0" />
        </defs>
        <circle cx="60" cy="60" r="57" className="seal-ring" />
        <circle cx="60" cy="60" r="34" className="seal-ring" />
        <text className="seal-text">
          <textPath href="#seal-circle">{SEAL_TEXT}</textPath>
        </text>
        <text x="60" y="66" textAnchor="middle" className="seal-mark">
          ₹
        </text>
      </svg>
    </div>

    <div className="legal-grid">
      {PILLARS.map((p, i) => (
        <PillarCard key={p.code} p={p} i={i} />
      ))}
    </div>
  </div>
);
