import React, { useRef, useState } from "react";
import {
  AnimatePresence,
  motion,
  useMotionValueEvent,
  useScroll,
  useSpring,
  useTransform,
  type MotionValue,
  type Variants,
} from "framer-motion";
import { BatteryFull, Bell, ChevronLeft, Landmark, Signal, Wifi } from "lucide-react";
import { FLOW_STEPS, ROLES, type FlowStep } from "./flowSteps";
import { SCREENS } from "./PhoneScreens";
import { scrollToY } from "../useLenis";

const N = FLOW_STEPS.length;
const E: [number, number, number, number] = [0.16, 1, 0.3, 1];
const SWAY = 14;

const screenVariants: Variants = {
  enter: (d: number) => ({ opacity: 0, x: 70 * d, rotateY: -28 * d, scale: 0.94 }),
  center: { opacity: 1, x: 0, rotateY: 0, scale: 1, transition: { duration: 0.6, ease: E } },
  exit: (d: number) => ({ opacity: 0, x: -70 * d, rotateY: 28 * d, scale: 0.94, transition: { duration: 0.35, ease: E } }),
};

const ProgressFill: React.FC<{ p: MotionValue<number>; i: number }> = ({ p, i }) => {
  const scaleX = useTransform(p, [i / N, (i + 1) / N], [0, 1]);
  return <motion.i style={{ scaleX }} />;
};

const SideTile: React.FC<{ step: FlowStep; side: "left" | "right" }> = ({ step, side }) => {
  const role = ROLES[step.role];
  const left = side === "left";
  return (
    <motion.div
      className="flow-tile"
      data-role={step.role}
      initial={{ opacity: 0, x: left ? "-150%" : "50%", rotateY: left ? 34 : -34, z: -160 }}
      animate={{ opacity: 1, x: left ? "-118%" : "18%", rotateY: left ? 30 : -30, z: -140 }}
      exit={{ opacity: 0, x: left ? "-90%" : "-10%", z: -260 }}
      transition={{ duration: 0.6, ease: E }}
      aria-hidden="true"
    >
      <span className="flow-tile-n">{step.number}</span>
      <b>{step.title}</b>
      <span className="flow-tile-role">{role.label}</span>
      <span className="flow-tile-lines">
        <i />
        <i />
        <i />
      </span>
    </motion.div>
  );
};

