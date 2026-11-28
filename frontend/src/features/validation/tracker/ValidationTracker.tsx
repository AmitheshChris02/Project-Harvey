import StageCard from './StageCard';
import type { ValidationStage } from '../../../types/invoice';
const stages: ValidationStage[] = [{ name: 'PLATFORM', status: 'COMPLETE', completedAt: new Date().toISOString() }, { name: 'PAYER', status: 'WAITING', remarks: 'Awaiting payer acknowledgement' }, { name: 'CUSTODIAN', status: 'PENDING' }];
export default function ValidationTracker({ onComplete }: { onComplete: () => void }) { return <div className="space-y-3">{stages.map(s => <StageCard key={s.name} stage={s} />)}<button className="text-sm text-teal-700 font-semibold" onClick={onComplete}>Continue to distribution setup</button></div>; }
