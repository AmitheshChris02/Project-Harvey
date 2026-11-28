// Refreshes Postgres projections from fresh ledger reads (plan section 9.3). Commit handlers record
// what the WriteResult proves; this job reconciles everything else (holdings, offering balances).
import type { Db, Tx } from '../lib/db';
import { query } from '../integrations/drunix/calls';
import type { LedgerAsset, LedgerHolding, LedgerOffering, LedgerSettlement, ScheduledPayment } from '../integrations/drunix/types';
import type { LedgerPort, LedgerCall } from '../ports/ledger.port';
import { enqueueJob } from '../repositories/outbox.repository';
import type { JobRegistry } from '../workers/runner';

export const PROJECTION_REFRESH = 'PROJECTION_REFRESH';

export type RefreshRequest = {
  assetId: string;
  offeringIds?: string[];
  participantIds?: string[];
  settlementId?: string;
  paymentIds?: string[];
};

export class ProjectionService {
  constructor(private readonly db: Db, private readonly ledger: LedgerPort, jobs: JobRegistry) {
    jobs.register(PROJECTION_REFRESH, async (job) => {
      await this.refresh(job.payload as RefreshRequest);
      return { done: true };
    });
  }

  /** Queues a refresh inside the caller's transaction (deduped per request content). */
  async queue(tx: Tx, request: RefreshRequest, reason: string): Promise<void> {
    await enqueueJob(tx, {
      jobType: PROJECTION_REFRESH,
      subjectId: request.assetId,
      dedupeKey: `refresh:${reason}`,
      payload: request,
    });
  }

  async read<T>(call: Omit<LedgerCall, 'identity'>): Promise<T | null> {
    const result = await this.ledger.evaluate({ identity: 'relay', ...call });
    if (!result.ok) return null;
    return JSON.parse(result.payload.toString('utf8')) as T;
  }

  readAsset(assetId: string) {
    return this.read<LedgerAsset>(query.readAsset(assetId));
  }

  async refresh(request: RefreshRequest): Promise<void> {
    const asset = await this.readAsset(request.assetId);
    if (asset) {
      await this.db.asset.updateMany({
        where: { assetId: asset.assetId },
        data: {
          chainState: asset.state,
          ledgerVersion: BigInt(asset.ledgerVersion),
          totalUnits: asset.totalUnits ? BigInt(asset.totalUnits) : null,
          activeOfferingId: asset.activeOfferingId || null,
          currentValuationId: asset.valuationId || null,
          custodianAttestationId: asset.custodianAttestationId || null,
          lifecycleStatus: asset.state === 'REDEEMED' ? 'REDEEMED' : undefined,
        },
      });
    }
    for (const offeringId of request.offeringIds ?? []) {
      const offering = await this.read<LedgerOffering>(query.readOffering(request.assetId, offeringId));
      if (!offering) continue;
      await this.db.offering.updateMany({
        where: { id: offeringId },
        data: {
          status: offering.status,
          availableUnits: BigInt(offering.availableUnits),
          reservedUnits: BigInt(offering.reservedUnits),
          totalUnits: BigInt(offering.totalUnits),
        },
      });
    }
    for (const participantId of request.participantIds ?? []) {
      const holding = await this.read<LedgerHolding>(query.readHolding(request.assetId, participantId));
      if (!holding) continue;
      await this.db.holding.upsert({
        where: { assetId_participantId: { assetId: request.assetId, participantId } },
        update: { ownedUnits: BigInt(holding.ownedUnits), lockedUnits: BigInt(holding.lockedUnits), refreshedAt: new Date() },
        create: { assetId: request.assetId, participantId, ownedUnits: BigInt(holding.ownedUnits), lockedUnits: BigInt(holding.lockedUnits) },
      });
    }
    if (request.settlementId) {
      const settlement = await this.read<LedgerSettlement>(query.readSettlement(request.settlementId));
      if (settlement) {
        await this.db.settlementCase.updateMany({
          where: { settlementId: request.settlementId },
          data: { ledgerState: settlement.state, transferTxId: settlement.transferTxId || undefined, holdRef: settlement.holdRef || undefined },
        });
      }
    }
    for (const paymentId of request.paymentIds ?? []) {
      const payment = await this.read<ScheduledPayment>(query.readScheduledPayment({ assetId: request.assetId, paymentId }));
      if (!payment) continue;
      await this.db.scheduledPaymentProjection.updateMany({
        where: { assetId: request.assetId, paymentId },
        data: {
          collectedMinor: BigInt(payment.collectedMinor),
          outstandingMinor: BigInt(payment.outstandingMinor),
          status: payment.status,
          due: payment.due,
          overdue: payment.overdue,
        },
      });
    }
  }
}
