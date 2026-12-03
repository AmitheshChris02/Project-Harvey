import { Badge, Card } from '../../../components/ui';
import type { ValidationStage } from '../../../types/invoice';
export default function StageCard({ stage }: { stage: ValidationStage }) { const tone = stage.status === 'COMPLETE' ? 'green' : stage.status === 'FAILED' ? 'red' : stage.status === 'WAITING' ? 'amber' : 'blue'; return <Card className="p-4"><div className="flex justify-between"><strong>{stage.name}</strong><Badge tone={tone}>{stage.status.replace('_', ' ')}</Badge></div>{stage.remarks && <p className="mt-2 text-sm text-slate-500">{stage.remarks}</p>}</Card>; }
