// Raw Drunix ledger inspection — a plain page for direct inspection (open the URL in any
// browser, curl it, or hit it from Swagger "Try it out"), deliberately NOT surfaced anywhere
// in the frontend app. The chaincode has no "list everything" query (per the Drunix build
// notes: no GetQueryResult/GetHistoryForKey), so this cross-checks every asset/holding/offering
// our own database already knows about against a live on-chain read, plus a raw dump of every
// ledger transaction attempt this backend has ever submitted.
import { Router } from 'express';
import prisma from '../config/prisma';
import { getGatewayConnection } from '../integrations/drunix/gateway';
import { evaluate } from '../services/ledger-call.service';

const router = Router();

async function buildDump() {
  const ledger = await getGatewayConnection();
  // The chaincode has no generic governance-state query, only write actions — so the closest
  // thing to a governance view here is the three relay/governance/checker caller identities.
  const callerIds = await ledger.callerIds().catch((e) => ({ error: e instanceof Error ? e.message : String(e) }));

  const [assets, holdingsDb, listings, participants] = await Promise.all([
    prisma.asset.findMany({ where: { ledgerChannel: ledger.channelId } }),
    prisma.holding.findMany(),
    prisma.marketplaceListing.findMany(),
    prisma.ledgerParticipant.findMany({ where: { channelId: ledger.channelId } }),
  ]);

  // Live on-chain reads for everything our database points at — this is what actually
  // differs from (or confirms) our own projections.
  const onChainAssets = await Promise.all(assets.map(async (a) => ({
    assetId: a.assetId, dbState: a.ledgerState, dbVersion: a.ledgerVersion,
    onChain: await evaluate('QueryContract', 'ReadAsset', a.assetId),
  })));

  const holderIdsByAsset = new Map<string, Set<string>>();
  for (const a of assets) {
    const set = holderIdsByAsset.get(a.assetId) ?? new Set<string>();
    set.add(a.originatorParticipantId);
    if (a.counterpartyParticipantId) set.add(a.counterpartyParticipantId);
    holderIdsByAsset.set(a.assetId, set);
  }
  for (const h of holdingsDb) holderIdsByAsset.get(h.assetId)?.add(h.holderParticipantId) ?? holderIdsByAsset.set(h.assetId, new Set([h.holderParticipantId]));

  const onChainHoldings = await Promise.all(
    [...holderIdsByAsset.entries()].flatMap(([assetId, holders]) => [...holders].map(async (holderId) => ({
      assetId, holderId, onChain: await evaluate('QueryContract', 'ReadHolding', assetId, holderId),
    }))),
  );

  const onChainOfferings = await Promise.all(listings.map(async (l) => ({
    assetId: l.assetId, offeringId: l.ledgerOfferingId, dbStatus: l.status,
    onChain: await evaluate('QueryContract', 'ReadOffering', l.assetId, l.ledgerOfferingId),
  })));

  const ledgerTransactions = await prisma.ledgerTransaction.findMany({ orderBy: { submittedAt: 'desc' }, take: 500 });

  return {
    channelId: ledger.channelId,
    callerIds,
    participants: participants.map((p) => ({ participantId: p.participantId, financialInstitution: p.financialInstitution, admitted: p.admitted })),
    assets: onChainAssets,
    holdings: onChainHoldings,
    offerings: onChainOfferings,
    ledgerTransactions: ledgerTransactions.map((t) => ({
      businessTransactionId: t.businessTransactionId, assetId: t.assetId, function: t.transactionFunction,
      attempt: t.attempt, submissionStatus: t.submissionStatus, commitStatus: t.commitStatus, validationCode: t.validationCode,
      ledgerTransactionId: t.ledgerTransactionId, submittedAt: t.submittedAt, committedAt: t.committedAt, errorMessage: t.errorMessage,
    })),
  };
}

// ── HTML rendering (plain template strings, no framework — this is a backend debug page,
// not part of the React app) ────────────────────────────────────────────────────────────────

const esc = (v: unknown): string => {
  if (v === null || v === undefined) return '<span class="muted">—</span>';
  const s = typeof v === 'string' ? v : typeof v === 'object' ? JSON.stringify(v) : String(v);
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
};

const statusClass = (v: unknown): string => {
  const s = String(v ?? '').toUpperCase();
  if (['VALID', 'COMPLETED', 'CLOSED', 'OK', 'TRUE', 'ADMITTED'].some((t) => s === t || s.includes(t))) return 'ok';
  if (['FAILED', 'REJECTED', 'ERROR', 'INVALID'].some((t) => s.includes(t))) return 'bad';
  if (s) return 'warn';
  return '';
};

