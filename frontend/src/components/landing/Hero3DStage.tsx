import React, { useState, useEffect } from "react";
import { ShieldCheck, FileText, Landmark, ArrowRight, Lock, CheckCircle2, Zap } from "lucide-react";

export const Hero3DStage: React.FC<{ onExploreAsset?: (id: string) => void }> = ({ onExploreAsset }) => {
  const [assetType, setAssetType] = useState<"invoice" | "bond">("invoice");
  const [tilt, setTilt] = useState({ rx: 0, ry: 0 });
  const [isHovered, setIsHovered] = useState(false);

  // Subtle mouse tilt effect
  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    const centerX = rect.width / 2;
    const centerY = rect.height / 2;
    const rx = ((y - centerY) / centerY) * -8;
    const ry = ((x - centerX) / centerX) * 10;
    setTilt({ rx, ry });
  };

  const handleMouseLeave = () => {
    setIsHovered(false);
    setTilt({ rx: 0, ry: 0 });
  };

  useEffect(() => {
    if (isHovered) return;
    const interval = setInterval(() => {
      const t = Date.now() / 2400;
      setTilt({
        rx: Math.sin(t) * 3,
        ry: Math.cos(t) * 4,
      });
    }, 50);
    return () => clearInterval(interval);
  }, [isHovered]);

  return (
    <div className="relative w-full max-w-lg mx-auto py-2 select-none">
      {/* Sleek Segmented Switcher */}
      <div className="flex items-center justify-center p-1 bg-slate-900/90 backdrop-blur-md rounded-xl border border-white/10 max-w-xs mx-auto mb-4 shadow-xl">
        <button
          onClick={() => setAssetType("invoice")}
          className={`flex-1 flex items-center justify-center gap-1.5 py-1.5 rounded-lg text-xs font-semibold transition-all ${
            assetType === "invoice"
              ? "bg-teal-600 text-white font-bold shadow-md shadow-teal-500/20"
              : "text-slate-300 hover:text-white"
          }`}
        >
          <FileText size={13} /> MSME Invoice
        </button>
        <button
          onClick={() => setAssetType("bond")}
          className={`flex-1 flex items-center justify-center gap-1.5 py-1.5 rounded-lg text-xs font-semibold transition-all ${
            assetType === "bond"
              ? "bg-blue-600 text-white font-bold shadow-md shadow-blue-500/20"
              : "text-slate-300 hover:text-white"
          }`}
        >
          <Landmark size={13} /> Municipal Bond
        </button>
      </div>

      {/* 3D Glassmorphic Showcase Card */}
      <div
        onMouseMove={handleMouseMove}
        onMouseEnter={() => setIsHovered(true)}
        onMouseLeave={handleMouseLeave}
        style={{
          transform: `perspective(1000px) rotateX(${tilt.rx}deg) rotateY(${tilt.ry}deg)`,
          transition: isHovered ? "transform 0.08s ease-out" : "transform 0.4s ease-out",
        }}
        className="relative rounded-2xl p-[1px] bg-gradient-to-b from-white/20 via-white/5 to-teal-500/20 shadow-[0_20px_50px_rgba(0,0,0,0.6)]"
      >
        <div className="relative rounded-2xl bg-[#0a1120]/95 backdrop-blur-2xl border border-white/10 p-6 overflow-hidden">
          {/* Subtle Corner Glow */}
          <div
            className={`absolute -top-16 -right-16 w-44 h-44 rounded-full blur-3xl pointer-events-none transition-colors duration-500 ${
              assetType === "invoice" ? "bg-teal-500/20" : "bg-blue-500/20"
            }`}
          />

          {/* Top Identifier Row */}
          <div className="flex items-center justify-between pb-4 border-b border-white/10">
            <div className="flex items-center gap-2">
              <div
                className={`w-7 h-7 rounded-lg flex items-center justify-center text-white ${
                  assetType === "invoice" ? "bg-teal-500/20 text-teal-400" : "bg-blue-500/20 text-blue-400"
                }`}
              >
                {assetType === "invoice" ? <FileText size={15} /> : <Landmark size={15} />}
              </div>
              <span className="text-xs font-mono font-semibold text-slate-300">
                {assetType === "invoice" ? "INV-2026-0143" : "MUN-CHN-2041"}
              </span>
            </div>

            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-semibold tracking-wide uppercase bg-emerald-500/10 text-emerald-300 border border-emerald-500/30">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
              Verified & Lien-Free
            </span>
          </div>

          {/* Main Face Value */}
          <div className="py-5">
            <span className="text-[11px] font-medium text-slate-200 uppercase tracking-wider block">
              {assetType === "invoice" ? "Face Value (Verified Receivable)" : "Total Issue Size (Debt Security)"}
            </span>
            <div className="text-3xl sm:text-4xl font-extrabold text-white tracking-tight mt-1 flex items-baseline gap-2">
              <span>{assetType === "invoice" ? "₹72,50,000" : "₹500 Crore"}</span>
              <span className="text-xs font-semibold text-teal-400 font-mono">
                {assetType === "invoice" ? "Net 90d" : "8.00% p.a."}
              </span>
            </div>
          </div>

          {/* Clean Counterparties Grid */}
          <div className="grid grid-cols-2 gap-3 p-3.5 rounded-xl bg-white/[0.04] border border-white/10 mb-4 text-xs">
            <div>
              <span className="text-[10px] text-slate-200 uppercase font-medium">
                {assetType === "invoice" ? "Supplier / MSME" : "Municipal Issuer"}
              </span>
              <div className="font-semibold text-white mt-0.5 truncate">
                {assetType === "invoice" ? "SteelCo Pvt Ltd" : "Chennai Municipal Corp"}
              </div>
            </div>
            <div>
              <span className="text-[10px] text-slate-200 uppercase font-medium">
                {assetType === "invoice" ? "Corporate Obligor" : "Retail Unit Face"}
              </span>
              <div className="font-semibold text-white mt-0.5 truncate">
                {assetType === "invoice" ? "Tata Motors Ltd" : "₹5,000 / unit"}
              </div>
            </div>
          </div>

          {/* Minimal DvP Guarantee Strip */}
          <div className="p-3 rounded-xl bg-gradient-to-r from-teal-950/40 to-slate-900/60 border border-teal-500/20 flex items-center justify-between text-xs mb-4">
            <div className="flex items-center gap-2">
              <Zap size={14} className="text-teal-400" />
              <div>
                <div className="font-semibold text-white text-[11px]">Citibank DvP Rail Ready</div>
                <div className="text-[10px] text-slate-200">Atomic cash & digital title exchange</div>
              </div>
            </div>
            <span className="text-[10px] font-mono font-bold text-teal-300 bg-teal-500/10 px-2 py-0.5 rounded border border-teal-500/20">
              &lt;850ms
            </span>
          </div>

          {/* Action Footer */}
          <div className="pt-2 flex items-center justify-between">
            <span className="text-[11px] text-slate-200 flex items-center gap-1.5 font-mono">
              <Lock size={12} className="text-teal-400" />
              NPCI Drunix Consensus
            </span>

            {onExploreAsset && (
              <button
                onClick={() => onExploreAsset(assetType === "invoice" ? "INV-2026-0143" : "MUN-CHN-2041")}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-white/10 text-white hover:bg-white/20 transition"
              >
                View Asset Details <ArrowRight size={13} />
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
