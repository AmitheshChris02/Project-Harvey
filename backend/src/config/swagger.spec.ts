import { invoicePaths } from './swagger.invoices';
import { postValuationPaths } from './swagger.post-valuation';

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
    { name: 'Invoices', description: 'PDF upload, draft review, verification, signing, and ledger registration' },
    { name: 'Assets', description: 'Track registered assets by asset ID' },
    { name: 'Transactions', description: 'Business transaction history and receipts' },
    { name: 'Citi Operations', description: 'Verification, custody, servicing and reconciliation — Citi ops only' },
    { name: 'Governance', description: 'Network oversight, audit and compliance — NPCI admin and regulator only' },
  ],
  paths: {
    ...invoicePaths,
    ...postValuationPaths,
    '/api/assets/{id}': {
      get: {
        tags: ['Assets'],
        summary: 'Read the latest confirmed asset state in Harvey',
        description: 'Requires assets:read. Use the registered asset ID from the submission or payer list.',
        parameters: [{
          name: 'id', in: 'path', required: true,
          schema: { type: 'string' }, example: 'invoice-28c0f42f-7f1f-4e3e-a0e5-e36e234fae40',
        }],
        responses: {
          200: { description: 'Registered asset details, including ledgerState, ledgerVersion and ledgerTxId' },
          401: { description: 'Bearer token missing or invalid' },
          403: { description: 'Caller lacks assets:read' },
          404: { description: 'Asset not found in the configured channel' },
        },
      },
    },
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

    // ── Invoices ──────────────────────────────────────────────────────────

    // ── Bonds ─────────────────────────────────────────────────────────────

    // ── Marketplace ───────────────────────────────────────────────────────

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
