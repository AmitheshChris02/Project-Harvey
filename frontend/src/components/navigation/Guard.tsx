import React from "react";
import {LockKeyhole} from "lucide-react";
import {useAuth} from "../../app/providers";
export function Guard({perm,children}:{perm:string;children:React.ReactNode}){const {user}=useAuth();if(!user?.permissions?.includes(perm))return <div className="card p-10 text-center max-w-xl mx-auto"><LockKeyhole size={28} className="mx-auto text-slate-400 mb-3"/><div className="font-bold text-navy">403 · Access restricted</div><p className="text-xs muted mt-2">Your current demo role does not have permission to access this workspace function.</p></div>;return <>{children}</>}
