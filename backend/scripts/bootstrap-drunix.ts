import 'dotenv/config';
import prisma from '../src/config/prisma';
import { bondDefinition, bondDefinitionVersion } from '../src/config/rail';
import { closeGateway, getGatewayConnection } from '../src/integrations/drunix/gateway';
import { loadDemoSigner } from '../src/integrations/signing/demo-pem.adapter';
import { encodeGoBytes } from '../src/lib/canonical/go-json';
import { SigningKeySpec } from '../src/lib/canonical/specs';

const PARTICIPANTS: Array<{ id: string; fi?: boolean; keys: string[]; checkerRelay?: boolean }> = [
  { id: 'steelco', keys: ['steelco-signing'] },
  { id: 'bharat', keys: ['bharat-signing'] },
  { id: 'tata', keys: ['tata-signing'] },
  { id: 'chennai', keys: ['chennai-signing'] },
  { id: 'investor', keys: ['investor-signing'] },
  { id: 'investor2', keys: ['investor2-signing'] },
  { id: 'citi', fi: true, checkerRelay: true, keys: ['citi-custody', 'citi-valuation'] },
  { id: 'hdfc', fi: true, keys: ['hdfc-signing'] },
];

async function main() {
  const ledger = await getGatewayConnection();
  const channelId = ledger.channelId;
  try {
    const version = bondDefinitionVersion();
    console.log('Connected to Drunix channel:', channelId);

    const submitOk = async (
      contract: 'GovernanceContract' | 'IdentityContract',
      fn: string,
      args: unknown[],
      allowCodes: string[] = [],
    ) => {
      const outcome = await ledger.submit({
        identity: 'governance',
        contract,
        fn,
        args: args.map((a) => (typeof a === 'string' ? a : JSON.stringify(a))),
      });
      if (outcome.outcome === 'VALID') {
        console.log(`  ✓ ${contract}:${fn}`);
        return;
      }
      if (outcome.code && allowCodes.includes(outcome.code)) {
        console.log(`  • ${contract}:${fn} already applied (${outcome.code})`);
        return;
      }
      throw new Error(`${contract}:${fn} failed: ${JSON.stringify(outcome)}`);
    };

    const bond = bondDefinition(version, 'demo-issuer');
    if (process.argv.includes('--bond-definition-only')) {
      await submitOk('GovernanceContract', 'ActivateDefinition', [bond]);
      console.log('Activated bond definition version', version, 'on', channelId);
      return;
    }

    const callers = await ledger.callerIds();
    await submitOk('GovernanceContract', 'BootstrapGovernance', [], ['ERR_ALREADY_BOOTSTRAPPED']);

    for (const p of PARTICIPANTS) {
      await submitOk('GovernanceContract', 'UpsertParticipant', [{
        ...(p.fi ? { financialInstitution: true } : {}),
        ...(p.checkerRelay ? { additionalRelays: [callers.checker] } : {}),
        id: p.id,
        admitted: true,
        registrarIdentity: callers.relay,
      }]);
    }

    const enroll = async (
      keyId: string,
      ownerId: string,
      fn: string,
      contract: 'GovernanceContract' | 'IdentityContract',
      registry: 'SIGNERKEY' | 'ISSUERKEY' | 'PAYMENTKEY',
    ) => {
      const signer = await loadDemoSigner(keyId);
      const key = { id: keyId, ownerId, publicKeyBase64: signer.publicKeyBase64, revoked: false };
      const proof = contract === 'IdentityContract'
        ? signer.sign('harvey.enroll-signer.v1', encodeGoBytes(SigningKeySpec, key))
        : '';
      await submitOk(contract, fn, [{ key, proofOfPossession: proof }], ['ERR_KEY_EXISTS']);
      await prisma.signingIdentity.upsert({
        where: { channelId_registry_keyId: { channelId, registry, keyId } },
        create: { channelId, registry, keyId, ownerId, publicKeyBase64: signer.publicKeyBase64, status: 'ACTIVE' },
        update: { ownerId, publicKeyBase64: signer.publicKeyBase64, status: 'ACTIVE' },
      });
    };

    for (const p of PARTICIPANTS) {
      for (const keyId of p.keys) {
        await enroll(keyId, p.id, 'RegisterParticipantSigningKey', 'IdentityContract', 'SIGNERKEY');
      }
    }
    await enroll('demo-issuer', 'demo-verifier', 'RegisterIssuerKey', 'GovernanceContract', 'ISSUERKEY');
    await enroll('paysim-provider', 'paysim', 'RegisterPaymentAttestor', 'GovernanceContract', 'PAYMENTKEY');
    await enroll('citi-agent', 'citi', 'RegisterPaymentAttestor', 'GovernanceContract', 'PAYMENTKEY');

    await submitOk('GovernanceContract', 'ActivatePaymentProvider', ['paysim-provider']);
    await submitOk('GovernanceContract', 'ActivateDefinition', [{
      typeCode: 'INVOICE',
      version: 1,
      evidenceFormat: 'HARVEY_RAIL_STATEMENT_V1',
      claimNamespace: 'GST_IRN',
      issuerKeyId: 'demo-issuer',
      workflow: {
        requirePayerAcknowledgement: true,
        custodianOrgId: 'citi',
        custodianKeyId: 'citi-custody',
        valuationKeyId: 'citi-valuation',
        unitSupplyRule: 'AT_FIRST_OFFERING',
        minUnits: '1',
        maxUnits: '100000',
      },
    }], ['ERR_DEFINITION_VERSION']);
    await submitOk('GovernanceContract', 'ActivateDefinition', [bond], ['ERR_DEFINITION_VERSION']);

    console.log('Drunix governance, participants, keys, and definitions are fully provisioned.');
  } finally {
    await closeGateway();
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
