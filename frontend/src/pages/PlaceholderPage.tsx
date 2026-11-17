import {Building2} from "lucide-react";
export function Placeholder({name}:{name:string}){return <div className="max-w-2xl mx-auto mt-16 text-center card p-12"><div className="w-12 h-12 bg-slate-100 rounded-xl mx-auto flex items-center justify-center mb-4"><Building2/></div><div className="page-title">{name}</div><p className="text-sm muted mt-3">Provided by another module</p></div>}
