import { PageWrapper } from '../components/layout/Shell';

/**
 * Generic placeholder for routes whose page components are not yet built.
 * Each feature module (tasks 5–20) will replace the router entry with a
 * real page component.
 */
export default function PlaceholderPage({ title }: { title: string }) {
  return (
    <PageWrapper>
      <div className="py-16 text-center">
        <h1 className="text-2xl font-bold text-slate-900">{title}</h1>
        <p className="text-sm text-slate-500 mt-2">
          This module is under construction.
        </p>
      </div>
    </PageWrapper>
  );
}
