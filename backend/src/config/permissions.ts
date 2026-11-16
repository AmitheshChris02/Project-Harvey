import type { AppRole } from '../types';

export const ROLE_PERMISSIONS: Record<AppRole, string[]> = {
  ORIGINATOR: [
    'overview', 'explore', 'originate-invoice', 'requests', 'portfolio', 'transactions', 'documents',
    'assets:read', 'assets:create', 'invoices:create', 'invoices:request-purchase',
  ],
  OBLIGOR: [
    'overview', 'explore', 'requests', 'transactions', 'documents',
    'assets:read', 'invoices:acknowledge', 'invoices:dispute',
  ],
  BANK_FINANCIER: [
    'overview', 'explore', 'requests', 'portfolio', 'transactions', 'documents',
    'assets:read', 'invoices:offer', 'marketplace:read', 'marketplace:order',
  ],
  CITI_BUYER: [
    'overview', 'explore', 'requests', 'portfolio', 'transactions', 'documents',
    'assets:read', 'invoices:offer', 'invoices:accept-offer', 'marketplace:read',
  ],
  MUNICIPAL_ISSUER: [
    'overview', 'explore', 'originate-bond', 'portfolio', 'transactions', 'documents',
    'assets:read', 'assets:create', 'bonds:create', 'bonds:issue', 'bonds:read',
  ],
  PUBLIC_INVESTOR: [
    'overview', 'explore', 'portfolio', 'transactions', 'documents',
    'assets:read', 'bonds:read', 'bonds:buy', 'marketplace:read', 'marketplace:order',
    'marketplace:list', 'marketplace:cancel',
  ],
  CITI_OPERATIONS: [
    'overview', 'explore', 'transactions', 'documents',
    'assets:read', 'operations:verification', 'operations:settlements',
    'operations:custody', 'operations:servicing', 'operations:reconciliation',
    'settlements:read', 'settlements:confirm', 'settlements:cancel',
  ],
  REGULATOR_OBSERVER: [
    'governance:network', 'governance:organizations', 'governance:transactions',
    'governance:audit', 'governance:compliance',
    'assets:read', 'transactions:read', 'settlements:read',
  ],
  NETWORK_ADMIN: [
    'governance:network', 'governance:organizations', 'governance:transactions',
    'governance:audit', 'governance:compliance',
    'assets:read', 'transactions:read', 'settlements:read',
  ],
  VERIFIER: [
    'overview', 'explore', 'transactions', 'documents',
    'assets:read', 'invoices:verify',
  ],
};

export const ROLE_DEFAULT_WORKSPACE: Record<AppRole, string> = {
  ORIGINATOR:         'marketplace',
  OBLIGOR:            'marketplace',
  BANK_FINANCIER:     'marketplace',
  CITI_BUYER:         'marketplace',
  MUNICIPAL_ISSUER:   'marketplace',
  PUBLIC_INVESTOR:    'marketplace',
  CITI_OPERATIONS:    'operations',
  REGULATOR_OBSERVER: 'governance',
  NETWORK_ADMIN:      'governance',
  VERIFIER:           'marketplace',
};

export const ROLE_ALLOWED_WORKSPACES: Record<AppRole, string[]> = {
  ORIGINATOR:         ['marketplace'],
  OBLIGOR:            ['marketplace'],
  BANK_FINANCIER:     ['marketplace'],
  CITI_BUYER:         ['marketplace'],
  MUNICIPAL_ISSUER:   ['marketplace'],
  PUBLIC_INVESTOR:    ['marketplace'],
  CITI_OPERATIONS:    ['marketplace', 'operations'],
  REGULATOR_OBSERVER: ['governance'],
  NETWORK_ADMIN:      ['governance'],
  VERIFIER:           ['marketplace'],
};
