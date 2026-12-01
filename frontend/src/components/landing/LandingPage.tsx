import React, { lazy, Suspense, useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { motion, useInView, useScroll, useTransform } from "framer-motion";
import { Landmark, ShieldCheck, ArrowRight, ExternalLink, Lock } from "lucide-react";
import { Hero3DStage } from "./Hero3DStage";
import { WorkspacesShowcase } from "./WorkspacesShowcase";
import { PhoneFlow } from "./flow/PhoneFlow";
import { Reveal, RevealGroup, RevealItem } from "./Reveal";
import { TiltCard } from "./TiltCard";
import { ScrollRevealText } from "./ScrollRevealText";
import { CountUp } from "./CountUp";
import { LedgerMarquee } from "./LedgerMarquee";
import { LegalPillars } from "./LegalPillars";
import { KineticHeadline } from "./KineticHeadline";
import { LandingFooter } from "./LandingFooter";
import { scrollToId, useLenis } from "./useLenis";
import { useAuth } from "../../app/providers";
import { Button } from "../ui";

const HeroScene3D = lazy(() => import("./HeroScene3D"));

const PROBLEM =
  "Every bank re-verifies the same invoice from scratch — ten days of delay, a ₹3 lakh haircut on a ₹1 crore claim, and no defence against the same receivable being pledged twice.";

export const LandingPage: React.FC = () => {
  const { user } = useAuth();
  const nav = useNavigate();
  const [scrolled, setScrolled] = useState(false);
  const [show3DScene, setShow3DScene] = useState(() => typeof window !== "undefined" && window.innerWidth >= 768);

  useLenis();

  const heroRef = useRef<HTMLElement>(null);
  const heroInView = useInView(heroRef);
  const { scrollYProgress: heroProgress } = useScroll({ target: heroRef, offset: ["start start", "end start"] });
  const heroTextY = useTransform(heroProgress, [0, 1], [0, -140]);
  const heroTextOpacity = useTransform(heroProgress, [0, 0.75], [1, 0]);
  const heroCardY = useTransform(heroProgress, [0, 1], [0, -70]);
  const heroCardRotX = useTransform(heroProgress, [0, 1], [0, 22]);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    // Cursor spotlight: CSS vars on the hero, so moving the mouse never re-renders.
    const hero = heroRef.current;
    if (!hero) return;
    const onMove = (e: PointerEvent) => {
      const r = hero.getBoundingClientRect();
      hero.style.setProperty("--hx", `${e.clientX - r.left}px`);
      hero.style.setProperty("--hy", `${e.clientY - r.top}px`);
    };
    hero.addEventListener("pointermove", onMove, { passive: true });
    return () => hero.removeEventListener("pointermove", onMove);
  }, []);

  useEffect(() => {
    // The 3D scene is skipped below 768px — see .hero-scene-wrap's matching
    // media query. Checked once on mount plus on resize/rotate, not on every
    // scroll tick.
    const onResize = () => setShow3DScene(window.innerWidth >= 768);
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  const handleLaunchWorkspace = (path: string) => {
    nav(user ? path : "/login");
  };

  const scrollTo = scrollToId;

  return (
    <div className="landing">
      <header className={`landing-nav${scrolled ? " is-scrolled" : ""}`}>
        <div className="landing-nav-inner">
          <button className="brand" onClick={() => scrollTo("hero")} aria-label="Harvey, back to top">
            <img src="/logo.svg" alt="" width={27} height={27} className="brand-mark-img" aria-hidden="true" />
            <span className="brand-name">Harvey</span>
            <span className="brand-sub">TASR</span>
          </button>

          <nav className="nav-links" aria-label="Sections">
            <button onClick={() => scrollTo("hero")}>Overview</button>
            <button onClick={() => scrollTo("lifecycle")}>How it works</button>
            <button onClick={() => scrollTo("workspaces")}>Workspaces</button>
            <button onClick={() => nav("/signup")}>Create account</button>
            <a href="http://localhost:3001/api-docs" target="_blank" rel="noreferrer">
              API docs <ExternalLink size={10} />
            </a>
          </nav>

          <div className="nav-cta">
            <span className="net-status">
              <span className="dot-live" aria-hidden="true" />
              Network online
            </span>
            {user ? (
              <Button
                size="sm"
                onClick={() =>
                  nav(user.defaultWorkspace === "marketplace" ? "/marketplace" : `/${user.defaultWorkspace}`)
                }
              >
                Enter workspace
              </Button>
            ) : (
              <>
                <Button size="sm" variant="ghost" className="nav-signin-btn" onClick={() => nav("/login")}>
                  Sign in
                </Button>
                <Button size="sm" onClick={() => nav("/signup")}>
                  Get started
                </Button>
              </>
            )}
          </div>
        </div>
      </header>

      <section id="hero" className="hero" ref={heroRef}>
        <div className="hero-spotlight" aria-hidden="true" />
        {show3DScene && (
          <div className="hero-scene-wrap" aria-hidden="true">
            <Suspense fallback={null}>
              <HeroScene3D scrollProgress={heroProgress} active={heroInView} />
            </Suspense>
          </div>
        )}

        <div className="hero-inner">
          <motion.div style={{ y: heroTextY, opacity: heroTextOpacity }}>
          <RevealGroup stagger={0.1}>
            <RevealItem>
              <p className="hero-kicker">
                <span className="dot-live" aria-hidden="true" />
                Live on NPCI Drunix, settled through Citibank
              </p>
            </RevealItem>

            <KineticHeadline lines={["Verification, once.", "Finance, everywhere."]} />

            <RevealItem>
              <p className="hero-lede">
                Harvey records legally recognised claims on a shared, permissioned rail. One obligor attestation is
                inherited by every financier, duplicate pledges are refused by contract, and money moves only against
                title.
              </p>
            </RevealItem>

            <RevealItem className="hero-actions">
              <Button onClick={() => (user ? nav("/marketplace") : nav("/signup"))}>
                {user ? "Open the marketplace" : "Create an account"} <ArrowRight size={13} />
              </Button>
              <Button variant="secondary" onClick={() => scrollTo("lifecycle")}>
                See how it works
              </Button>
            </RevealItem>

            <RevealItem className="hero-trust">
              <span>
                <ShieldCheck size={13} /> No double-financing
              </span>
              <span>
                <Lock size={13} /> Permissioned consensus
              </span>
              <span>
                <Landmark size={13} /> Regulated settlement
              </span>
            </RevealItem>
          </RevealGroup>
          </motion.div>

          <motion.div style={{ y: heroCardY, rotateX: heroCardRotX, transformPerspective: 1100 }}>
            <Reveal delay={0.15}>
              <TiltCard>
                <Hero3DStage
                  onExploreAsset={(id) => (user ? nav(`/marketplace/assets/${id}`) : nav("/signup"))}
                />
              </TiltCard>
            </Reveal>
          </motion.div>
        </div>

        <LedgerMarquee />
      </section>

      <section className="stat-bar" aria-label="Targets">
        <RevealGroup className="stat-grid" stagger={0.06}>
          <RevealItem className="stat">
            <b>
              <CountUp to={100000} prefix="₹" suffix=" Cr" />
            </b>
            <span>MSME liquidity target</span>
          </RevealItem>
          <RevealItem className="stat">
            <b>
              <CountUp to={850} prefix="< " suffix=" ms" duration={1.2} />
            </b>
            <span>Atomic DvP finality</span>
          </RevealItem>
          <RevealItem className="stat">
            <b>Zero</b>
            <span>Duplicate pledges accepted</span>
          </RevealItem>
          <RevealItem className="stat">
            <b>
              <CountUp to={100} suffix="%" />
            </b>
            <span>RBI and SEBI aligned</span>
          </RevealItem>
        </RevealGroup>
      </section>

      <section className="section">
        <Reveal>
          <div className="section-head">
            <span className="kicker">The problem</span>
            <h2>Verification has no shared memory</h2>
          </div>
        </Reveal>
        <ScrollRevealText className="problem-statement" text={PROBLEM} />

        <RevealGroup className="two-up" stagger={0.12}>
          <RevealItem className="sheet">
            <div className="sheet-head">
              <span>Today, in isolation</span>
              <span className="badge red">Fragmented</span>
            </div>
            <ul className="ledger-list">
              <li>
                <b>Duplicate due diligence.</b> Each financier repeats the same manual checks, and the cost lands on the
                supplier.
              </li>
              <li>
                <b>Double pledging.</b> Identical invoices reach several financiers at once, with no shared record to
                contradict them.
              </li>
              <li>
                <b>Retail exclusion.</b> Municipal debt trades in institutional lot sizes, so citizens cannot hold the
                infrastructure they fund.
              </li>
            </ul>
          </RevealItem>

          <RevealItem className="sheet">
            <div className="sheet-head">
              <span>On the Harvey rail</span>
              <span className="badge green">Shared record</span>
            </div>
            <ul className="ledger-list">
              <li>
                <b>Attest once, inherit freely.</b> Tata Motors acknowledges the goods once; every later financier
                inherits that verified fact.
              </li>
              <li>
                <b>Encumbrance guard.</b> A claim already pledged elsewhere is refused by the contract before money is
                reserved.
              </li>
              <li>
                <b>Atomic settlement.</b> Funds and ledger units move in one transaction — or neither moves, so no one
                is ever left holding cash without title.
              </li>
            </ul>
          </RevealItem>
        </RevealGroup>
      </section>

      <PhoneFlow />

      <section id="workspaces" className="section">
        <WorkspacesShowcase onLaunchWorkspace={handleLaunchWorkspace} />
      </section>

      <section className="section">
        <LegalPillars />
      </section>

      <LandingFooter
        signedIn={!!user}
        onNavigate={scrollTo}
        onSignup={() => (user ? nav("/marketplace") : nav("/signup"))}
        onSignin={() => nav("/login")}
      />
    </div>
  );
};
