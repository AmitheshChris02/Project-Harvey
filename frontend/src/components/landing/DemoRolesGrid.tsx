import React, { useState } from "react";
import { UserCheck, Shield, Building, Landmark, Users, Briefcase, Key, ArrowRight, Loader2 } from "lucide-react";
import { useAuth } from "../../app/providers";
import { useNavigate } from "react-router-dom";

interface DemoRole {
  title: string;
  role: string;
  org: string;
  email: string;
  badgeTone: string;
  icon: any;
  actionSummary: string;
  defaultWorkspace: string;
}

const DEMO_ROLES: DemoRole[] = [
  {
    title: "MSME Originator",
    role: "ORIGINATOR",
    org: "SteelCo Pvt Ltd",
    email: "steelco@tasr.demo",
    badgeTone: "bg-blue-500/20 text-blue-300 border-blue-500/30",
    icon: Building,
    actionSummary: "Register invoices, attach delivery proof, and request Citi purchase.",
    defaultWorkspace: "marketplace",
  },
  {
    title: "Corporate Obligor",
    role: "OBLIGOR",
    org: "Tata Motors Ltd",
    email: "tata@tasr.demo",
    badgeTone: "bg-amber-500/20 text-amber-300 border-amber-500/30",
    icon: Shield,
    actionSummary: "Acknowledge goods received or dispute delivery discrepancy.",
    defaultWorkspace: "marketplace",
  },
  {
    title: "Accountable Verifier",
    role: "VERIFIER",
    org: "TASR Verifier",
    email: "verifier@tasr.demo",
    badgeTone: "bg-emerald-500/20 text-emerald-300 border-emerald-500/30",
    icon: UserCheck,
    actionSummary: "Record permanent verified attestation on the network.",
    defaultWorkspace: "marketplace",
  },
  {
    title: "Citi Trade Desk",
    role: "CITI_BUYER",
    org: "Citibank N.A.",
    email: "citi@tasr.demo",
    badgeTone: "bg-teal-500/20 text-teal-300 border-teal-500/30",
    icon: Briefcase,
    actionSummary: "Review verified receivables and issue purchase/discounting offers.",
    defaultWorkspace: "marketplace",
  },
  {
    title: "Municipal Issuer",
    role: "MUNICIPAL_ISSUER",
    org: "Chennai Municipal Corp",
    email: "chennai@tasr.demo",
    badgeTone: "bg-pink-500/20 text-pink-300 border-pink-500/30",
    icon: Landmark,
    actionSummary: "Issue green project bonds and track milestone fund release.",
    defaultWorkspace: "marketplace",
  },
  {
    title: "Retail Investor",
    role: "PUBLIC_INVESTOR",
    org: "Priya Capital",
    email: "priya@tasr.demo",
    badgeTone: "bg-purple-500/20 text-purple-300 border-purple-500/30",
    icon: Users,
    actionSummary: "Buy ₹5,000 fractional bond units and trade on secondary market.",
    defaultWorkspace: "marketplace",
  },
  {
    title: "Citi Operations",
    role: "CITI_OPERATIONS",
    org: "Citibank Operations",
    email: "citiops@tasr.demo",
    badgeTone: "bg-indigo-500/20 text-indigo-300 border-indigo-500/30",
    icon: Landmark,
    actionSummary: "Manage regulated DvP settlement queue, custody, and reconciliation.",
    defaultWorkspace: "operations",
  },
  {
    title: "Network Admin",
    role: "NETWORK_ADMIN",
    org: "NPCI Infrastructure",
    email: "admin@tasr.demo",
    badgeTone: "bg-cyan-500/20 text-cyan-300 border-cyan-500/30",
    icon: Key,
    actionSummary: "Monitor Drunix consensus nodes, policies, and regulatory audit log.",
    defaultWorkspace: "governance",
  },
];

export const DemoRolesGrid: React.FC = () => {
  const { login } = useAuth();
  const nav = useNavigate();
  const [loadingRole, setLoadingRole] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleLaunch = async (role: DemoRole) => {
    setLoadingRole(role.email);
    setErrorMsg(null);
    try {
      const u = (await login(role.email, "Password123")) as any;
      const targetWorkspace = u?.defaultWorkspace || role.defaultWorkspace || "marketplace";
      nav(targetWorkspace === "marketplace" ? "/marketplace" : `/${targetWorkspace}`);
    } catch (err: any) {
      setErrorMsg(`Failed to launch as ${role.title}: ${err.message || "Is backend running?"}`);
    } finally {
      setLoadingRole(null);
    }
  };

  return (
    <div className="py-8">
      <div className="text-center max-w-2xl mx-auto mb-10">
        <span className="px-3 py-1 rounded-full text-[10px] font-bold uppercase tracking-wider bg-emerald-500/10 text-emerald-400 border border-emerald-500/30 inline-flex items-center gap-1.5 mb-3">
          <Key size={12} /> Instant Role Sandbox
        </span>
        <h2 className="text-2xl md:text-4xl font-extrabold text-white tracking-tight">
          Test Any Stakeholder with 1-Click
        </h2>
        <p className="text-xs md:text-sm text-slate-400 mt-2">
          Experience how each stakeholder views the rail. Click any persona below to launch their authenticated
          session instantly (password: <code className="text-teal-400 font-mono">Password123</code>).
        </p>
        {errorMsg && (
          <div className="mt-3 p-3 rounded-lg bg-red-500/10 border border-red-500/30 text-red-400 text-xs font-medium">
            {errorMsg}
          </div>
        )}
      </div>

      <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {DEMO_ROLES.map((r) => {
          const Icon = r.icon;
          const isLoading = loadingRole === r.email;

          return (
            <div
              key={r.email}
              className="rounded-xl bg-slate-900/60 border border-white/10 p-5 flex flex-col justify-between hover:bg-slate-900 hover:border-teal-500/40 transition group relative overflow-hidden"
            >
              <div>
                <div className="flex items-center justify-between mb-3">
                  <div className="w-8 h-8 rounded-lg bg-white/5 border border-white/10 flex items-center justify-center text-slate-300 group-hover:text-teal-400 transition">
                    <Icon size={16} />
                  </div>
                  <span className={`px-2 py-0.5 rounded-full text-[9px] font-mono font-bold uppercase border ${r.badgeTone}`}>
                    {r.role}
                  </span>
                </div>

                <div className="font-bold text-white text-sm">{r.title}</div>
                <div className="text-[11px] text-teal-400 font-medium mt-0.5">{r.org}</div>
                <p className="text-xs text-slate-300 mt-2.5 leading-relaxed">{r.actionSummary}</p>
              </div>

              <div className="mt-5 pt-3 border-t border-white/5">
                <button
                  onClick={() => handleLaunch(r)}
                  disabled={!!loadingRole}
                  className="w-full flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg text-xs font-bold bg-white/10 text-white hover:bg-teal-600 hover:text-white transition disabled:opacity-50"
                >
                  {isLoading ? (
                    <>
                      <Loader2 size={13} className="animate-spin" /> Launching...
                    </>
                  ) : (
                    <>
                      Launch as {r.title.split(" ")[0]} <ArrowRight size={13} />
                    </>
                  )}
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
