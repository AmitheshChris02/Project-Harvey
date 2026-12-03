// Bootstraps the emulator ledger and PostgreSQL for the post-valuation flows and drives jobs.
import bcrypt from 'bcryptjs';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import app from '../../app';
import { ROLE_PERMISSIONS } from '../../config/permissions';
import prisma from '../../config/prisma';
import { bondDefinition, bondDefinitionVersion, BOND_TYPE_CODE } from '../../config/rail';
import type { EmulatorLedgerAdapter } from '../../integrations/drunix/emulator.adapter';
import { getGatewayConnection } from '../../integrations/drunix/gateway';
import { getPaymentAdapter } from '../../integrations/payments/simulator.adapter';
import { loadDemoSigner } from '../../integrations/signing/demo-pem.adapter';
import { encodeGoBytes } from '../../lib/canonical/go-json';
import { EnvelopeSpec, RegistrationProofSpec, RegistrationStatementSpec, SigningKeySpec } from '../../lib/canonical/specs';
import { sha256Hex } from '../../lib/crypto/digest';
import { claimJob } from '../../repositories/outbox.repository';
import { servicingHandlers } from '../../services/servicing.service';
import { runSettlement, SETTLEMENT_JOB } from '../../services/settlement.service';
import type { AppRole } from '../../types';

export const CHANNEL = 'mychannel';
const PASSWORD = 'integration-password';
type Party = { id: string; org: string; role: AppRole; users: string[]; fi?: boolean; keys: string[]; balance?: bigint };
export const PARTIES: Party[] = [
  { id: 'steelco', org: 'SteelCo Pvt Ltd', role: 'ORIGINATOR', users: ['steelco'], keys: ['steelco-signing'] },
  { id: 'tata', org: 'Tata Motors', role: 'OBLIGOR', users: ['tata'], keys: ['tata-signing'], balance: 10n ** 12n },
  { id: 'citi', org: 'Citibank', role: 'CITI_OPERATIONS', users: ['citiops', 'citichecker'], keys: ['citi-custody', 'citi-valuation'] },
  { id: 'chennai', org: 'Chennai Municipal Corporation', role: 'MUNICIPAL_ISSUER', users: ['chennai'], keys: ['chennai-signing'], balance: 10n ** 12n },
  { id: 'hdfc', org: 'HDFC Bank', role: 'BANK_FINANCIER', users: ['hdfc'], fi: true, keys: ['hdfc-signing'], balance: 10n ** 12n },
  { id: 'axis', org: 'Axis Bank', role: 'BANK_FINANCIER', users: ['axis'], fi: true, keys: ['axis-signing'], balance: 10n ** 12n },
  { id: 'investor', org: 'Priya Capital', role: 'PUBLIC_INVESTOR', users: ['investor'], keys: ['investor-signing'], balance: 10n ** 12n },
];

export const ledger = async () => (await getGatewayConnection()) as EmulatorLedgerAdapter;

async function submit(identity: 'governance' | 'relay', contract: 'GovernanceContract' | 'IdentityContract' | 'AssetContract', fn: string, args: unknown[], transient?: Record<string, Buffer>) {
  const outcome = await (await ledger()).submit({ identity, contract, fn, args: args.map((a) => (typeof a === 'string' ? a : JSON.stringify(a))), transient });
  if (outcome.outcome !== 'VALID') throw new Error(`${fn} failed: ${JSON.stringify(outcome)}`);
  return outcome;
}

async function truncate() {
  const tables = await prisma.$queryRaw<Array<{ tablename: string }>>`
    SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'`;
  await prisma.$executeRawUnsafe(`TRUNCATE ${tables.map((t) => `"${t.tablename}"`).join(', ')} CASCADE`);
}

