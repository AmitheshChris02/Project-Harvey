import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AuthProvider } from '../contexts/AuthContext';
import AppRouter from './router';
import { ToastProvider } from '../components/ui';

const queryClient = new QueryClient({ defaultOptions: { queries: { retry: 1, staleTime: 15_000 } } });

/** Application composition root. Pages and routing intentionally live outside this file. */
export default function App() {
  return <QueryClientProvider client={queryClient}><ToastProvider><AuthProvider><AppRouter /></AuthProvider></ToastProvider></QueryClientProvider>;
}
