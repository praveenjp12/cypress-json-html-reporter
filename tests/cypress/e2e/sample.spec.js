describe('Cypress JSON HTML Reporter Validation Suite', () => {

    it('generates a successful test result in the report', () => {
        // A simple validation test that will pass.
        expect(true).to.be.true;
    });

    it('captures an intentional failure for reporting', () => {
        // This test will fail so the reporter catches the err and stacks.
        expect(true).to.be.false;
    });

    it('captures an intentional failure for reporting', () => {
        // This test will fail so the reporter catches the err and stacks.
        expect(true).to.be.false;
    });

});