/** Fresh ledger and database with participants, keys, the invoice and coupon-bond definitions and users. */
export async function bootstrap() {
  await truncate();
  const l = await ledger();
  await l.reset();
  await l.setClock(null);
  const callers = await l.callerIds();
  await submit('governance', 'GovernanceContract', 'BootstrapGovernance', []);
  for (const p of PARTIES) {
    await submit('governance', 'GovernanceContract', 'UpsertParticipant', [{
      ...(p.fi ? { financialInstitution: true } : {}), ...(p.id === 'citi' ? { additionalRelays: [callers.checker] } : {}),
      id: p.id, admitted: true, registrarIdentity: callers.relay,
    }]);
  }
  const enroll = async (keyId: string, ownerId: string, fn: string, contract: 'GovernanceContract' | 'IdentityContract') => {
    const signer = await loadDemoSigner(keyId);
    const key = { id: keyId, ownerId, publicKeyBase64: signer.publicKeyBase64, revoked: false };
    const proof = contract === 'IdentityContract' ? signer.sign('harvey.enroll-signer.v1', encodeGoBytes(SigningKeySpec, key)) : '';
    await submit('governance', contract, fn, [{ key, proofOfPossession: proof }]);
  };
  for (const p of PARTIES) for (const keyId of p.keys) await enroll(keyId, p.id, 'RegisterParticipantSigningKey', 'IdentityContract');
  await enroll('demo-issuer', 'demo-verifier', 'RegisterIssuerKey', 'GovernanceContract');
  await enroll('paysim-provider', 'paysim', 'RegisterPaymentAttestor', 'GovernanceContract');
  await enroll('citi-agent', 'citi', 'RegisterPaymentAttestor', 'GovernanceContract');
  await submit('governance', 'GovernanceContract', 'ActivatePaymentProvider', ['paysim-provider']);
  await submit('governance', 'GovernanceContract', 'ActivateDefinition', [{
    typeCode: 'INVOICE', version: 1, evidenceFormat: 'HARVEY_RAIL_STATEMENT_V1', claimNamespace: 'GST_IRN', issuerKeyId: 'demo-issuer',
    workflow: { requirePayerAcknowledgement: true, custodianOrgId: 'citi', custodianKeyId: 'citi-custody', valuationKeyId: 'citi-valuation',
      unitSupplyRule: 'AT_FIRST_OFFERING', minUnits: '1', maxUnits: '100000' },
  }]);
  await submit('governance', 'GovernanceContract', 'ActivateDefinition', [bondDefinition(bondDefinitionVersion(), 'demo-issuer')]);

  const passwordHash = await bcrypt.hash(PASSWORD, 4);
  for (const p of PARTIES) {
    const organization = await prisma.organization.create({ data: { name: p.org, mspId: 'Org1MSP' } });
    const role = await prisma.role.upsert({ where: { name: p.role }, create: { name: p.role }, update: {} });
    for (const name of ROLE_PERMISSIONS[p.role]) {
      const permission = await prisma.permission.upsert({ where: { name }, create: { name }, update: {} });
      await prisma.rolePermission.upsert({ where: { roleId_permissionId: { roleId: role.id, permissionId: permission.id } },
        create: { roleId: role.id, permissionId: permission.id }, update: {} });
    }
    for (const user of p.users) {
      await prisma.user.create({ data: { email: `${user}@test.local`, name: user, passwordHash, organizationId: organization.id,
        roleAssignments: { create: { roleId: role.id } } } });
    }
    await prisma.ledgerParticipant.create({ data: { channelId: CHANNEL, participantId: p.id, organizationId: organization.id,
      registrarIdentity: callers.relay, admitted: true, financialInstitution: p.fi ?? false } });
    if (p.balance) {
      await prisma.simulatorAccount.create({ data: { id: `${p.id}:INR`, participantId: p.id, currency: 'INR', balanceMinor: p.balance } });
    }
  }
}

export async function login(user: string) {
  const response = await request(app).post('/api/auth/login').send({ email: `${user}@test.local`, password: PASSWORD });
  if (response.status !== 200) throw new Error(`login ${user}: ${response.status}`);
  const token = response.body.token as string;
  const userId = response.body.user.id as string;
  const auth = (r: request.Test) => r.set('Authorization', `Bearer ${token}`);
  return {
    userId,
    get: (url: string) => auth(request(app).get(url)),
    post: (url: string, body: object = {}) => auth(request(app).post(url)).send(body),
    patch: (url: string, body: object = {}) => auth(request(app).patch(url)).send(body),
    upload: (url: string, pdf: Buffer, fileName = 'document.pdf') =>
      auth(request(app).post(url)).attach('file', pdf, { filename: fileName, contentType: 'application/pdf' }),
  };
}
export type Session = Awaited<ReturnType<typeof login>>;

const utc = (d: Date) => d.toISOString().slice(0, 10);
export function addMonths(date: string, months: number) {
  const [y, m, d] = date.split('-').map(Number);
  return utc(new Date(Date.UTC(y, m - 1 + months, d)));
}
/** First of the current UTC month, so semiannual periods are calendar-regular and in the future. */
export const issueDate = () => `${utc(new Date()).slice(0, 7)}-01`;

