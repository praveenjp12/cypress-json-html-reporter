/**
 * Cross-platform Cypress runner.
 * Runs `cypress run` and exits with 0 regardless of test failures
 * (failures are expected in the demo suite and captured in the JSON report).
 */
const { execSync } = require('child_process');

try {
    execSync('npx cypress run', { stdio: 'inherit' });
} catch {
    // Cypress exits non-zero when tests fail — that is expected here.
    // The JSON report will contain the failure details.
}
