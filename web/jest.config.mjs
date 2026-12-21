import nextJest from 'next/jest.js';

const createJestConfig = nextJest({ dir: './' });

/**
 * Unit tests for the domain core and the mock API, and MongoDB repository tests
 * (those run only when MONGO_TEST_URI is set, see .env.example). Node environment, no DOM.
 */
const config = {
  testEnvironment: 'node',
  testMatch: ['<rootDir>/src/**/__tests__/**/*.test.ts'],
  moduleNameMapper: { '^@/(.*)$': '<rootDir>/src/$1' },
  collectCoverageFrom: ['src/core/**/*.ts', 'src/server/**/*.ts', '!src/**/__tests__/**'],
  // Enforced for the core only: src/server is fully covered only when MongoDB is available.
  coverageThreshold: { './src/core/': { branches: 70, functions: 70, lines: 70, statements: 70 } },
};

export default createJestConfig(config);
