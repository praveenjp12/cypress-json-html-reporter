const fs = require('fs');
const path = require('path');
const Mocha = require('mocha');
const {
  EVENT_RUN_END,
  EVENT_TEST_PASS,
  EVENT_TEST_FAIL,
} = Mocha.Runner.constants;

/**
 * Custom Cypress JSON Reporter that generates a report compatible
 * with wdio-json-html-reporter generators.
 *
 * Options:
 * - outputFile: the path where the JSON file is to be written.
 */
class CypressJSONReporter extends Mocha.reporters.Base {
  constructor(runner, options) {
    super(runner, options);
    
    // Parse reporter configurations passed from Cypress
    const reporterOptions = options.reporterOptions || {};
    this.options = Object.assign(
      { stdout: true, screenshotOption: 'No', history: 5, historyPath: null, outputFile: 'test-report.json' },
      reporterOptions
    );
    
    this.testResults = [];
    this.testResultUids = new Set();
    
    // Shared execution state
    this.executionId = Date.now().toString();
    this.executionStartTime = new Date();

    // Ensure output directory exists
    const dir = path.dirname(this.options.outputFile);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }

    runner.on(EVENT_TEST_PASS, (test) => {
      this.addTestResult(test, 'PASSED');
    });

    runner.on(EVENT_TEST_FAIL, (test, err) => {
      this.addTestResult(test, 'FAILED', err);
    });

    runner.on(EVENT_RUN_END, () => {
      this.writeJSONReport();
    });
  }

  addTestResult(test, status, err = null) {
    const date = new Date();
    // Time portion in HH:MM:SS format
    const timestamp = date.toISOString().split('T')[1].split('.')[0];
    
    // Create unique ID based on test properties
    const testTitle = test.title || 'Unknown Test';
    const suiteName = test.parent ? test.parent.title : 'Default Suite';
    const uid = `${testTitle}-${timestamp}-${Date.now()}`;

    // Handle errors (Cypress/Mocha provides an Error object err)
    let errors = [];
    if (err) {
      errors.push({
        message: this.sanitizeErrorMessage(err.message, true),
        stack: this.sanitizeErrorMessage(err.stack, true)
      });
    } else if (test.err) {
      errors.push({
        message: this.sanitizeErrorMessage(test.err.message, true),
        stack: this.sanitizeErrorMessage(test.err.stack, true)
      });
    }

    // In Cypress, screenshots are managed by Cypress automatically and aren't easily retrievable asynchronously in the reporter.
    // The path would traditionally conform to Cypress naming schemes, but verifying availability in the reporter directly isn't precise.
    let screenshotPath = '';

    // Cypress does not expose a straight forward `browser.getLogs` stream to the reporter.
    let browserConsoleLogs = [];
    let specConsoleLogs = []; // Handled separately or intercepted if users apply cy.on plugins

    if (!this.testResultUids.has(uid)) {
      this.testResults.push({
        uid,
        timestamp,
        suiteName,
        testName: testTitle,
        status,
        errors,
        screenshot: screenshotPath,
        browserConsoleLogs,
        specConsoleLogs,
      });
      this.testResultUids.add(uid);
    }
  }

  writeJSONReport() {
    const executionEnd = new Date();
    const totalTimeMinutes = ((executionEnd - this.executionStartTime) / 60000).toFixed(2);
    
    // Use environment variables or general Cypress config if available
    const browserName = process.env.CYPRESS_BROWSER || 'Desktop Browser';

    const metadata = {
      executionId: this.executionId,
      browserName,
      executionStartTime: this.executionStartTime.toUTCString(),
      executionEndTime: executionEnd.toUTCString(),
      totalTimeInMinutes: totalTimeMinutes,
    };

    const report = {
      metadata,
      testResults: this.testResults,
    };

    const fileTimestamp = this.formatDateForFilename(new Date());
    const fileName = `test-report-${fileTimestamp}.json`;
    const outputDir = path.dirname(this.options.outputFile);
    const outputFile = path.join(outputDir, fileName);
    
    try {
      fs.writeFileSync(outputFile, JSON.stringify(report, null, 2));
      console.log(`JSON report successfully written to ${outputFile}`);
    } catch (writeErr) {
      console.error(`Failed to write JSON report to ${outputFile}:`, writeErr);
    }
  }

  formatDateForFilename(date) {
    return date
      .toUTCString()
      .replace(/,/g, '')
      .replace(/:/g, '-')
      .replace(/\s+/g, '_');
  }

  sanitizeErrorMessage(errorMessage, full = false) {
    if (!errorMessage) return '';
    const sanitized = errorMessage
      .replace(/[\u001b\u009b]\[\d{1,2}(;\d{1,2})?(m|K)/g, '')
      .trim();
    return full ? sanitized : sanitized.split('\n')[0];
  }
}

module.exports = CypressJSONReporter;
