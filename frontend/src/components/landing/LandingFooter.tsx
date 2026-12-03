import React, { useRef } from "react";
import { motion, useMotionValue, useScroll, useSpring, useTransform, type MotionValue } from "framer-motion";
import { ArrowRight, ArrowUp, ExternalLink } from "lucide-react";

const API_DOCS = "http://localhost:3001/api-docs";

/** Drifts toward the cursor while hovered, springs back on leave. */
const Magnetic: React.FC<{ children: React.ReactNode; strength?: number }> = ({ children, strength = 0.35 }) => {
  const ref = useRef<HTMLSpanElement>(null);
  const mx = useMotionValue(0);
  const my = useMotionValue(0);
  const x = useSpring(mx, { stiffness: 220, damping: 16, mass: 0.4 });
  const y = useSpring(my, { stiffness: 220, damping: 16, mass: 0.4 });

  return (
    <motion.span
      ref={ref}
      className="magnetic"
      style={{ x, y }}
      onMouseMove={(e) => {
        const r = ref.current?.getBoundingClientRect();
        if (!r) return;
        mx.set((e.clientX - (r.left + r.width / 2)) * strength);
        my.set((e.clientY - (r.top + r.height / 2)) * strength);
      }}
      onMouseLeave={() => {
        mx.set(0);
        my.set(0);
      }}
    >
      {children}
    </motion.span>
  );
};

const WORD = "HARVEY".split("");

const Letter: React.FC<{ p: MotionValue<number>; i: number; children: string }> = ({ p, i, children }) => {
  const end = Math.min(1, 0.55 + i * 0.08);
  const y = useTransform(p, [0, end], ["105%", "0%"]);
  return (
    <span className="foot-letter-mask">
      <motion.span className="foot-letter" style={{ y }}>
        {children}
      </motion.span>
    </span>
  );
};

export const LandingFooter: React.FC<{
  onNavigate: (id: string) => void;
  onSignup: () => void;
  onSignin: () => void;
  signedIn: boolean;
}> = ({ onNavigate, onSignup, onSignin, signedIn }) => {
  const wordRef = useRef<HTMLDivElement>(null);
  const { scrollYProgress } = useScroll({ target: wordRef, offset: ["start end", "end end"] });

  return (
    <footer className="foot">
      <div className="foot-inner">
        <div className="foot-cta">
          <motion.h2
            initial={{ opacity: 0, y: 40 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, margin: "-80px" }}
            transition={{ duration: 0.8, ease: [0.16, 1, 0.3, 1] }}
          >
            Put your first asset
            <br />
            <em>on the rail.</em>
          </motion.h2>
          <div className="foot-cta-actions">
            <Magnetic>
              <button className="foot-btn primary" onClick={onSignup}>
                {signedIn ? "Open your workspace" : "Create an account"} <ArrowRight size={16} />
              </button>
            </Magnetic>
            <Magnetic strength={0.25}>
              <a className="foot-btn" href={API_DOCS} target="_blank" rel="noreferrer">
                Read the API <ExternalLink size={14} />
              </a>
            </Magnetic>
          </div>
        </div>

        <div className="foot-cols">
          <div className="foot-col">
            <span className="foot-col-h">Explore</span>
            <button onClick={() => onNavigate("hero")}>Overview</button>
            <button onClick={() => onNavigate("lifecycle")}>How it works</button>
            <button onClick={() => onNavigate("workspaces")}>Workspaces</button>
          </div>
          <div className="foot-col">
            <span className="foot-col-h">Build</span>
            <a href={API_DOCS} target="_blank" rel="noreferrer">
              API reference
            </a>
            {!signedIn && <button onClick={onSignin}>Sign in</button>}
            <button onClick={onSignup}>{signedIn ? "Your workspace" : "Create account"}</button>
          </div>
          <div className="foot-col">
            <span className="foot-col-h">Network</span>
            <span className="foot-status">
              <i aria-hidden="true" /> Drunix online
            </span>
            <span>NPCI Drunix · channel harvey</span>
            <span>Settled through Citibank</span>
          </div>
          <div className="foot-col foot-col-end">
            <button className="foot-top" onClick={() => onNavigate("hero")} aria-label="Back to top">
              <ArrowUp size={18} />
            </button>
          </div>
        </div>

        <div ref={wordRef} className="foot-word" aria-label="Harvey">
          {WORD.map((ch, i) => (
            <Letter key={i} p={scrollYProgress} i={i}>
              {ch}
            </Letter>
          ))}
        </div>

        <div className="foot-base">
          <span>
            <img src="/logo.svg" alt="" width={18} height={18} /> Harvey · Trusted asset &amp; settlement rail
          </span>
          <span>Built on NPCI Drunix and the Citibank settlement rail.</span>
        </div>
      </div>
    </footer>
  );
};
