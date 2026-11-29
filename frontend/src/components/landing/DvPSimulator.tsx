import React, { useState } from "react";
import { CheckCircle2, AlertCircle, Play, RotateCcw, ShieldCheck, Landmark, Lock, Zap } from "lucide-react";
import { Button } from "../ui";

type CellState = "idle" | "active" | "done" | "failed";

const stateFor = (stage: number, index: number, failed = false): CellState => {
  if (failed) return "failed";
  if (stage === index) return "active";
  if (stage > index) return "done";
  return "idle";
};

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

    addLog(`Initiating delivery-versus-payment for INV-2026-0143 (₹70,00,000).`);

    setTimeout(() => {
      setStage(1);
      addLog(`Querying Drunix world state for lien and pledge status.`);

      if (scenario === "double_pledge") {
        setTimeout(() => {
          setStage(-1);
          setIsRunning(false);
          addLog(`Rejected. INV-2026-0143 carries an active lien recorded by HDFC Bank.`, "error");
          addLog(`Duplicate-financing refusal executed. No money moved.`, "warn");
        }, 1200);
        return;
      }

      addLog(`Pledge status free. Obligor attestation acknowledged. Verification valid.`, "success");

      setTimeout(() => {
        setStage(2);
        addLog(`Citibank settlement node contacted for cash hold reservation.`);
        addLog(`₹70,00,000 reserved under escrow hold CITI-DVP-HLD-9812.`);

        setTimeout(() => {
          setStage(3);
          addLog(`Executing the indivisible swap: title to Citibank, cash to SteelCo.`);

          setTimeout(() => {
            setStage(4);
            setIsRunning(false);
            addLog(`Committed as transaction 0x9f3e…b1c2 on block 4,183.`, "success");
            addLog(`Settled in under a second. Administrative haircut avoided: ₹2,30,000.`, "success");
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
    <div className="card p-5 md:p-7">
      <div className="memo-head">
        <div>
          <span className="kicker">Interactive engine</span>
          <h3>Settlement memo</h3>
          <p>
            Watch money and title change hands as one indivisible action, or test what the rail does when the same
            claim is pledged twice.
          </p>
        </div>

        <div className="memo-controls">
          <div className="seg" role="group" aria-label="Scenario">
            <button
              aria-pressed={scenario === "success"}
              onClick={() => {
                setScenario("success");
                reset();
              }}
            >
              Standard flow
            </button>
            <button
              aria-pressed={scenario === "double_pledge"}
              onClick={() => {
                setScenario("double_pledge");
                reset();
              }}
            >
              Double-financing attack
            </button>
          </div>

          <Button onClick={runSimulation} disabled={isRunning}>
            <Play size={12} fill="currentColor" /> {isRunning ? "Executing" : "Run simulator"}
          </Button>

          {stage !== 0 && (
            <Button variant="ghost" size="sm" onClick={reset} aria-label="Reset simulator" title="Reset simulator">
              <RotateCcw size={13} />
            </Button>
          )}
        </div>
      </div>

      <div className="stage-grid">
        <div className="stage-cell" data-state={stateFor(stage, 1, stage === -1)}>
          <div className="stage-top">
            <span>Stage 01</span>
            {stage > 1 ? (
              <CheckCircle2 size={14} className="text-passbook" />
            ) : stage === -1 ? (
              <AlertCircle size={14} className="text-margin" />
            ) : (
              <Lock size={13} className={stage === 1 ? "text-passbook" : "text-slate-400"} />
            )}
          </div>
          <h4>Lien and encumbrance</h4>
          <p>Contracts confirm the claim is unpledged.</p>
          <div
            className="stage-status"
            data-tone={stage === 1 ? "wait" : stage > 1 ? "ok" : stage === -1 ? "bad" : undefined}
          >
            {stage === 1
              ? "Checking world state…"
              : stage > 1
              ? "Passed. No prior liens."
              : stage === -1
              ? "Failed. Already pledged."
              : "Standby"}
          </div>
        </div>

        <div className="stage-cell" data-state={stateFor(stage, 2)}>
          <div className="stage-top">
            <span>Stage 02</span>
            {stage > 2 ? (
              <CheckCircle2 size={14} className="text-passbook" />
            ) : (
              <Landmark size={13} className={stage === 2 ? "text-[#7A5A12]" : "text-slate-400"} />
            )}
          </div>
          <h4>Citibank cash hold</h4>
          <p>Escrow hold placed on ₹70,00,000 of settlement liquidity.</p>
          <div className="stage-status" data-tone={stage === 2 ? "wait" : stage > 2 ? "ok" : undefined}>
            {stage === 2 ? "Placing regulated hold…" : stage > 2 ? "Funds reserved." : "Standby"}
          </div>
        </div>

        <div className="stage-cell" data-state={stateFor(stage, 3)}>
          <div className="stage-top">
            <span>Stage 03</span>
            {stage > 3 ? (
              <CheckCircle2 size={14} className="text-passbook" />
            ) : (
              <Zap size={13} className={stage === 3 ? "text-stamp" : "text-slate-400"} />
            )}
          </div>
          <h4>Atomic swap</h4>
          <p>Ownership and cash move in the same transaction.</p>
          <div className="stage-status" data-tone={stage === 3 ? "wait" : stage > 3 ? "ok" : undefined}>
            {stage === 3 ? "Executing swap…" : stage > 3 ? "Swap executed." : "Standby"}
          </div>
        </div>

        <div className="stage-cell" data-state={stage === 4 ? "done" : "idle"}>
          <div className="stage-top">
            <span>Stage 04</span>
            {stage === 4 ? (
              <CheckCircle2 size={14} className="text-passbook" />
            ) : (
              <ShieldCheck size={13} className="text-slate-400" />
            )}
          </div>
          <h4>Settlement finality</h4>
          <p>Citibank holds title in custody; SteelCo holds the cash.</p>
          <div className="stage-status" data-tone={stage === 4 ? "ok" : undefined}>
            {stage === 4 ? "Settled in 780 ms." : "Standby"}
          </div>
        </div>
      </div>

      <div className="audit">
        <div className="audit-head">
          <span>Audit log</span>
          <span>Idempotency key dvp-sim-{Date.now().toString().slice(-6)}</span>
        </div>

        <div className="audit-body">
          {logs.length === 0 ? (
            <div className="audit-empty">
              Ready. Run the standard flow, or switch to the double-financing attack.
            </div>
          ) : (
            logs.map((log, idx) => (
              <div
                key={idx}
                className="audit-row"
                data-tone={
                  log.type === "success" ? "ok" : log.type === "error" ? "bad" : log.type === "warn" ? "warn" : undefined
                }
              >
                <time>{log.time}</time>
                <span>{log.msg}</span>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
