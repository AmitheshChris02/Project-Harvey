// Rail identifiers shared by the post-valuation routes and workers.
export const INVOICE_TYPE_CODE = 'INVOICE';
export const BOND_TYPE_CODE = process.env.BOND_TYPE_CODE ?? 'MUNICIPAL_BOND';
export const CUSTODIAN_ID = 'citi';
export const PAYING_AGENT_ID = process.env.PAYING_AGENT_ID ?? CUSTODIAN_ID;
export const CITI_COLLECTION_ACCOUNT = process.env.CITI_COLLECTION_ACCOUNT ?? 'citi-collections';
export const channelId = () => process.env.DRUNIX_CHANNEL ?? 'harvey';

export function bondDefinitionVersion(): number {
  const raw = process.env.BOND_DEFINITION_VERSION ?? '1';
  const version = Number(raw);
  if (!/^[1-9][0-9]*$/.test(raw) || !Number.isSafeInteger(version)) {
    throw new Error('BOND_DEFINITION_VERSION must be a positive integer');
  }
  return version;
}

/** Maps the public `assetType` filter (INVOICE or BOND) to the ledger type code. */
export function assetTypeCode(filter: unknown): string | undefined {
  if (filter === 'INVOICE') return INVOICE_TYPE_CODE;
  if (filter === 'BOND') return BOND_TYPE_CODE;
  return undefined;
}
export const assetTypeLabel = (code: string) => (code === BOND_TYPE_CODE ? 'BOND' : code);

/**
 * The fixed-rate municipal bond definition (GovernanceContract:ActivateDefinition, encoded with
 * DefinitionSpec). New bond registrations use it and omit the schedule; acceptance of Citi's
 * coupon valuation creates the schedule. Existing assets keep their pinned definition version.
 */
export function bondDefinition(version: number, issuerKeyId: string, claimNamespace = 'SEBI_ISIN') {
  return {
    typeCode: BOND_TYPE_CODE, version, evidenceFormat: 'HARVEY_RAIL_STATEMENT_V1', claimNamespace, issuerKeyId,
    workflow: {
      requireCouponTerms: true, requirePayerAcknowledgement: false,
      custodianOrgId: CUSTODIAN_ID, custodianKeyId: 'citi-custody', valuationKeyId: 'citi-valuation',
      unitSupplyRule: 'AT_FIRST_OFFERING', minUnits: '1', maxUnits: '10000000',
    },
  };
}
