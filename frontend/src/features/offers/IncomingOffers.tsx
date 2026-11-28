import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { EmptyState, ErrorState, Skeleton } from '../../components/ui';
import { api } from '../../services/api-client';
import { useAuth } from '../../contexts/AuthContext';
export default function IncomingOffers() { const { user } = useAuth(); const data = useQuery({ queryKey: ['offers', user?.organizationId], queryFn: () => api.getIncomingOffers(user?.organizationId ?? ''), enabled: !!user }); if (data.isLoading) return <Skeleton lines={4} />; if (data.isError) return <ErrorState message="Offers could not be loaded." onRetry={() => data.refetch()} />; if (!data.data?.length) return <EmptyState title="No direct offers" body="Incoming organization offers will appear here." />; return <div className="space-y-3">{data.data.map(o => <Link className="block rounded-lg border p-4 hover:bg-slate-50" to={`/offers/${o.offerId}`} key={o.offerId}><strong>{o.offerId}</strong><p className="text-sm text-slate-500">{o.status} · {o.rounds.length} rounds</p></Link>)}</div>; }
