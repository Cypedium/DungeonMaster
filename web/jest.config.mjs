import nextJest from 'next/jest.js';

const createJestConfig = nextJest({ dir: './' });

/** Unit tests for the pure domain core and the mock API. Node environment, no DOM. */
const config = {
  testEnvironment: 'node',
  testMatch: ['<rootDir>/src/**/__tests__/**/*.test.ts'],
  moduleNameMapper: { '^@/(.*)$': '<rootDir>/src/$1' },
  collectCoverageFrom: ['src/core/**/*.ts', '!src/core/**/__tests__/**'],
  coverageThreshold: { global: { branches: 70, functions: 70, lines: 70, statements: 70 } },
};

export default createJestConfig(config);
