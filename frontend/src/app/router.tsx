import {Link,Navigate,Route,Routes,useLocation} from "react-router-dom";
import {useAuth} from "./providers";
import {wsPath,postLoginPath,fromState,WS_LABEL} from "../components/navigation/workspaces";
import {Guard} from "../components/navigation/Guard";
import {Shell} from "../layouts/WorkspaceLayout";
import {Login} from "../pages/auth/LoginPage";
import {Placeholder} from "../pages/PlaceholderPage";
import {Overview} from "../pages/marketplace/OverviewPage";
import {Explore} from "../pages/marketplace/ExplorePage";
import {Detail} from "../pages/marketplace/AssetDetailsPage";
import {Requests} from "../pages/marketplace/RequestsPage";
import {Originate} from "../pages/marketplace/OriginatePage";
import {Portfolio} from "../pages/marketplace/PortfolioPage";
import {Transactions,TransactionDetail} from "../pages/marketplace/TransactionsPage";
import {Documents} from "../pages/marketplace/DocumentsPage";
export function AppRoutes(){const {user}=useAuth();const loc=useLocation();return <Routes><Route path="/login" element={user?<Navigate to={postLoginPath(user,fromState(loc.state))} replace/>:<Login/>}/><Route path="/operations/*" element={<Shell><Placeholder name="Citi Banking Operations"/></Shell>}/><Route path="/governance/*" element={<Shell><Placeholder name="Governance & Regulatory Oversight"/></Shell>}/><Route path="/marketplace" element={<Shell><Guard perm="overview"><Overview/></Guard></Shell>}/><Route path="/marketplace/explore" element={<Shell><Guard perm="explore"><Explore/></Guard></Shell>}/><Route path="/marketplace/assets/:assetId" element={<Shell><Detail/></Shell>}/><Route path="/marketplace/requests" element={<Shell><Guard perm="requests"><Requests/></Guard></Shell>}/><Route path="/marketplace/originate" element={<Shell><Guard perm={user?.role==="MUNICIPAL_ISSUER"?"originate-bond":"originate-invoice"}><Originate/></Guard></Shell>}/><Route path="/marketplace/portfolio" element={<Shell><Guard perm="portfolio"><Portfolio/></Guard></Shell>}/><Route path="/marketplace/transactions" element={<Shell><Guard perm="transactions"><Transactions/></Guard></Shell>}/><Route path="/marketplace/transactions/:id" element={<Shell><TransactionDetail/></Shell>}/><Route path="/marketplace/documents" element={<Shell><Guard perm="documents"><Documents/></Guard></Shell>}/><Route path="/" element={<Navigate to={user?wsPath(user.defaultWorkspace):"/login"} replace/>}/><Route path="*" element={<NotFound/>}/></Routes>}

/** 404 for unknown URLs: in-app link (no full reload) to the user's own default workspace, or to sign-in. */
function NotFound(){const {user}=useAuth();const to=user?wsPath(user.defaultWorkspace):"/login";const label=user?`Go to ${WS_LABEL[user.defaultWorkspace]||user.defaultWorkspace}`:"Go to sign in";return <div className="min-h-screen flex items-center justify-center p-5"><div className="card p-10 text-center max-w-md w-full"><div className="page-title">404 · Page not found</div><p className="text-sm muted mt-2">The page you’re looking for doesn’t exist or has moved.</p><Link className="btn btn-primary mt-6" to={to} replace>{label}</Link></div></div>}
