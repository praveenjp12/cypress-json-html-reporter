describe('Cypress JSON HTML Reporter Validation Suite', () => {

    it('generates a successful test result in the report', () => {
        // A simple validation test that will pass.
        cy.visit('https://example.com');
        expect(true).to.be.true;
    });

    it('captures an intentional failure for reporting', () => {
        // This test will fail so the reporter catches the err and stacks.
        cy.visit('https://example.com');
        expect(true).to.be.false;
    });

    it.skip('demonstrates a skipped test in the report', () => {
        // This test is skipped using it.skip - it will appear as SKIPPED in the report.
        cy.visit('https://example.com');
    });

});

