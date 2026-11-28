export default function DemoDataLabel() {
  return import.meta.env.MODE === 'production' ? null : <span className="ml-2 text-[10px] font-semibold text-slate-400">Demo data</span>;
}