/** Registers an asset directly on the ledger with originator and issuer signatures and mirrors it in PostgreSQL. */
export async function registerAsset(input: { typeCode: 'INVOICE' | typeof BOND_TYPE_CODE; originator: string; counterparty?: string;
  faceValueMinor: string; issueDate: string; maturityDate: string }) {
  const versionId = randomUUID();
  const assetId = `${input.typeCode === 'INVOICE' ? 'invoice' : 'bond'}-${versionId}`;
  const namespace = input.typeCode === 'INVOICE' ? 'GST_IRN' : 'SEBI_ISIN';
  const request = {
    operationId: `register-${versionId}`, assetId, assetTypeCode: input.typeCode, definitionVersion: input.typeCode === BOND_TYPE_CODE ? bondDefinitionVersion() : 1, submissionVersionId: versionId,
    originatorOrgId: input.originator, counterpartyOrgId: input.counterparty ?? '', claimFingerprint: sha256Hex(`claim:${versionId}`),
    documentHash: sha256Hex(`doc:${versionId}`), attributesHash: sha256Hex(`attr:${versionId}`), faceValueMinor: input.faceValueMinor,
    currency: 'INR', issueDate: input.issueDate, maturityDate: input.maturityDate,
    sourceEvidence: { issuerId: 'demo-verifier', keyId: 'demo-issuer', format: 'HARVEY_RAIL_STATEMENT_V1', hash: '' },
  };
  const verifiedReference = `REF-${versionId}`;
  const statement = encodeGoBytes(RegistrationStatementSpec, { channelId: CHANNEL, request, claimNamespace: namespace, verifiedReference, fixedUnits: '', issueUnitPriceMinor: '' });
  const originatorKey = `${input.originator}-signing`;
  const issuer = await loadDemoSigner('demo-issuer');
  const envelope = encodeGoBytes(EnvelopeSpec, { payloadBase64: statement.toString('base64'), signatureBase64: issuer.sign('harvey.rail-statement.v1', statement) });
  const proof = encodeGoBytes(RegistrationProofSpec, {
    supplierApproval: { keyId: originatorKey, signatureBase64: (await loadDemoSigner(originatorKey)).sign('harvey.rail-originator.v1', statement) },
    signedSubmissionBase64: statement.toString('base64'), issuerSignedEvidenceBase64: envelope.toString('base64'),
  });
  const signedRequest = { ...request, sourceEvidence: { ...request.sourceEvidence, hash: sha256Hex(envelope) } };
  const outcome = await submit('relay', 'AssetContract', 'RegisterAsset', [signedRequest], { registrationProof: proof });
  const result = JSON.parse(outcome.payload.toString('utf8'));
  await prisma.asset.create({ data: {
    assetId, assetTypeCode: input.typeCode, ledgerChannel: CHANNEL, definitionVersion: request.definitionVersion, originatorParticipantId: input.originator,
    counterpartyParticipantId: input.counterparty ?? null, claimNamespace: namespace, verifiedReference, documentHash: request.documentHash,
    attributesHash: request.attributesHash, faceValueMinor: BigInt(input.faceValueMinor), currency: 'INR',
    issueDate: new Date(input.issueDate), maturityDate: new Date(input.maturityDate), ledgerState: result.state,
    ledgerVersion: result.ledgerVersion, ledgerTxId: outcome.txId, registeredAt: new Date(),
  } });
  return assetId;
}

export const version = async (assetId: string) => (await prisma.asset.findUniqueOrThrow({ where: { assetId } })).ledgerVersion;

/** Citi verifies and values an asset (bonds with couponTerms). */
export async function citiValues(citi: Session, assetId: string, valuation: Record<string, unknown>) {
  const verified = await citi.post(`/api/assets/custodian/${assetId}/verification`, {
    expectedLedgerVersion: await version(assetId),
    answers: { invoiceDetailsMatch: true, payerAcknowledgementConfirmed: true, eligibleForCustody: true },
  });
  if (verified.status !== 200) throw new Error(`verification ${verified.status} ${JSON.stringify(verified.body)}`);
  const valued = await citi.post(`/api/assets/custodian/${assetId}/valuation`, { expectedLedgerVersion: await version(assetId), ...valuation });
  if (valued.status !== 200) throw new Error(`valuation ${valued.status} ${JSON.stringify(valued.body)}`);
  return valued.body.operationId as string;
}

import { runExtraction } from '../../workers/extract';
import { registerInvoice, verifyBond, verifyInvoice } from '../../workers/register-invoice';
const handlers: Record<string, (job: any) => Promise<void>> = {
  ...servicingHandlers,
  [SETTLEMENT_JOB]: runSettlement,
  EXTRACT_INVOICE: runExtraction,
  EXTRACT_BOND: runExtraction,
  VERIFY_INVOICE: verifyInvoice,
  VERIFY_BOND: verifyBond,
  REGISTER_INVOICE: registerInvoice,
  REGISTER_BOND: registerInvoice,
};

/** Makes matching pending jobs due now and runs every due job of the selected types. */
export async function runJobs(filter: { prefix?: string; jobTypes?: string[] } = {}, max = 60) {
  const jobTypes = filter.jobTypes ?? Object.keys(handlers);
  await prisma.outboxMessage.updateMany({
    where: { status: 'PENDING', jobType: { in: jobTypes }, ...(filter.prefix ? { dedupeKey: { startsWith: filter.prefix } } : {}) },
    data: { nextAttemptAt: new Date(0) },
  });
  for (let i = 0; i < max; i += 1) {
    const job = await claimJob(jobTypes);
    if (!job) return;
    await handlers[job.jobType](job);
  }
}

/** Moves the ledger clock and the simulated bank clock together. */
export async function setClock(at: Date | null) {
  await (await ledger()).setClock(at);
  getPaymentAdapter().now = at ? () => at : () => new Date();
}

export const inDays = (days: number) => new Date(Math.floor((Date.now() + days * 86_400_000) / 1000) * 1000).toISOString().replace(/\.\d{3}Z$/, 'Z');
