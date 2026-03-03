const { defineConfig } = require("cypress");

module.exports = defineConfig({
    e2e: {
        reporter: "./lib/CypressJSONReporter.js",
        reporterOptions: {
            outputFile: "reports/test-report.json",
            screenshotOption: "No"
        },
        setupNodeEvents(on, config) {
            // implement node event listeners here
        },
        specPattern: "tests/cypress/e2e/**/*.spec.js",
        supportFile: false
    },
});
