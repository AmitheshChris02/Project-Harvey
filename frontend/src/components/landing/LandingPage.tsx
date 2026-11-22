import React from "react";
import { useNavigate } from "react-router-dom";
import {
  Landmark,
  ShieldCheck,
  ArrowRight,
  Sparkles,
  ExternalLink,
  Lock,
  Play,
  Zap,
  Building,
  Check,
  AlertTriangle,
} from "lucide-react";
import { HeroCanvas } from "./HeroCanvas";
import { Hero3DStage } from "./Hero3DStage";
import { DvPSimulator } from "./DvPSimulator";
import { LifecycleExplorer } from "./LifecycleExplorer";
import { WorkspacesShowcase } from "./WorkspacesShowcase";
import { DemoRolesGrid } from "./DemoRolesGrid";
import { useAuth } from "../../app/providers";

export const LandingPage: React.FC = () => {
  const { user } = useAuth();
  const nav = useNavigate();

  const handleLaunchWorkspace = (path: string) => {
    if (user) {
      nav(path);
    } else {
      nav("/login");
    }
  };

  const scrollTo = (id: string) => {
    const el = document.getElementById(id);
    if (el) {
      el.scrollIntoView({ behavior: "smooth" });
    }
  };

  return (
    <div className="min-h-screen bg-[#060b14] text-slate-100 font-sans selection:bg-teal-500 selection:text-white overflow-x-hidden">
      {/* ──────────────── 1. FLOATING SAAS NAVBAR ──────────────── */}
      <header className="fixed top-0 left-0 right-0 z-50 bg-[#060b14]/80 backdrop-blur-xl border-b border-white/10 px-4 lg:px-8 py-3.5 transition-all">
        <div className="max-w-7xl mx-auto flex items-center justify-between">
          {/* Logo & Brand */}
          <div className="flex items-center gap-2.5 cursor-pointer" onClick={() => scrollTo("hero")}>
            <div className="w-8 h-8 rounded-lg bg-gradient-to-tr from-teal-500 to-blue-600 text-white flex items-center justify-center font-bold shadow-md shadow-teal-500/20">
              <Landmark size={17} />
            </div>
            <div className="flex items-baseline gap-2">
              <span className="text-sm font-black tracking-wider text-white">PROJECT HARVEY</span>
              <span className="text-[10px] text-slate-300 hidden sm:inline font-medium">TASR</span>
            </div>
          </div>

          {/* Clean Navigation Links */}
          <nav className="hidden lg:flex items-center gap-7 text-xs font-semibold text-slate-300">
            <button onClick={() => scrollTo("hero")} className="hover:text-teal-400 transition">
              Overview
            </button>
            <button onClick={() => scrollTo("dvp-sim")} className="hover:text-teal-400 transition flex items-center gap-1.5">
              <Zap size={12} className="text-amber-400" /> DvP Simulator
            </button>
            <button onClick={() => scrollTo("lifecycle")} className="hover:text-teal-400 transition">
              10-Stage Rail
            </button>
            <button onClick={() => scrollTo("workspaces")} className="hover:text-teal-400 transition">
              Three Workspaces
            </button>
            <button onClick={() => scrollTo("demo-roles")} className="hover:text-teal-400 transition">
              Demo Personas
            </button>
            <a
              href="http://localhost:3001/api-docs"
              target="_blank"
              rel="noreferrer"
              className="hover:text-teal-400 transition flex items-center gap-1 text-slate-400"
            >
              API Docs <ExternalLink size={10} />
            </a>
          </nav>

          {/* Quick Action */}
          <div className="flex items-center gap-3">
            <div className="hidden sm:flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-slate-900 border border-white/10 text-[10px] font-mono text-slate-400">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
              <span>Drunix Network Online</span>
            </div>

            {user ? (
              <button
                onClick={() =>
                  nav(user.defaultWorkspace === "marketplace" ? "/marketplace" : `/${user.defaultWorkspace}`)
                }
                className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-bold bg-teal-600 text-white hover:bg-teal-500 transition shadow-md shadow-teal-500/20"
              >
                Enter App <ArrowRight size={13} />
              </button>
            ) : (
              <div className="flex items-center gap-2">
                <button
                  onClick={() => nav("/login")}
                  className="px-3 py-1.5 rounded-lg text-xs font-semibold text-slate-300 hover:text-white transition"
                >
                  Sign In
                </button>
                <button
                  onClick={() => scrollTo("demo-roles")}
                  className="flex items-center gap-1 px-3.5 py-1.5 rounded-lg text-xs font-bold bg-teal-600 text-white hover:bg-teal-500 transition shadow"
                >
                  1-Click Demo <Sparkles size={12} className="text-white" />
                </button>
              </div>
            )}
          </div>
        </div>
      </header>

      {/* ──────────────── 2. HERO SECTION (CLEAN & SPACIOUS) ──────────────── */}
      <section id="hero" className="relative pt-32 pb-20 md:pt-40 md:pb-28 overflow-hidden min-h-[85vh] flex flex-col justify-center">
        {/* Subtle 3D Canvas Background */}
        <HeroCanvas />

        <div className="max-w-7xl mx-auto px-4 lg:px-8 relative z-10 w-full">
          <div className="grid lg:grid-cols-12 gap-12 lg:gap-14 items-center">
            {/* Left Narrative Column */}
            <div className="lg:col-span-7 space-y-6 text-center lg:text-left">
              {/* Eyebrow Pill */}
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-teal-500/10 border border-teal-500/25 text-teal-300 text-xs font-semibold">
                <Sparkles size={12} className="text-teal-400" />
                <span>NPCI Drunix &bull; Citibank Settlement Rail</span>
              </div>

              {/* Clean Headline */}
              <h1 className="text-4xl sm:text-5xl lg:text-6xl font-black text-white tracking-tight leading-[1.08]">
                Moving{' '}
              <span
                style={{
                  background: 'linear-gradient(90deg, #2dd4bf, #38bdf8)',
                  WebkitBackgroundClip: 'text',
                  WebkitTextFillColor: 'transparent',
                  backgroundClip: 'text',
                }}
              >
                Claims
              </span>{' '}
              at the Speed of Money.
              </h1>

              {/* Focused Subheadline */}
              <p className="text-sm sm:text-base text-slate-300 font-normal leading-relaxed max-w-xl mx-auto lg:mx-0">
                A shared, permissioned rail for moving legally recognized claims — eliminating duplicate verification,
                preventing double-financing fraud, and unlocking atomic Delivery-versus-Payment (DvP).
              </p>

              {/* Simplified Action Row */}
              <div className="flex flex-wrap items-center justify-center lg:justify-start gap-3 pt-1">
                <button
                  onClick={() => (user ? nav("/marketplace") : scrollTo("demo-roles"))}
                  className="flex items-center gap-2 px-5 py-3 rounded-xl text-xs font-bold bg-teal-600 text-white hover:bg-teal-500 transition shadow-lg shadow-teal-500/20 transform hover:-translate-y-0.5"
                >
                  {user ? "Open Live Marketplace" : "Launch Interactive Demo"} <ArrowRight size={14} />
                </button>

                <button
                  onClick={() => scrollTo("dvp-sim")}
                  className="flex items-center gap-2 px-4 py-3 rounded-xl text-xs font-semibold bg-white/5 text-slate-200 hover:text-white hover:bg-white/10 border border-white/10 transition"
                >
                  <Play size={12} fill="currentColor" className="text-teal-400" /> Try DvP Simulator
                </button>
              </div>

              {/* Minimal Trust Strip */}
              <div className="pt-3 flex flex-wrap items-center justify-center lg:justify-start gap-5 text-[11px] text-slate-400 font-medium">
                <span className="flex items-center gap-1.5">
                  <ShieldCheck size={14} className="text-emerald-400" /> Zero Double-Financing Risk
                </span>
                <span className="flex items-center gap-1.5">
                  <Lock size={13} className="text-teal-400" /> Permissioned Consensus
                </span>
                <span className="flex items-center gap-1.5">
                  <Landmark size={13} className="text-blue-400" /> Regulated Citi Settlement
                </span>
              </div>
            </div>

            {/* Right 3D Showcase Card */}
            <div className="lg:col-span-5">
              <Hero3DStage onExploreAsset={(id) => (user ? nav(`/marketplace/assets/${id}`) : scrollTo("demo-roles"))} />
            </div>
          </div>
        </div>
      </section>

      {/* ──────────────── 3. SLEEK METRIC BAR ──────────────── */}
      <section className="border-y border-white/10 bg-[#070d18]/90 backdrop-blur-md py-6">
        <div className="max-w-7xl mx-auto px-4 lg:px-8">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-6 text-center">
            <div>
              <div className="text-2xl md:text-3xl font-extrabold text-white">₹100,000 Cr</div>
              <div className="text-[11px] text-slate-400 uppercase tracking-wider font-semibold mt-0.5">MSME Liquidity Target</div>
            </div>
            <div>
              <div className="text-2xl md:text-3xl font-extrabold text-teal-400">&lt; 850 ms</div>
              <div className="text-[11px] text-slate-400 uppercase tracking-wider font-semibold mt-0.5">Atomic DvP Finality</div>
            </div>
            <div>
              <div className="text-2xl md:text-3xl font-extrabold text-emerald-400">0% Fraud</div>
              <div className="text-[11px] text-slate-400 uppercase tracking-wider font-semibold mt-0.5">Duplicate Pledge Guard</div>
            </div>
            <div>
              <div className="text-2xl md:text-3xl font-extrabold text-blue-400">100% Regulated</div>
              <div className="text-[11px] text-slate-400 uppercase tracking-wider font-semibold mt-0.5">RBI & SEBI Aligned</div>
            </div>
          </div>
        </div>
      </section>

      {/* ──────────────── 4. CLEAN PROBLEM VS SOLUTION ──────────────── */}
      <section className="py-20 md:py-24 max-w-7xl mx-auto px-4 lg:px-8">
        <div className="text-center max-w-2xl mx-auto mb-14">
          <span className="text-xs font-mono font-bold uppercase tracking-widest text-teal-400">The Problem & Fix</span>
          <h2 className="text-2xl md:text-3xl font-extrabold text-white tracking-tight mt-1">
            Why Verification Has No Shared Memory
          </h2>
          <p className="text-xs md:text-sm text-slate-400 mt-2">
            Every bank today independently re-verifies the same invoice from scratch — creating a 10-day delay, a ₹3 Lakh fee haircut, and severe duplicate-financing vulnerability.
          </p>
        </div>

        <div className="grid md:grid-cols-2 gap-6">
          {/* Current Manual State */}
          <div className="rounded-2xl bg-slate-900/40 border border-white/10 p-6 md:p-7 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-white/10">
              <span className="text-xs font-mono font-bold uppercase text-red-400">Today's Fragmented Reality</span>
              <AlertTriangle size={14} className="text-red-400" />
            </div>
            <ul className="space-y-3 text-xs text-slate-300">
              <li className="flex items-start gap-2.5">
                <span className="w-1.5 h-1.5 rounded-full bg-red-400 mt-1.5 flex-shrink-0" />
                <span><b>Duplicate Due Diligence:</b> ₹3 Lakh loss per ₹1 Cr invoice because each bank redoes manual checks from scratch.</span>
              </li>
              <li className="flex items-start gap-2.5">
                <span className="w-1.5 h-1.5 rounded-full bg-red-400 mt-1.5 flex-shrink-0" />
                <span><b>Double-Pledging Fraud:</b> Dishonest suppliers submit identical invoices to multiple financiers simultaneously.</span>
              </li>
              <li className="flex items-start gap-2.5">
                <span className="w-1.5 h-1.5 rounded-full bg-red-400 mt-1.5 flex-shrink-0" />
                <span><b>Retail Exclusion:</b> Municipal bonds require institutional lot sizes; citizens cannot buy debt for local infrastructure.</span>
              </li>
            </ul>
          </div>

          {/* Project Harvey Solution */}
          <div className="rounded-2xl bg-gradient-to-b from-teal-950/20 to-slate-900/60 border border-teal-500/30 p-6 md:p-7 space-y-4 shadow-lg shadow-teal-500/5">
            <div className="flex items-center justify-between pb-3 border-b border-white/10">
              <span className="text-xs font-mono font-bold uppercase text-teal-400">Project Harvey Rail</span>
              <ShieldCheck size={16} className="text-emerald-400" />
            </div>
            <ul className="space-y-3 text-xs text-slate-300">
              <li className="flex items-start gap-2.5">
                <span className="w-1.5 h-1.5 rounded-full bg-teal-400 mt-1.5 flex-shrink-0" />
                <span><b>Attest Once, Inherit Free:</b> Tata Motors acknowledges goods once; every financier inherits the verified fact instantly.</span>
              </li>
              <li className="flex items-start gap-2.5">
                <span className="w-1.5 h-1.5 rounded-full bg-teal-400 mt-1.5 flex-shrink-0" />
                <span><b>Smart Contract Encumbrance Guard:</b> Invoices already pledged elsewhere are automatically rejected by Drunix.</span>
              </li>
              <li className="flex items-start gap-2.5">
                <span className="w-1.5 h-1.5 rounded-full bg-teal-400 mt-1.5 flex-shrink-0" />
                <span><b>Fractional ₹5,000 Retail Units:</b> Chennai municipal debt accessible to everyday citizens with automated coupon servicing.</span>
              </li>
            </ul>
          </div>
        </div>
      </section>

      {/* ──────────────── 5. DVP SIMULATOR WIDGET ──────────────── */}
      <section id="dvp-sim" className="py-12 max-w-7xl mx-auto px-4 lg:px-8">
        <DvPSimulator />
      </section>

      {/* ──────────────── 6. UNIVERSAL 10-STAGE LIFECYCLE ──────────────── */}
      <section id="lifecycle" className="py-12 max-w-7xl mx-auto px-4 lg:px-8">
        <LifecycleExplorer />
      </section>

      {/* ──────────────── 7. THREE WORKSPACES SHOWCASE ──────────────── */}
      <section id="workspaces" className="py-12 max-w-7xl mx-auto px-4 lg:px-8">
        <WorkspacesShowcase onLaunchWorkspace={handleLaunchWorkspace} />
      </section>

      {/* ──────────────── 8. 1-CLICK DEMO ROLES ──────────────── */}
      <section id="demo-roles" className="py-12 max-w-7xl mx-auto px-4 lg:px-8">
        <DemoRolesGrid />
      </section>

      {/* ──────────────── 9. REGULATORY PILLARS ──────────────── */}
      <section className="py-16 border-t border-white/10 bg-[#070d18]">
        <div className="max-w-7xl mx-auto px-4 lg:px-8">
          <div className="text-center max-w-xl mx-auto mb-10">
            <span className="text-xs font-mono text-teal-400 uppercase tracking-widest font-bold">
              Enforceable Under Indian Law
            </span>
            <h2 className="text-xl md:text-2xl font-bold text-white mt-1">
              Real Legal Claims, Not Synthetic Tokens
            </h2>
          </div>

          <div className="grid grid-cols-2 md:grid-cols-4 gap-4 text-xs">
            <div className="p-4 rounded-xl bg-slate-900/60 border border-white/5 space-y-1.5">
              <div className="text-teal-400 font-bold uppercase font-mono text-[10px]">SEBI Norms</div>
              <div className="font-semibold text-white">Municipal Debt Securities</div>
              <div className="text-slate-400 text-[11px] leading-relaxed">
                Complies with SEBI (Issue & Listing of Municipal Debt) Regulations.
              </div>
            </div>

            <div className="p-4 rounded-xl bg-slate-900/60 border border-white/5 space-y-1.5">
              <div className="text-blue-400 font-bold uppercase font-mono text-[10px]">RBI Mandates</div>
              <div className="font-semibold text-white">Trade Receivables Discounting</div>
              <div className="text-slate-400 text-[11px] leading-relaxed">
                Structured as legally enforceable receivables; money moves only through regulated banks.
              </div>
            </div>

            <div className="p-4 rounded-xl bg-slate-900/60 border border-white/5 space-y-1.5">
              <div className="text-purple-400 font-bold uppercase font-mono text-[10px]">IFSCA Guidelines</div>
              <div className="font-semibold text-white">Real-World Asset Rails</div>
              <div className="text-slate-400 text-[11px] leading-relaxed">
                Engineered to IFSCA's active consultation on asset tokenization.
              </div>
            </div>

            <div className="p-4 rounded-xl bg-slate-900/60 border border-white/5 space-y-1.5">
              <div className="text-emerald-400 font-bold uppercase font-mono text-[10px]">DPDPA 2023</div>
              <div className="font-semibold text-white">Privacy by Architecture</div>
              <div className="text-slate-400 text-[11px] leading-relaxed">
                Zero personal KYC or PII stored on the shared ledger.
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ──────────────── 10. CLEAN FOOTER ──────────────── */}
      <footer className="border-t border-white/10 bg-[#050811] py-10 text-slate-400 text-xs">
        <div className="max-w-7xl mx-auto px-4 lg:px-8 flex flex-col md:flex-row items-center justify-between gap-6">
          <div className="flex items-center gap-2.5">
            <div className="w-6 h-6 rounded-md bg-teal-500/20 text-teal-400 border border-teal-500/40 flex items-center justify-center font-bold">
              <Landmark size={13} />
            </div>
            <span className="text-white font-bold text-xs">Project Harvey &bull; TASR</span>
          </div>

          <div className="flex items-center gap-6 text-[11px]">
            <a href="http://localhost:3001/api-docs" target="_blank" rel="noreferrer" className="hover:text-white transition">
              Swagger API
            </a>
            <button onClick={() => scrollTo("demo-roles")} className="hover:text-white transition">
              Demo Personas
            </button>
            <button onClick={() => scrollTo("hero")} className="hover:text-white transition">
              Back to Top &uarr;
            </button>
          </div>

          <div className="text-[10px] text-slate-500">
            Built on NPCI Drunix & Citibank DvP Settlement Rail.
          </div>
        </div>
      </footer>
    </div>
  );
};