/** A table whose rows are plain objects — columns are the union of every row's keys. */
function table(title: string, rows: Array<Record<string, unknown>>): string {
  if (!rows.length) return `<section><h2>${esc(title)}</h2><p class="muted">Nothing here.</p></section>`;
  const columns = [...new Set(rows.flatMap((r) => Object.keys(r)))];
  return `
    <section>
      <h2>${esc(title)} <span class="count">${rows.length}</span></h2>
      <div class="table-wrap">
        <table>
          <thead><tr>${columns.map((c) => `<th>${esc(c)}</th>`).join('')}</tr></thead>
          <tbody>
            ${rows.map((r) => `<tr>${columns.map((c) => {
              const v = r[c];
              const cls = /status|state|ok|admitted|institution/i.test(c) ? statusClass(v) : '';
              const display = v && typeof v === 'object' ? `<pre>${esc(JSON.stringify(v, null, 2))}</pre>` : esc(v);
              return `<td class="${cls}">${display}</td>`;
            }).join('')}</tr>`).join('')}
          </tbody>
        </table>
      </div>
    </section>`;
}

function renderHtml(dump: Awaited<ReturnType<typeof buildDump>>): string {
  // Flatten the on-chain evaluate() result into the row so it reads as normal columns
  // instead of one big nested JSON blob per row.
  const flattenOnChain = (rows: Array<Record<string, unknown>>) => rows.map(({ onChain, ...rest }: any) => ({
    ...rest,
    onChainOk: onChain?.ok ?? false,
    ...(onChain?.ok ? onChain.value : { onChainError: `${onChain?.code ?? ''} ${onChain?.message ?? ''}`.trim() }),
  }));

  return `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<title>Drunix ledger dump</title>
<meta name="viewport" content="width=device-width, initial-scale=1" />
<style>
  :root { color-scheme: light dark; }
  body { font-family: ui-monospace, "SF Mono", Consolas, monospace; margin: 0; padding: 24px 32px 64px; background: #f6f7f4; color: #1a2330; }
  h1 { font-size: 18px; margin: 0 0 4px; }
  .subtitle { color: #667; font-size: 12px; margin-bottom: 24px; }
  h2 { font-size: 13px; text-transform: uppercase; letter-spacing: .06em; color: #334; margin: 28px 0 8px; display: flex; align-items: center; gap: 8px; }
  .count { background: #e2e6df; color: #44503f; border-radius: 999px; padding: 1px 8px; font-size: 11px; font-weight: 600; }
  .table-wrap { overflow-x: auto; border: 1px solid #dadfd4; border-radius: 6px; background: #fff; }
  table { border-collapse: collapse; width: 100%; font-size: 12px; }
  th, td { text-align: left; padding: 6px 10px; border-bottom: 1px solid #edf0ea; white-space: nowrap; vertical-align: top; }
  th { background: #eef1ea; position: sticky; top: 0; font-weight: 600; }
  tr:last-child td { border-bottom: none; }
  td pre { white-space: pre-wrap; margin: 0; max-width: 480px; }
  .muted { color: #99a; }
  td.ok { color: #1a7a3d; font-weight: 600; }
  td.bad { color: #b02a2a; font-weight: 600; }
  td.warn { color: #96661a; font-weight: 600; }
  .top { display: flex; justify-content: space-between; align-items: baseline; flex-wrap: wrap; gap: 8px; }
  .refresh { font-size: 11px; color: #567; text-decoration: none; border: 1px solid #c7cdbe; border-radius: 4px; padding: 3px 9px; }
  .refresh:hover { background: #e9ede3; }
  a.json-link { font-size: 11px; }
  @media (prefers-color-scheme: dark) {
    body { background: #14181c; color: #d9e0e6; }
    h2 { color: #aab6c0; }
    .count { background: #26302a; color: #a7b7a0; }
    .table-wrap { background: #1b2126; border-color: #2a333a; }
    th { background: #202a30; }
    th, td { border-bottom-color: #232c32; }
    .refresh { border-color: #3a4650; color: #9ab; }
    .refresh:hover { background: #222c33; }
  }
</style>
</head>
<body>
  <div class="top">
    <div>
      <h1>Drunix ledger dump — channel <strong>${esc(dump.channelId)}</strong></h1>
      <p class="subtitle">Generated ${esc(new Date().toISOString())} · every row cross-checked with a live chaincode read where one exists ·
        <a class="json-link" href="?format=json">view as raw JSON</a></p>
    </div>
    <a class="refresh" href="">⟳ refresh</a>
  </div>

  ${table('Caller identities', [dump.callerIds as any])}
  ${table('Admitted participants', dump.participants)}
  ${table('Assets (DB projection + on-chain)', flattenOnChain(dump.assets as any))}
  ${table('Holdings (on-chain)', flattenOnChain(dump.holdings as any))}
  ${table('Offerings (DB + on-chain)', flattenOnChain(dump.offerings as any))}
  ${table('Ledger transaction attempts', dump.ledgerTransactions as any)}
</body>
</html>`;
}

// No login required — paste http://localhost:3001/api/debug/drunix straight into a browser.
// This is local-only demo/dev data (not secrets), and requiring a bearer token defeats the
// point of a URL you can just open. Add ?format=json for the raw payload instead of the table view.
router.get('/drunix', async (req, res, next) => {
  try {
    const dump = await buildDump();
    const wantsJson = req.query.format === 'json' || req.accepts(['html', 'json']) === 'json';
    if (wantsJson) { res.json(dump); return; }
    res.set('Content-Type', 'text/html; charset=utf-8').send(renderHtml(dump));
  } catch (error) { next(error); }
});

export default router;
