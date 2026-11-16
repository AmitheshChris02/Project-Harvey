import prisma from '../config/prisma';
import * as bondRepository from '../repositories/bond.repository';
import { checkIdempotency } from '../utils/idempotency';
import { ConflictError } from '../utils/errors';
import type { CreateBondInput, BuyUnitsInput } from '../validators/bond.validator';
import type { AuthenticatedUser } from '../types';
import type { BondResponse, BondHoldingsResult } from '../repositories/bond.repository';

// ---------------------------------------------------------------------------
// createBond
// Requirements: 13.1–13.4
// ---------------------------------------------------------------------------
export async function createBond(
  input: CreateBondInput,
  user: AuthenticatedUser,
  idempotencyKey: string,
): Promise<BondResponse> {
  const cached = await checkIdempotency(idempotencyKey);
  if (cached !== null) return cached as unknown as BondResponse;

  return bondRepository.createBondWithTransaction({ input, user, idempotencyKey });
}

// ---------------------------------------------------------------------------
// issueBond
// Requirements: 14.1–14.3
// ---------------------------------------------------------------------------
export async function issueBond(
  assetId: string,
  user: AuthenticatedUser,
  idempotencyKey: string,
): Promise<BondResponse> {
  const cached = await checkIdempotency(idempotencyKey);
  if (cached !== null) return cached as unknown as BondResponse;

  const bond = await bondRepository.findBondById(assetId);

  if (bond.bondDetails?.distributionStatus === 'DISTRIBUTING' || bond.bondDetails?.distributionStatus === 'FULLY_SUBSCRIBED') {
    throw new ConflictError(`Bond is already issued: ${bond.bondDetails.distributionStatus}`);
  }

  return prisma.$transaction(async (tx) => {
    return bondRepository.issueBond(assetId, user, idempotencyKey, tx);
  });
}

// ---------------------------------------------------------------------------
// getBondUnits
// Requirements: 15.1–15.2
// ---------------------------------------------------------------------------
export async function getBondUnits(
  assetId: string,
  _user: AuthenticatedUser,
): Promise<BondHoldingsResult> {
  return bondRepository.findBondHoldings(assetId);
}

// ---------------------------------------------------------------------------
// buyUnits
// Requirements: 16.1–16.8
// ---------------------------------------------------------------------------
export async function buyUnits(
  assetId: string,
  input: BuyUnitsInput,
  user: AuthenticatedUser,
  idempotencyKey: string,
): Promise<BondHoldingsResult> {
  const cached = await checkIdempotency(idempotencyKey);
  if (cached !== null) return cached as unknown as BondHoldingsResult;

  const bond = await bondRepository.findBondById(assetId);

  if (bond.lifecycleStatus !== 'ACTIVE') {
    throw new ConflictError(`Bond is not active: ${bond.lifecycleStatus}`);
  }

  if (bond.bondDetails?.distributionStatus !== 'DISTRIBUTING') {
    throw new ConflictError(`Bond is not open for distribution: ${bond.bondDetails?.distributionStatus}`);
  }

  const available = (bond.bondDetails?.totalUnits ?? 0) - (bond.bondDetails?.unitsIssued ?? 0);
  if (input.units > available) {
    throw new ConflictError(`Requested units (${input.units}) exceed available supply (${available})`);
  }

  return prisma.$transaction(async (tx) => {
    return bondRepository.buyUnits({ assetId, units: input.units, buyer: user, idempotencyKey }, tx);
  });
}
