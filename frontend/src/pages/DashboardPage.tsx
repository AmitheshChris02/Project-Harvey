import { PageWrapper } from '../components/layout/Shell';
import { useAuth } from '../contexts/AuthContext';
import IndividualDashboard from '../features/dashboard/IndividualDashboard';
import OrgDashboard from '../features/dashboard/OrgDashboard';
export default function DashboardPage() { const { user } = useAuth(); return <PageWrapper><h1 className="page-title">Dashboard</h1><p className="text-sm text-slate-500 mt-1">Your role-specific workspace overview.</p><div className="mt-6">{user?.role === 'PUBLIC_INVESTOR' ? <IndividualDashboard /> : <OrgDashboard />}</div></PageWrapper>; }
