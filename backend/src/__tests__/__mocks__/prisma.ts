// Prisma mock — every model method is a jest.fn(). Tests override with mockResolvedValue.

const makeModel = () => ({
  findUnique: jest.fn(),
  findFirst: jest.fn(),
  findMany: jest.fn(),
  create: jest.fn(),
  update: jest.fn(),
  upsert: jest.fn(),
  count: jest.fn(),
  delete: jest.fn(),
});

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const mockPrisma: Record<string, any> = {
  $transaction: jest.fn((arg: unknown) => {
    if (typeof arg === 'function') return (arg as (tx: unknown) => unknown)(mockPrisma);
    return Promise.resolve(arg);
  }),
  asset: makeModel(),
  invoiceDetail: makeModel(),
  bondDetail: makeModel(),
  bondHolding: makeModel(),
  assetDocument: makeModel(),
  businessTransaction: makeModel(),
  businessTransactionEvent: makeModel(),
  settlementWorkflow: makeModel(),
  auditEvent: makeModel(),
  marketplaceListing: makeModel(),
  marketplaceOrder: makeModel(),
};

export default mockPrisma;
