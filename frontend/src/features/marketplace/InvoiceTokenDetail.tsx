import { useQuery } from '@tanstack/react-query';
import { useParams } from 'react-router-dom';
import { ErrorState, Skeleton } from '../../components/ui';
import { api } from '../../services/api-client';
import { inr } from '../../utils/format';
import PurchaseWizard from '../purchase/PurchaseWizard';
export default function InvoiceTokenDetail() { const { id = '' } = useParams(); const data = useQuery({ queryKey: ['asset', id], queryFn: () => api.asset(id) }); if (data.isLoading) return <Skeleton lines={5} />; if (data.isError || !data.data) return <ErrorState message="Asset could not be loaded." onRetry={() => data.refetch()} />; const a = data.data; const units = a.bond?.unitsAvailable ?? 1; const price = a.bond?.unitValue ?? a.faceValue; return <div><h2 className="text-xl font-bold">{a.title}</h2><p className="mt-2 text-sm text-slate-500">{a.assetId} · {a.obligor.name}</p><p className="mt-4 text-lg font-semibold">{inr(a.faceValue)}</p><PurchaseWizard assetId={a.assetId} availableUnits={units} unitPrice={price} /></div>; }
