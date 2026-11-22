import React, { useState } from "react";
import { CheckCircle2, AlertCircle, Play, RotateCcw, ShieldCheck, Landmark, Lock, ArrowRight, Zap } from "lucide-react";

export const DvPSimulator: React.FC = () => {
  const [stage, setStage] = useState<number>(0);
  const [isRunning, setIsRunning] = useState<boolean>(false);
  const [scenario, setScenario] = useState<"success" | "double_pledge">("success");
  const [logs, setLogs] = useState<Array<{ time: string; msg: string; type: "info" | "success" | "warn" | "error" }>>([]);

  const addLog = (msg: string, type: "info" | "success" | "warn" | "error" = "info") => {
    const time = new Date().toLocaleTimeString("en-IN", { hour12: false });
    setLogs((prev) => [...prev, { time, msg, type }]);
  };

  const runSimulation = () => {
    setStage(0);
    setIsRunning(true);
    setLogs([]);

    addLog(`Initiating Delivery-versus-Payment settlement for SteelCo invoice INV-2026-0143 (₹70,00,000)...`);

    // Step 1: Encumbrance check on Drunix
    setTimeout(() => {
      setStage(1);
      addLog(`Querying NPCI Drunix world state for lien & pledge status...`);

      if (scenario === "double_pledge") {
        setTimeout(() => {
          setStage(-1);
          setIsRunning(false);
          addLog(`[REJECTED] Drunix invariant violation: Invoice INV-2026-0143 has an active lien recorded by HDFC Bank!`, "error");
          addLog(`[SECURITY] Automatic duplicate-financing refusal executed. Zero money moved.`, "warn");
        }, 1200);
        return;
      }

      addLog(`[DRUNIX] Pledge Status: FREE. Obligor attestation: ACKNOWLEDGED. Verification: VERIFIED.`, "success");

      // Step 2: Citi Cash Hold
      setTimeout(() => {
        setStage(2);
        addLog(`Contacting Citibank Regulated Settlement Node for cash hold reservation...`);
        addLog(`[CITI] ₹70,00,000 reserved under DvP escrow hold. Reference: CITI-DVP-HLD-9812.`, "info");

        // Step 3: Simultaneous DvP Handshake
        setTimeout(() => {
          setStage(3);
          addLog(`Executing atomic indivisible swap: Digital Title &rarr; Citibank, Cash Release &rarr; SteelCo account...`);

          // Step 4: Finality
          setTimeout(() => {
            setStage(4);
            setIsRunning(false);
            addLog(`[FINALITY] Ledger transaction 0x9f3e...b1c2 committed on block #4,183!`, "success");
            addLog(`[COMPLETED] DvP settlement successful. SteelCo funded in <1s. Total administrative haircut saved: ₹2,30,000.`, "success");
          }, 1400);
        }, 1200);
      }, 1200);
    }, 1000);
  };

  const reset = () => {
    setStage(0);
    setIsRunning(false);
    setLogs([]);
  };

  return (
    <div className="relative rounded-2xl bg-gradient-to-b from-[#0e172a] to-[#0a101d] border border-white/10 p-6 md:p-8 text-white shadow-2xl overflow-hidden">
      {/* Background glow accents */}
      <div className="absolute top-0 right-0 w-80 h-80 bg-teal-500/10 rounded-full blur-3xl pointer-events-none" />
      <div className="absolute bottom-0 left-0 w-80 h-80 bg-blue-500/10 rounded-full blur-3xl pointer-events-none" />

      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 pb-6 border-b border-white/10 relative z-10">
        <div>
          <div className="flex items-center gap-2">
            <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-teal-500/10 text-teal-400 border border-teal-500/30">
              Interactive Engine
            </span>
            <span className="text-xs text-slate-200">BIS Compliant Delivery-versus-Payment</span>
          </div>
          <h3 className="text-xl md:text-2xl font-bold mt-1.5 text-white">Live DvP Settlement Simulator</h3>
          <p className="text-xs text-slate-200 mt-1 max-w-xl">
            Experience how real-time money movement and digital claim ownership transfer happen as a single indivisible atomic action.
          </p>
        </div>

        {/* Controls */}
        <div className="flex items-center gap-2.5">
          <div className="flex bg-slate-900/90 rounded-lg p-1 border border-white/10 text-xs">
            <button
              onClick={() => { setScenario("success"); reset(); }}
              className={`px-3 py-1.5 rounded-md font-semibold transition ${
                scenario === "success" ? "bg-teal-600 text-white font-bold shadow" : "text-slate-300 hover:text-white"
              }`}
            >
              Standard DvP Flow
            </button>
            <button
              onClick={() => { setScenario("double_pledge"); reset(); }}
              className={`px-3 py-1.5 rounded-md font-semibold transition ${
                scenario === "double_pledge" ? "bg-amber-600 text-white font-bold shadow" : "text-slate-300 hover:text-white"
              }`}
            >
              Simulate Double-Financing Attack
            </button>
          </div>

          <button
            onClick={runSimulation}
            disabled={isRunning}
            className="flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-bold bg-gradient-to-r from-teal-600 to-emerald-600 text-white hover:from-teal-500 hover:to-emerald-500 disabled:opacity-50 transition shadow-lg shadow-teal-500/20"
          >
            <Play size={13} fill="currentColor" /> {isRunning ? "Executing..." : "Run Simulator"}
          </button>

          {stage !== 0 && (
            <button
              onClick={reset}
              className="p-2 rounded-lg bg-slate-800 text-slate-300 hover:text-white border border-white/10 transition"
              title="Reset simulator"
            >
              <RotateCcw size={14} />
            </button>
          )}
        </div>
      </div>

      {/* Simulator 4-Step Visual Rail */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-3 my-7 relative z-10">
        {/* Step 1 */}
        <div
          className={`p-4 rounded-xl border transition-all duration-300 ${
            stage === 1
              ? "bg-teal-500/10 border-teal-500/50 shadow-[0_0_20px_rgba(20,184,166,0.2)]"
              : stage > 1
              ? "bg-slate-900/50 border-emerald-500/30"
              : stage === -1
              ? "bg-red-500/10 border-red-500/40"
              : "bg-slate-900/40 border-white/5 opacity-60"
          }`}
        >
          <div className="flex items-center justify-between mb-2">
            <span className="text-[10px] font-mono text-slate-200 uppercase font-bold">Stage 01</span>
            {stage > 1 ? (
              <CheckCircle2 size={16} className="text-emerald-400" />
            ) : stage === -1 ? (
              <AlertCircle size={16} className="text-red-400" />
            ) : (
              <Lock size={15} className={stage === 1 ? "text-teal-400 animate-spin" : "text-slate-300"} />
            )}
          </div>
          <div className="font-bold text-sm text-white">Lien & Encumbrance Check</div>
          <div className="text-[11px] text-slate-200 mt-1">Drunix smart contracts verify claim is unpledged.</div>
          <div className="mt-3 text-[10px] font-mono">
            {stage === 1 ? (
              <span className="text-teal-300 animate-pulse font-semibold">Checking world state...</span>
            ) : stage > 1 ? (
              <span className="text-emerald-400 font-semibold">PASSED: No prior liens</span>
            ) : stage === -1 ? (
              <span className="text-red-400 font-semibold">FAILED: Already pledged</span>
            ) : (
              <span className="text-slate-300">Standby</span>
            )}
          </div>
        </div>

        {/* Step 2 */}
        <div
          className={`p-4 rounded-xl border transition-all duration-300 ${
            stage === 2
              ? "bg-amber-500/10 border-amber-500/50 shadow-[0_0_20px_rgba(245,158,11,0.2)]"
              : stage > 2
              ? "bg-slate-900/50 border-emerald-500/30"
              : "bg-slate-900/40 border-white/5 opacity-60"
          }`}
        >
          <div className="flex items-center justify-between mb-2">
            <span className="text-[10px] font-mono text-slate-200 uppercase font-bold">Stage 02</span>
            {stage > 2 ? (
              <CheckCircle2 size={16} className="text-emerald-400" />
            ) : (
              <Landmark size={15} className={stage === 2 ? "text-amber-400 animate-bounce" : "text-slate-300"} />
            )}
          </div>
          <div className="font-bold text-sm text-white">Citibank Cash Hold</div>
          <div className="text-[11px] text-slate-200 mt-1">Escrow hold placed on ₹70,00,000 settlement liquidity.</div>
          <div className="mt-3 text-[10px] font-mono">
            {stage === 2 ? (
              <span className="text-amber-300 animate-pulse font-semibold">Placing regulated hold...</span>
            ) : stage > 2 ? (
              <span className="text-emerald-400 font-semibold">FUNDS RESERVED</span>
            ) : (
              <span className="text-slate-300">Standby</span>
            )}
          </div>
        </div>

        {/* Step 3 */}
        <div
          className={`p-4 rounded-xl border transition-all duration-300 ${
            stage === 3
              ? "bg-blue-500/10 border-blue-500/50 shadow-[0_0_20px_rgba(59,130,246,0.2)]"
              : stage > 3
              ? "bg-slate-900/50 border-emerald-500/30"
              : "bg-slate-900/40 border-white/5 opacity-60"
          }`}
        >
          <div className="flex items-center justify-between mb-2">
            <span className="text-[10px] font-mono text-slate-400 uppercase">Stage 03</span>
            {stage > 3 ? (
              <CheckCircle2 size={16} className="text-emerald-400" />
            ) : (
              <Zap size={15} className={stage === 3 ? "text-blue-400 animate-pulse" : "text-slate-500"} />
            )}
          </div>
          <div className="font-bold text-sm text-white">Atomic Swap Handshake</div>
          <div className="text-[11px] text-slate-400 mt-1">Simultaneous ownership transfer and money disbursement.</div>
          <div className="mt-3 text-[10px] font-mono">
            {stage === 3 ? (
              <span className="text-blue-300 animate-pulse">Executing DvP swap...</span>
            ) : stage > 3 ? (
              <span className="text-emerald-400">SWAP EXECUTED</span>
            ) : (
              <span className="text-slate-500">Standby</span>
            )}
          </div>
        </div>

        {/* Step 4 */}
        <div
          className={`p-4 rounded-xl border transition-all duration-300 ${
            stage === 4
              ? "bg-emerald-500/15 border-emerald-500/50 shadow-[0_0_20px_rgba(16,185,129,0.3)]"
              : "bg-slate-900/40 border-white/5 opacity-60"
          }`}
        >
          <div className="flex items-center justify-between mb-2">
            <span className="text-[10px] font-mono text-slate-400 uppercase">Stage 04</span>
            {stage === 4 ? (
              <CheckCircle2 size={16} className="text-emerald-400" />
            ) : (
              <ShieldCheck size={15} className="text-slate-500" />
            )}
          </div>
          <div className="font-bold text-sm text-white">Settlement Finality</div>
          <div className="text-[11px] text-slate-400 mt-1">Citibank receives title custody; SteelCo receives cash.</div>
          <div className="mt-3 text-[10px] font-mono">
            {stage === 4 ? (
              <span className="text-emerald-300 font-bold">SETTLED IN 780ms</span>
            ) : (
              <span className="text-slate-500">Standby</span>
            )}
          </div>
        </div>
      </div>

      {/* Terminal / Live Console Log */}
      <div className="rounded-xl bg-black/60 border border-white/10 p-4 font-mono text-xs relative z-10">
        <div className="flex items-center justify-between pb-2 mb-2 border-b border-white/5 text-[10px] text-slate-400">
          <div className="flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-emerald-400 animate-ping" />
            <span>REAL-TIME AUDIT LOG CONSOLE</span>
          </div>
          <span>IDEMPOTENCY KEY: dvp-sim-{Date.now().toString().slice(-6)}</span>
        </div>

        <div className="space-y-1.5 max-h-36 overflow-y-auto pr-2">
          {logs.length === 0 ? (
            <div className="text-slate-500 italic py-2">
              Ready. Click "Run Simulator" or test "Simulate Double-Financing Attack" to view the automated execution pipeline.
            </div>
          ) : (
            logs.map((log, idx) => (
              <div key={idx} className="flex items-start gap-2 leading-relaxed">
                <span className="text-slate-500 select-none">{log.time}</span>
                <span
                  className={
                    log.type === "success"
                      ? "text-emerald-400"
                      : log.type === "error"
                      ? "text-red-400 font-bold"
                      : log.type === "warn"
                      ? "text-amber-300 font-semibold"
                      : "text-slate-300"
                  }
                >
                  {log.msg}
                </span>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
