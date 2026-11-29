// Integration tests: PostgreSQL (DATABASE_URL_TEST, a database whose name ends in _test) and the
// ledger emulator in tools/ledger-emulator, built and started by global setup when not running.
module.exports = {
  preset: 'ts-jest',
  testEnvironment: 'node',
  testMatch: ['**/__tests__/integration/**/*.int.test.ts'],
  globalSetup: '<rootDir>/src/__tests__/integration/global-setup.ts',
  globalTeardown: '<rootDir>/src/__tests__/integration/global-teardown.ts',
  testTimeout: 180000,
  maxWorkers: 1,
};
