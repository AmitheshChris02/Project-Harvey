export const swaggerSpec = {
  openapi: '3.0.3',
  info: {
    title: 'Trusted Asset & Settlement Rail — API',
    version: '1.0.0',
    description: 'REST API for the TASR platform. All protected routes require a Bearer JWT obtained from /api/auth/login or /api/auth/register.',
  },
  servers: [{ url: 'http://localhost:3001', description: 'Local dev' }],
  components: {
    securitySchemes: {
      bearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' },
    },
    schemas: {
      Error: {
        type: 'object',
        properties: { error: { type: 'string' } },
      },
      User: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          name: { type: 'string' },
          email: { type: 'string' },
          role: { type: 'string' },
          organization: { type: 'string' },
          organizationId: { type: 'string' },
          mspId: { type: 'string' },
          permissions: { type: 'array', items: { type: 'string' } },
          allowedWorkspaces: { type: 'array', items: { type: 'string' } },
          defaultWorkspace: { type: 'string' },
        },
      },
      AuthResponse: {
        type: 'object',
        properties: {
          token: { type: 'string' },
          user: { $ref: '#/components/schemas/User' },
        },
      },
      Asset: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          assetId: { type: 'string' },
          assetType: { type: 'string', enum: ['INVOICE', 'MUNICIPAL_BOND'] },
          faceValue: { type: 'number' },
          currency: { type: 'string' },
          verificationStatus: { type: 'string', enum: ['PENDING', 'VERIFIED', 'DISPUTED', 'REJECTED'] },
          pledgeStatus: { type: 'string', enum: ['FREE', 'PLEDGED'] },
          lifecycleStatus: { type: 'string', enum: ['DRAFT', 'ACTIVE', 'SETTLED', 'REDEEMED', 'CANCELLED'] },
          ledgerState: { type: 'string', enum: ['DRAFT', 'SUBMITTED', 'PENDING_COMMIT', 'COMMITTED', 'FAILED'] },
        },
      },
      Listing: {
        type: 'object',
        properties: {
          listingId: { type: 'string' },
          assetId: { type: 'string' },
          sellerId: { type: 'string' },
          units: { type: 'integer' },
          unitPrice: { type: 'number' },
          status: { type: 'string', enum: ['OPEN', 'RESERVED', 'SOLD', 'CANCELLED'] },
        },
      },
      Settlement: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          assetId: { type: 'string' },
          state: { type: 'string' },
          amount: { type: 'number' },
          expiresAt: { type: 'string', format: 'date-time' },
        },
      },
      Transaction: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          reference: { type: 'string' },
          type: { type: 'string' },
          assetId: { type: 'string' },
          amount: { type: 'number' },
          workflowState: { type: 'string' },
        },
      },
    },
  },
  security: [{ bearerAuth: [] }],
  tags: [
    { name: 'Auth', description: 'Registration, login and current user profile' },
    { name: 'Assets', description: 'Common asset registry — invoices and bonds' },
    { name: 'Invoices', description: 'Invoice lifecycle — acknowledge, dispute, verify, purchase' },
    { name: 'Bonds', description: 'Municipal bond issuance and unit management' },
    { name: 'Marketplace', description: 'Secondary market listings and orders' },
    { name: 'Transactions', description: 'Business transaction history and receipts' },
    { name: 'Settlements', description: 'DvP settlement workflow management' },
    { name: 'Citi Operations', description: 'Verification, custody, servicing and reconciliation — Citi ops only' },
    { name: 'Governance', description: 'Network oversight, audit and compliance — NPCI admin and regulator only' },
  ],
  paths: {
    // ── Auth ──────────────────────────────────────────────────────────────
    '/api/auth/register': {
      post: {
        tags: ['Auth'],
        summary: 'Register a new user',
        security: [],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['name', 'email', 'password', 'role', 'organizationName'],
                properties: {
                  name: { type: 'string', example: 'Arjun Sharma' },
                  email: { type: 'string', example: 'arjun@steelco.in' },
                  password: { type: 'string', minLength: 8, example: 'password123' },
                  role: { type: 'string', example: 'ORIGINATOR', enum: ['ORIGINATOR','OBLIGOR','BANK_FINANCIER','CITI_BUYER','MUNICIPAL_ISSUER','PUBLIC_INVESTOR','CITI_OPERATIONS','REGULATOR_OBSERVER','NETWORK_ADMIN'] },
                  organizationName: { type: 'string', example: 'SteelCo' },
                },
              },
            },
          },
        },
        responses: {
          201: { description: 'Registered and signed in', content: { 'application/json': { schema: { $ref: '#/components/schemas/AuthResponse' } } } },
          400: { description: 'Validation error', content: { 'application/json': { schema: { $ref: '#/components/schemas/Error' } } } },
          409: { description: 'Email already registered', content: { 'application/json': { schema: { $ref: '#/components/schemas/Error' } } } },
        },
      },
    },
    '/api/auth/login': {
      post: {
        tags: ['Auth'],
        summary: 'Sign in with email and password',
        security: [],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['email', 'password'],
                properties: {
                  email: { type: 'string', example: 'arjun@steelco.in' },
                  password: { type: 'string', example: 'password123' },
                },
              },
            },
          },
        },
        responses: {
          200: { description: 'Signed in', content: { 'application/json': { schema: { $ref: '#/components/schemas/AuthResponse' } } } },
          401: { description: 'Invalid credentials', content: { 'application/json': { schema: { $ref: '#/components/schemas/Error' } } } },
        },
      },
    },
    '/api/me': {
      get: {
        tags: ['Auth'],
        summary: 'Get current authenticated user',
        responses: {
          200: { description: 'Current user', content: { 'application/json': { schema: { $ref: '#/components/schemas/User' } } } },
          401: { description: 'Unauthorized' },
        },
      },
    },
    '/api/me/workspaces': {
      get: {
        tags: ['Auth'],
        summary: 'Get allowed workspaces for current user',
        responses: {
          200: { description: 'Workspaces', content: { 'application/json': { schema: { type: 'object', properties: { workspaces: { type: 'array', items: { type: 'string' } } } } } } },
          401: { description: 'Unauthorized' },
        },
      },
    },
    '/api/me/permissions': {
      get: {
        tags: ['Auth'],
        summary: 'Get permissions for current user',
        responses: {
          200: { description: 'Permissions', content: { 'application/json': { schema: { type: 'object', properties: { permissions: { type: 'array', items: { type: 'string' } } } } } } },
          401: { description: 'Unauthorized' },
        },
      },
    },

    // ── Assets ────────────────────────────────────────────────────────────
    '/api/assets': {
      get: {
        tags: ['Assets'],
        summary: 'List all assets (filtered by role scope)',
        parameters: [
          { name: 'type', in: 'query', schema: { type: 'string', enum: ['INVOICE', 'MUNICIPAL_BOND'] } },
          { name: 'verificationStatus', in: 'query', schema: { type: 'string' } },
          { name: 'pledgeStatus', in: 'query', schema: { type: 'string' } },
          { name: 'search', in: 'query', schema: { type: 'string' } },
        ],
        responses: {
          200: { description: 'Asset list', content: { 'application/json': { schema: { type: 'array', items: { $ref: '#/components/schemas/Asset' } } } } },
          401: { description: 'Unauthorized' },
          403: { description: 'Forbidden' },
        },
      },
      post: {
        tags: ['Assets'],
        summary: 'Create a new asset record',
        requestBody: { required: true, content: { 'application/json': { schema: { $ref: '#/components/schemas/Asset' } } } },
        responses: {
          201: { description: 'Asset created', content: { 'application/json': { schema: { $ref: '#/components/schemas/Asset' } } } },
          401: { description: 'Unauthorized' },
          403: { description: 'Forbidden' },
        },
      },
    },
    '/api/assets/{assetId}': {
      get: {
        tags: ['Assets'],
        summary: 'Get a single asset by ID',
        parameters: [{ name: 'assetId', in: 'path', required: true, schema: { type: 'string' } }],
        responses: {
          200: { description: 'Asset detail', content: { 'application/json': { schema: { $ref: '#/components/schemas/Asset' } } } },
          401: { description: 'Unauthorized' },
          404: { description: 'Not found' },
        },
      },
    },
    '/api/assets/{assetId}/history': {
      get: {
        tags: ['Assets'],
        summary: 'Get ownership and lifecycle history for an asset',
        parameters: [{ name: 'assetId', in: 'path', required: true, schema: { type: 'string' } }],
        responses: {
          200: { description: 'History events', content: { 'application/json': { schema: { type: 'array', items: { type: 'object' } } } } },
          401: { description: 'Unauthorized' },
        },
      },
    },
    '/api/assets/{assetId}/documents': {
      post: {
        tags: ['Assets'],
        summary: 'Upload a supporting document for an asset',
        parameters: [{ name: 'assetId', in: 'path', required: true, schema: { type: 'string' } }],
        requestBody: { required: true, content: { 'application/json': { schema: { type: 'object', properties: { name: { type: 'string' }, hash: { type: 'string' }, storageKey: { type: 'string' } } } } } },
        responses: {
          201: { description: 'Document uploaded' },
          401: { description: 'Unauthorized' },
          403: { description: 'Forbidden' },
        },
      },
    },

    // ── Invoices ──────────────────────────────────────────────────────────
    '/api/invoices': {
      post: {
        tags: ['Invoices'],
        summary: 'Create a new invoice asset',
        requestBody: { required: true, content: { 'application/json': { schema: { type: 'object', properties: { invoiceNumber: { type: 'string' }, buyerId: { type: 'string' }, faceValue: { type: 'number' }, paymentTerms: { type: 'integer' }, deliveryReference: { type: 'string' } } } } } },
        responses: {
          201: { description: 'Invoice created' },
          401: { description: 'Unauthorized' },
          403: { description: 'Forbidden — requires ORIGINATOR role' },
        },
      },
    },
    '/api/invoices/{id}/acknowledge': {
      post: {
        tags: ['Invoices'],
        summary: 'Obligor acknowledges invoice delivery',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        responses: {
          200: { description: 'Acknowledged' },
          403: { description: 'Forbidden — requires OBLIGOR role' },
        },
      },
    },
    '/api/invoices/{id}/dispute': {
      post: {
        tags: ['Invoices'],
        summary: 'Obligor disputes an invoice',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        requestBody: { required: true, content: { 'application/json': { schema: { type: 'object', required: ['reason'], properties: { reason: { type: 'string', minLength: 10 } } } } } },
        responses: {
          200: { description: 'Disputed' },
          403: { description: 'Forbidden — requires OBLIGOR role' },
        },
      },
    },
    '/api/invoices/{id}/verify': {
      post: {
        tags: ['Invoices'],
        summary: 'Record authorized verification result',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        requestBody: { required: true, content: { 'application/json': { schema: { type: 'object', properties: { verifierRef: { type: 'string' } } } } } },
        responses: {
          200: { description: 'Verified' },
          403: { description: 'Forbidden — requires VERIFIER role' },
        },
      },
    },
    '/api/invoices/{id}/request-purchase': {
      post: {
        tags: ['Invoices'],
        summary: 'MSME submits a direct purchase request to Citi',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        responses: {
          200: { description: 'Purchase request submitted' },
          403: { description: 'Forbidden — requires ORIGINATOR role' },
        },
      },
    },
    '/api/invoices/{id}/offer': {
      post: {
        tags: ['Invoices'],
        summary: 'Citi or bank makes a purchase/discount offer',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        requestBody: { required: true, content: { 'application/json': { schema: { type: 'object', required: ['amount'], properties: { amount: { type: 'number' } } } } } },
        responses: {
          200: { description: 'Offer created' },
          403: { description: 'Forbidden — requires CITI_BUYER or BANK_FINANCIER role' },
        },
      },
    },
    '/api/invoices/{id}/accept-offer': {
      post: {
        tags: ['Invoices'],
        summary: 'MSME accepts a purchase offer',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        responses: {
          200: { description: 'Offer accepted, settlement workflow initiated' },
          403: { description: 'Forbidden — requires ORIGINATOR role' },
        },
      },
    },

    // ── Bonds ─────────────────────────────────────────────────────────────
    '/api/bonds': {
      post: {
        tags: ['Bonds'],
        summary: 'Create a municipal bond',
        requestBody: { required: true, content: { 'application/json': { schema: { type: 'object', properties: { name: { type: 'string' }, projectReference: { type: 'string' }, totalUnits: { type: 'integer' }, unitValue: { type: 'number' }, couponRate: { type: 'number' }, couponFrequency: { type: 'string', enum: ['ANNUAL', 'SEMI_ANNUAL', 'QUARTERLY'] }, maturityDate: { type: 'string', format: 'date' } } } } } },
        responses: {
          201: { description: 'Bond created' },
          403: { description: 'Forbidden — requires MUNICIPAL_ISSUER role' },
        },
      },
    },
    '/api/bonds/{id}/issue': {
      post: {
        tags: ['Bonds'],
        summary: 'Issue a bond and record it on the ledger',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        responses: {
          200: { description: 'Bond issued' },
          403: { description: 'Forbidden — requires MUNICIPAL_ISSUER role' },
        },
      },
    },
    '/api/bonds/{id}/units': {
      get: {
        tags: ['Bonds'],
        summary: 'Get unit holdings for a bond',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        responses: {
          200: { description: 'Unit holdings', content: { 'application/json': { schema: { type: 'object', properties: { id: { type: 'string' }, units: { type: 'array', items: { type: 'object' } } } } } } },
          403: { description: 'Forbidden' },
        },
      },
    },
    '/api/bonds/{id}/buy': {
      post: {
        tags: ['Bonds'],
        summary: 'Investor purchases bond units',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        requestBody: { required: true, content: { 'application/json': { schema: { type: 'object', required: ['units'], properties: { units: { type: 'integer', minimum: 1 } } } } } },
        responses: {
          200: { description: 'Units purchased' },
          403: { description: 'Forbidden — requires PUBLIC_INVESTOR role' },
        },
      },
    },

    // ── Marketplace ───────────────────────────────────────────────────────
    '/api/marketplace/listings': {
      get: {
        tags: ['Marketplace'],
        summary: 'Get all active secondary market listings',
        responses: {
          200: { description: 'Listings', content: { 'application/json': { schema: { type: 'array', items: { $ref: '#/components/schemas/Listing' } } } } },
          401: { description: 'Unauthorized' },
        },
      },
    },
    '/api/marketplace/listings': {
      post: {
        tags: ['Marketplace'],
        summary: 'Create a secondary market listing',
        requestBody: { required: true, content: { 'application/json': { schema: { type: 'object', required: ['assetId', 'units', 'unitPrice'], properties: { assetId: { type: 'string' }, units: { type: 'integer' }, unitPrice: { type: 'number' } } } } } },
        responses: {
          201: { description: 'Listing created', content: { 'application/json': { schema: { $ref: '#/components/schemas/Listing' } } } },
          403: { description: 'Forbidden' },
        },
      },
    },
    '/api/marketplace/listings/{id}/orders': {
      post: {
        tags: ['Marketplace'],
        summary: 'Place an order on a listing',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        requestBody: { required: true, content: { 'application/json': { schema: { type: 'object', required: ['units'], properties: { units: { type: 'integer' } } } } } },
        responses: {
          201: { description: 'Order placed' },
          403: { description: 'Forbidden' },
        },
      },
    },
    '/api/marketplace/listings/{id}/cancel': {
      post: {
        tags: ['Marketplace'],
        summary: 'Cancel a listing',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        responses: {
          200: { description: 'Listing cancelled' },
          403: { description: 'Forbidden' },
        },
      },
    },

    // ── Transactions ──────────────────────────────────────────────────────
    '/api/transactions': {
      get: {
        tags: ['Transactions'],
        summary: 'List business transactions for the current user',
        responses: {
          200: { description: 'Transactions', content: { 'application/json': { schema: { type: 'array', items: { $ref: '#/components/schemas/Transaction' } } } } },
          401: { description: 'Unauthorized' },
        },
      },
    },
    '/api/transactions/{id}': {
      get: {
        tags: ['Transactions'],
        summary: 'Get a single transaction with full event timeline',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        responses: {
          200: { description: 'Transaction detail', content: { 'application/json': { schema: { $ref: '#/components/schemas/Transaction' } } } },
          404: { description: 'Not found' },
        },
      },
    },

    // ── Settlements ───────────────────────────────────────────────────────
    '/api/settlements': {
      get: {
        tags: ['Settlements'],
        summary: 'List settlement workflows',
        responses: {
          200: { description: 'Settlements', content: { 'application/json': { schema: { type: 'array', items: { $ref: '#/components/schemas/Settlement' } } } } },
          403: { description: 'Forbidden' },
        },
      },
    },
    '/api/settlements/{id}/confirm-funds': {
      post: {
        tags: ['Settlements'],
        summary: 'Confirm funds hold for a settlement (Citi ops)',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        responses: {
          200: { description: 'Funds confirmed' },
          403: { description: 'Forbidden — requires CITI_OPERATIONS role' },
        },
      },
    },
    '/api/settlements/{id}/cancel': {
      post: {
        tags: ['Settlements'],
        summary: 'Cancel a settlement workflow',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        responses: {
          200: { description: 'Settlement cancelled' },
          403: { description: 'Forbidden' },
        },
      },
    },

    // ── Citi Operations ───────────────────────────────────────────────────
    '/api/operations/verification': {
      get: {
        tags: ['Citi Operations'],
        summary: 'Get verification queue',
        responses: {
          200: { description: 'Verification items', content: { 'application/json': { schema: { type: 'array', items: { type: 'object' } } } } },
          403: { description: 'Forbidden — requires CITI_OPERATIONS role' },
        },
      },
    },
    '/api/operations/settlements': {
      get: {
        tags: ['Citi Operations'],
        summary: 'Get settlement queue for operations',
        responses: {
          200: { description: 'Settlement queue' },
          403: { description: 'Forbidden' },
        },
      },
    },
    '/api/operations/custody': {
      get: {
        tags: ['Citi Operations'],
        summary: 'Get custody holdings and positions',
        responses: {
          200: { description: 'Custody data' },
          403: { description: 'Forbidden' },
        },
      },
    },
    '/api/operations/servicing': {
      get: {
        tags: ['Citi Operations'],
        summary: 'Get asset servicing events (coupons, redemptions)',
        responses: {
          200: { description: 'Servicing events' },
          403: { description: 'Forbidden' },
        },
      },
    },
    '/api/operations/reconciliation': {
      get: {
        tags: ['Citi Operations'],
        summary: 'Get reconciliation report between ledger and payment records',
        responses: {
          200: { description: 'Reconciliation data' },
          403: { description: 'Forbidden' },
        },
      },
    },

    // ── Governance ────────────────────────────────────────────────────────
    '/api/governance/network': {
      get: {
        tags: ['Governance'],
        summary: 'Get Drunix network status and node health',
        responses: {
          200: { description: 'Network status' },
          403: { description: 'Forbidden — requires NETWORK_ADMIN or REGULATOR_OBSERVER role' },
        },
      },
    },
    '/api/governance/organizations': {
      get: {
        tags: ['Governance'],
        summary: 'Get enrolled organizations and membership',
        responses: {
          200: { description: 'Organizations list' },
          403: { description: 'Forbidden' },
        },
      },
    },
    '/api/governance/transactions': {
      get: {
        tags: ['Governance'],
        summary: 'Get ledger transaction explorer data',
        responses: {
          200: { description: 'Ledger transactions' },
          403: { description: 'Forbidden' },
        },
      },
    },
    '/api/governance/audit': {
      get: {
        tags: ['Governance'],
        summary: 'Get audit event log',
        responses: {
          200: { description: 'Audit events' },
          403: { description: 'Forbidden' },
        },
      },
    },
    '/api/governance/compliance': {
      get: {
        tags: ['Governance'],
        summary: 'Get compliance status and exception flags',
        responses: {
          200: { description: 'Compliance data' },
          403: { description: 'Forbidden' },
        },
      },
    },
  },
};
