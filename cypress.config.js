const { defineConfig } = require("cypress")
const { setupJsonHtmlReporterEvents } = require("./plugin");

module.exports = defineConfig({
    e2e: {
        reporter: "./lib/CypressJSONReporter.js",
        reporterOptions: {
            outputFile: "reports/test-report.json",
            screenshotOption: "always"
        },
        setupNodeEvents(on, config) {
            setupJsonHtmlReporterEvents(on, config);
        },
        specPattern: "cypress/e2e/**/*.spec.js",
        supportFile: "cypress/support/e2e.js",
        video: true,
        screenshotsFolder: "reports/screenshots",
        videosFolder: "reports/videos"
    },
});

