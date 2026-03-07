/**
 * Cypress support file — global afterEach hook for screenshots.
 *
 * Rules:
 *  - PASSED  → take a screenshot (so the report always has one for green tests)
 *  - FAILED  → Cypress already takes an automatic screenshot on failure
 *  - SKIPPED → do nothing
 */
afterEach(function () {
    if (this.currentTest && this.currentTest.state === 'passed') {
        // Name matches the key format used in cypress.config.js after:screenshot handler:
        // "SuiteName -- TestName (passed)"
        const screenshotName = `${this.currentTest.parent.title} -- ${this.currentTest.title} (passed)`;
        cy.screenshot(screenshotName, { overwrite: true });
    }
});
