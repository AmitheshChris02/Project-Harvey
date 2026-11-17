import {QueryClient,QueryClientProvider} from "@tanstack/react-query";
import {AuthProvider} from "./providers";
import {Overlays} from "../components/ui/Overlays";
import {AppRoutes} from "./router";
import {isNotFound} from "../services/api-client";
import {ErrorBoundary} from "../components/ui/ErrorBoundary";
export const qc=new QueryClient({defaultOptions:{queries:{retry:(n,e)=>!isNotFound(e)&&n<1,staleTime:15000}}});
export default function App(){return <QueryClientProvider client={qc}><ErrorBoundary><AuthProvider><AppRoutes/><Overlays/></AuthProvider></ErrorBoundary></QueryClientProvider>}
