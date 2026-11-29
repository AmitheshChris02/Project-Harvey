import React from "react";
import { useNavigate } from "react-router-dom";
import { Landmark, ShieldCheck, ArrowRight, ExternalLink, Lock, Zap } from "lucide-react";
import { Hero3DStage } from "./Hero3DStage";
import { DvPSimulator } from "./DvPSimulator";
import { LifecycleExplorer } from "./LifecycleExplorer";
import { WorkspacesShowcase } from "./WorkspacesShowcase";
import { useAuth } from "../../app/providers";
import { Button } from "../ui";

export const LandingPage: React.FC = () => {
  const { user } = useAuth();
  const nav = useNavigate();

  const handleLaunchWorkspace = (path: string) => {
    nav(user ? path : "/login");
  };

  const scrollTo = (id: string) => {
    document.getElementById(id)?.scrollIntoView({ behavior: "smooth" });
  };

  return (
    <div className="landing">
      <header className="landing-nav">
        <div className="landing-nav-inner">
          <button className="brand" onClick={() => scrollTo("hero")} aria-label="Harvey, back to top">
            <span className="brand-mark" aria-hidden="true">
              H
            </span>
            <span className="brand-name">Harvey</span>
            <span className="brand-sub">TASR</span>
          </button>

          <nav className="nav-links" aria-label="Sections">
            <button onClick={() => scrollTo("hero")}>Overview</button>
            <button onClick={() => scrollTo("dvp-sim")}>DvP simulator</button>
            <button onClick={() => scrollTo("lifecycle")}>Lifecycle</button>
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
                <Button size="sm" variant="ghost" onClick={() => nav("/login")}>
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

      <section id="hero" className="hero">
        <div className="hero-inner">
          <div>
            <p className="hero-kicker">
              <span className="dot-live" aria-hidden="true" />
              Live on NPCI Drunix, settled through Citibank
            </p>

            <h1>
              Verification, once.
              <br />
              Finance, everywhere.
            </h1>

            <p className="hero-lede">
              Harvey records legally recognised claims on a shared, permissioned rail. One obligor attestation is
              inherited by every financier, duplicate pledges are refused by contract, and money moves only against
              title.
            </p>

            <div className="hero-actions">
              <Button onClick={() => (user ? nav("/marketplace") : nav("/signup"))}>
                {user ? "Open the marketplace" : "Create an account"} <ArrowRight size={13} />
              </Button>
              <Button variant="secondary" onClick={() => scrollTo("dvp-sim")}>
                Run a settlement
              </Button>
            </div>

            <div className="hero-trust">
              <span>
                <ShieldCheck size={13} /> No double-financing
              </span>
              <span>
                <Lock size={13} /> Permissioned consensus
              </span>
              <span>
                <Landmark size={13} /> Regulated settlement
              </span>
            </div>
          </div>

          <div>
            <Hero3DStage
              onExploreAsset={(id) => (user ? nav(`/marketplace/assets/${id}`) : nav("/signup"))}
            />
          </div>
        </div>
      </section>

      <section className="stat-bar" aria-label="Targets">
        <div className="stat-grid">
          <div className="stat">
            <b>₹100,000 Cr</b>
            <span>MSME liquidity target</span>
          </div>
          <div className="stat">
            <b>&lt; 850 ms</b>
            <span>Atomic DvP finality</span>
          </div>
          <div className="stat">
            <b>Zero</b>
            <span>Duplicate pledges accepted</span>
          </div>
          <div className="stat">
            <b>100%</b>
            <span>RBI and SEBI aligned</span>
          </div>
        </div>
      </section>

      <section className="section">
        <div className="section-head">
          <span className="kicker">The problem</span>
          <h2>Verification has no shared memory</h2>
          <p>
            Every bank re-verifies the same invoice from scratch: ten days of delay, a ₹3 lakh haircut on a ₹1 crore
            claim, and no defence against the same receivable being pledged twice.
          </p>
        </div>

        <div className="two-up">
          <div className="sheet">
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
          </div>

          <div className="sheet">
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
                <b>₹5,000 retail units.</b> Chennai municipal debt reaches everyday investors, with coupon servicing
                automated.
              </li>
            </ul>
          </div>
        </div>
      </section>

      <section id="dvp-sim" className="section">
        <DvPSimulator />
      </section>

      <section id="lifecycle" className="section">
        <LifecycleExplorer />
      </section>

      <section id="workspaces" className="section">
        <WorkspacesShowcase onLaunchWorkspace={handleLaunchWorkspace} />
      </section>

      <section className="section" style={{ borderTop: "1px solid var(--rule)" }}>
        <div className="section-head">
          <span className="kicker">Enforceable under Indian law</span>
          <h2>Real legal claims, not synthetic tokens</h2>
        </div>

        <div className="pillar-grid">
          <div className="pillar">
            <div className="pillar-label">SEBI</div>
            <b>Municipal debt securities</b>
            <p>Issued under the SEBI regulations for issue and listing of municipal debt.</p>
          </div>
          <div className="pillar">
            <div className="pillar-label">RBI</div>
            <b>Trade receivables</b>
            <p>Structured as enforceable receivables, discounted through regulated banks.</p>
          </div>
          <div className="pillar">
            <div className="pillar-label">IFSCA</div>
            <b>Real-world asset rails</b>
            <p>Engineered against IFSCA's consultation on asset tokenisation.</p>
          </div>
          <div className="pillar">
            <div className="pillar-label">DPDPA 2023</div>
            <b>Privacy by architecture</b>
            <p>No personal KYC data is written to the shared ledger.</p>
          </div>
        </div>
      </section>

      <footer className="landing-foot">
        <div className="landing-foot-inner">
          <span className="flex items-center gap-2">
            <Zap size={12} /> Harvey · Trusted asset &amp; settlement rail
          </span>

          <nav aria-label="Footer">
            <a href="http://localhost:3001/api-docs" target="_blank" rel="noreferrer">
              API reference
            </a>
            <button onClick={() => nav("/signup")}>Create account</button>
            <button onClick={() => scrollTo("hero")}>Back to top</button>
          </nav>

          <span>Built on NPCI Drunix and the Citibank settlement rail.</span>
        </div>
      </footer>
    </div>
  );
};
