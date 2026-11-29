import { useQuery } from '@tanstack/react-query';
import { useParams } from 'react-router-dom';
import { Button, ErrorState, Skeleton } from '../../components/ui';
import { api } from '../../services/api-client';
import QuoteTimeline from './QuoteTimeline';
export default function OfferDetail() { const { id = '' } = useParams(); const data = useQuery({ queryKey: ['offer', id], queryFn: () => api.getOfferDetail(id) }); if (data.isLoading) return <Skeleton lines={4} />; if (data.isError || !data.data) return <ErrorState message="Offer was not found." onRetry={() => data.refetch()} />; const offer = data.data; return <div><QuoteTimeline offer={offer} /><div className="mt-4 flex gap-2"><Button onClick={async () => { await api.acceptDirectOffer(id, offer.rounds.at(-1)?.roundNumber ?? 1); data.refetch(); }}>Accept</Button><Button variant="danger" onClick={async () => { await api.rejectDirectOffer(id, offer.rounds.at(-1)?.roundNumber ?? 1, 'Declined'); data.refetch(); }}>Reject</Button></div></div>; }
