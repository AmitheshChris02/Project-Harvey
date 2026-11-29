// Golden values below were produced by encoding/json and engine.CouponSchedule in
// chaincode/trusted-asset; the TypeScript encoders and the schedule mirror must match them exactly.
import { encodeGo } from '../../lib/canonical/go-json';
import { actionPayloadSpec, AnchorValuationSpec, WorkflowSpec } from '../../lib/canonical/specs';
import { assertBeforeFirstRecordDate, couponSchedule, invoiceSchedule } from '../../lib/servicing/schedule';

const request = {
  operationId: 'op', assetId: 'a', expectedLedgerVersion: '4', valuationId: 'v', custodianAttestationId: 'c',
  amountMinor: '900', currency: 'INR', minUnits: '1', maxUnits: '9', unitPriceMinor: '100',
};
const payload = (r: object) => encodeGo(actionPayloadSpec(AnchorValuationSpec), {
  channelId: 'mychannel', action: 'AnchorValuation', keyId: 'citi-valuation', request: r,
});

describe('AnchorValuation encoder', () => {
  it('places couponTerms after calculationHash with integer JSON types', () => {
    const coupon = { projectValueMinor: '50000000', annualCouponBps: 800, paymentsPerYear: 2, collectionAccount: 'citi-collections' };
    expect(payload({ ...request, couponTerms: coupon })).toBe(
      '{"channelId":"mychannel","action":"AnchorValuation","keyId":"citi-valuation","request":{"operationId":"op","assetId":"a",' +
      '"expectedLedgerVersion":"4","valuationId":"v","custodianAttestationId":"c","amountMinor":"900","currency":"INR","minUnits":"1",' +
      '"maxUnits":"9","unitPriceMinor":"100","couponTerms":{"projectValueMinor":"50000000","annualCouponBps":800,"paymentsPerYear":2,' +
      '"collectionAccount":"citi-collections"}}}');
  });

  it('omits couponTerms entirely for invoices', () => {
    expect(payload({ ...request, calculationHash: 'ab' })).toBe(
      '{"channelId":"mychannel","action":"AnchorValuation","keyId":"citi-valuation","request":{"operationId":"op","assetId":"a",' +
      '"expectedLedgerVersion":"4","valuationId":"v","custodianAttestationId":"c","amountMinor":"900","currency":"INR","minUnits":"1",' +
      '"maxUnits":"9","unitPriceMinor":"100","calculationHash":"ab"}}');
  });
});

describe('Workflow encoder', () => {
  it('writes optional requireCouponTerms first', () => {
    expect(encodeGo(WorkflowSpec, { requireCouponTerms: true, requirePayerAcknowledgement: false, custodianOrgId: 'citi',
      custodianKeyId: 'k', valuationKeyId: 'v', unitSupplyRule: 'AT_FIRST_OFFERING', minUnits: '1', maxUnits: '9' })).toBe(
      '{"requireCouponTerms":true,"requirePayerAcknowledgement":false,"custodianOrgId":"citi","custodianKeyId":"k",' +
      '"valuationKeyId":"v","unitSupplyRule":"AT_FIRST_OFFERING","minUnits":"1","maxUnits":"9"}');
  });

  it('omits requireCouponTerms for invoice definitions', () => {
    expect(encodeGo(WorkflowSpec, { requirePayerAcknowledgement: true, custodianOrgId: 'citi', custodianKeyId: 'k',
      unitSupplyRule: 'AT_REGISTRATION', minUnits: '1', maxUnits: '9' })).toBe(
      '{"requirePayerAcknowledgement":true,"custodianOrgId":"citi","custodianKeyId":"k","unitSupplyRule":"AT_REGISTRATION",' +
      '"minUnits":"1","maxUnits":"9"}');
  });
});

describe('coupon schedule mirror', () => {
  const terms = (annualCouponBps: number, paymentsPerYear: number) =>
    ({ projectValueMinor: '1', annualCouponBps, paymentsPerYear, collectionAccount: 'acct' });
  const asset = (issueDate: string, maturityDate: string, faceValueMinor: string) => ({ issueDate, maturityDate, faceValueMinor, payerId: 'city' });

  it('builds equal semiannual periods with T-1 record dates', () => {
    expect(JSON.stringify(couponSchedule(asset('2026-01-31', '2027-01-31', '10000000'), 'citi', terms(800, 2)))).toBe(
      '{"payerId":"city","agentId":"citi","collectionAccount":"acct","payments":[' +
      '{"id":"coupon-1","kind":"INTEREST","recordDate":"2026-07-30","dueDate":"2026-07-31","amountMinor":"400000"},' +
      '{"id":"coupon-2","kind":"INTEREST","recordDate":"2027-01-30","dueDate":"2027-01-31","amountMinor":"400000"},' +
      '{"id":"principal","kind":"PRINCIPAL","recordDate":"2027-01-30","dueDate":"2027-01-31","amountMinor":"10000000"}]}');
  });

  it('clips to the month end and rounds half up', () => {
    const s = couponSchedule(asset('2026-08-31', '2028-02-29', '1000003'), 'citi', terms(755, 2));
    expect(s.payments.map((p) => [p.dueDate, p.amountMinor])).toEqual([
      ['2027-02-28', '37750'], ['2027-08-31', '37750'], ['2028-02-29', '37750'], ['2028-02-29', '1000003']]);
  });

  it('pays principal only at a zero rate', () => {
    expect(couponSchedule(asset('2026-03-15', '2027-03-15', '500000'), 'citi', terms(0, 12)).payments).toEqual([
      { id: 'principal', kind: 'PRINCIPAL', recordDate: '2027-03-14', dueDate: '2027-03-15', amountMinor: '500000' }]);
  });

  it.each([
    ['maturity off a period boundary', asset('2026-01-31', '2027-02-01', '10000000'), terms(800, 2)],
    ['coupon below one minor unit', asset('2026-03-15', '2027-03-15', '999'), terms(1, 4)],
    ['frequency not dividing 12', asset('2026-01-01', '2026-12-01', '1000'), terms(100, 5)],
  ])('rejects %s', (_name, a, t) => {
    expect(() => couponSchedule(a, 'citi', t)).toThrow(expect.objectContaining({ code: 'ERR_COUPON_TERMS' }));
  });

  it('requires acceptance before the first record date', () => {
    const s = couponSchedule(asset('2026-01-31', '2027-01-31', '10000000'), 'citi', terms(800, 2));
    expect(() => assertBeforeFirstRecordDate(s, new Date('2026-07-30T00:00:00Z'))).toThrow(expect.objectContaining({ code: 'ERR_HISTORICAL_SCHEDULE' }));
    expect(() => assertBeforeFirstRecordDate(s, new Date('2026-07-29T23:59:59Z'))).not.toThrow();
  });

  it('builds one invoice principal payment with the preceding-day record date', () => {
    expect(invoiceSchedule(asset('2026-11-01', '2027-01-30', '725000000'), 'citi', 'citi-collections').payments).toEqual([
      { id: 'principal', kind: 'PRINCIPAL', recordDate: '2027-01-29', dueDate: '2027-01-30', amountMinor: '725000000' }]);
  });
});
