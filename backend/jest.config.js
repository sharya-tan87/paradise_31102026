/** @type {import('jest').Config} */
module.exports = {
    testEnvironment: 'node',
    roots: ['<rootDir>/tests'],
    testMatch: ['**/*.test.js'],
    clearMocks: true,
    // Several smoke tests hash passwords with the production bcrypt cost (10) more than once per
    // test; on a busy machine the 5 s default timed them out even though they pass.
    testTimeout: 30000,
    restoreMocks: true,
    collectCoverageFrom: [
        'app.js',
        'config/**/*.js',
        'controllers/**/*.js',
        'middleware/**/*.js',
        'models/**/*.js',
        'routes/**/*.js',
        'services/**/*.js',
        'utils/**/*.js'
    ],
    coverageDirectory: 'coverage',
    coverageReporters: ['text-summary', 'lcov']
};