export const PhoneFlow: React.FC = () => {
  const ref = useRef<HTMLElement>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start start", "end end"] });
  const { scrollYProgress: entry } = useScroll({ target: ref, offset: ["start end", "start start"] });

  const [index, setIndex] = useState(0);
  const [dir, setDir] = useState(1);
  const indexRef = useRef(0);

  useMotionValueEvent(scrollYProgress, "change", (p) => {
    const i = Math.min(N - 1, Math.max(0, Math.floor(p * N)));
    if (i === indexRef.current) return;
    setDir(i > indexRef.current ? 1 : -1);
    indexRef.current = i;
    setIndex(i);
  });

  // The phone swings to alternate sides at each step's midpoint and passes
  // face-on exactly at the step boundary, which is where the screen swaps.
  const centers = FLOW_STEPS.map((_, i) => (i + 0.5) / N);
  const angles = FLOW_STEPS.map((_, i) => (i % 2 === 0 ? -SWAY : SWAY));
  const swayRaw = useTransform(scrollYProgress, [0, ...centers, 1], [angles[0], ...angles, angles[N - 1]]);
  const rotateY = useSpring(swayRaw, { stiffness: 70, damping: 18, mass: 0.6 });
  const rotateX = useTransform(entry, [0, 1], [38, 5]);
  const scale = useTransform(entry, [0, 1], [0.78, 1]);
  const y = useTransform(entry, [0, 1], [160, 0]);
  const glareX = useTransform(rotateY, [-SWAY, SWAY], ["-30%", "30%"]);

  const step = FLOW_STEPS[index];
  const role = ROLES[step.role];
  const Screen = SCREENS[step.id];

  const jumpTo = (i: number) => {
    const el = ref.current;
    if (!el) return;
    const top = el.getBoundingClientRect().top + window.scrollY;
    const travel = el.offsetHeight - window.innerHeight;
    scrollToY(top + ((i + 0.5) / N) * travel);
  };

  return (
    <section id="lifecycle" ref={ref} className="flow" style={{ "--flow-steps": N } as React.CSSProperties}>
      <div className="flow-sticky">
        <div className="flow-grid">
          <div className="flow-copy">
            <span className="flow-kicker">How it works · one flow, every asset</span>
            <AnimatePresence mode="wait" initial={false}>
              <motion.div
                key={step.id}
                initial={{ opacity: 0, y: 26 * dir, filter: "blur(6px)" }}
                animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
                exit={{ opacity: 0, y: -26 * dir, filter: "blur(6px)" }}
                transition={{ duration: 0.42, ease: E }}
              >
                <div className="flow-count">
                  <b>{step.number}</b>
                  <span>/ {String(N).padStart(2, "0")}</span>
                </div>
                <span className="flow-role" data-role={step.role}>
                  {role.label} · {role.actor}
                </span>
                <h3>{step.title}</h3>
                <p className="flow-desc">{step.description}</p>
                <div className="flow-state">
                  <span>Ledger state</span>
                  <code>{step.ledgerState}</code>
                </div>
                {step.bondNote && (
                  <p className="flow-note">
                    <Landmark size={12} /> {step.bondNote}
                  </p>
                )}
              </motion.div>
            </AnimatePresence>
          </div>

          <div className="flow-stage">
            <AnimatePresence initial={false}>
              {index > 0 && <SideTile key={`l-${FLOW_STEPS[index - 1].id}`} step={FLOW_STEPS[index - 1]} side="left" />}
              {index < N - 1 && <SideTile key={`r-${FLOW_STEPS[index + 1].id}`} step={FLOW_STEPS[index + 1]} side="right" />}
            </AnimatePresence>

            <div className="phone-scaler">
              <motion.div className="phone" data-role={step.role} style={{ rotateY, rotateX, scale, y }}>
                <span className="phone-side phone-side-l1" />
                <span className="phone-side phone-side-l2" />
                <span className="phone-side phone-side-r" />

                <div className="phone-screen">
                  <div className="ph-status">
                    <span>9:41</span>
                    <span className="ph-island" />
                    <span className="ph-status-ic">
                      <Signal size={12} />
                      <Wifi size={12} />
                      <BatteryFull size={15} />
                    </span>
                  </div>

                  <div className="ph-head">
                    <span className="ph-circle">
                      <ChevronLeft size={15} />
                    </span>
                    <AnimatePresence mode="wait" initial={false}>
                      <motion.b
                        key={step.screenTitle}
                        initial={{ opacity: 0, y: 8 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -8 }}
                        transition={{ duration: 0.25 }}
                      >
                        {step.screenTitle}
                      </motion.b>
                    </AnimatePresence>
                    <span className="ph-circle">
                      <Bell size={14} />
                      <i className="ph-badge">{index + 1}</i>
                    </span>
                  </div>

                  <div className="ph-chips">
                    <span className="ph-chip">
                      <span className="dot" /> {role.label}
                    </span>
                    <span className="ph-chip mono">{step.chip}</span>
                  </div>

                  <div className="ph-body">
                    <AnimatePresence mode="popLayout" initial={false} custom={dir}>
                      <motion.div
                        key={step.id}
                        className="ph-screen"
                        custom={dir}
                        variants={screenVariants}
                        initial="enter"
                        animate="center"
                        exit="exit"
                      >
                        <Screen />
                      </motion.div>
                    </AnimatePresence>
                  </div>

                  <div className="ph-cta-wrap">
                    <AnimatePresence mode="wait" initial={false}>
                      <motion.span
                        key={step.cta}
                        className="ph-cta"
                        initial={{ opacity: 0, y: 10, scale: 0.95 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        exit={{ opacity: 0, y: -6, scale: 0.97 }}
                        transition={{ duration: 0.3, ease: E }}
                      >
                        <span className="ph-cta-dot" />
                        {step.cta}
                      </motion.span>
                    </AnimatePresence>
                  </div>

                  <nav className="ph-tabs" aria-hidden="true">
                    {role.tabs.map(({ label, icon: Icon }, i) => (
                      <span key={`${step.role}-${label}`} className={i === step.activeTab ? "on" : undefined}>
                        <Icon size={16} />
                        {label}
                      </span>
                    ))}
                  </nav>

                  <motion.div className="ph-glare" style={{ x: glareX }} />
                </div>

                <div className="phone-float phone-float-ledger">
                  <span className="pf-label">Ledger state · Drunix</span>
                  <AnimatePresence mode="wait" initial={false}>
                    <motion.span
                      key={step.chip}
                      className="pf-state"
                      initial={{ opacity: 0, x: -6 }}
                      animate={{ opacity: 1, x: 0 }}
                      exit={{ opacity: 0, x: 6 }}
                      transition={{ duration: 0.25 }}
                    >
                      {step.chip}
                    </motion.span>
                  </AnimatePresence>
                  <span className="pf-meta">
                    version {index + 1} · channel harvey
                  </span>
                </div>

                <div className="phone-float phone-float-actor">
                  <span className="pf-avatar">{role.initials}</span>
                  <span className="pf-name">
                    <b>{role.actor}</b>
                    <span>acting as {role.label.toLowerCase()}</span>
                  </span>
                </div>
              </motion.div>
            </div>
          </div>
        </div>

        <div className="flow-progress">
          {FLOW_STEPS.map((s, i) => (
            <button
              key={s.id}
              className={i === index ? "on" : undefined}
              onClick={() => jumpTo(i)}
              aria-label={`Step ${s.number}: ${s.title}`}
              aria-current={i === index ? "step" : undefined}
            >
              <span className="seg">
                <ProgressFill p={scrollYProgress} i={i} />
              </span>
              <span className="lbl">
                {s.number} {s.short}
              </span>
            </button>
          ))}
        </div>
      </div>
    </section>
  );
};

export default PhoneFlow;
