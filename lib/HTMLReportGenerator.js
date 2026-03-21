const fs = require('fs');
const path = require('path');

class HTMLReportGenerator {
  constructor(outputFilePath, historyPath = null) {
    this.outputFilePath = outputFilePath;
    this.historyPath = historyPath; // Optional history JSON file path.
    this.testResults = [];
    // Store metadata objects from each JSON file
    this.metadataList = [];
  }

  // Helper to escape HTML so that any HTML tags in data are rendered as text
  escapeHtml(str) {
    if (!str) return '';
    return str
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  }

  async convertJSONFolderToHTML(folderPath) {
    let historyData = [];
    const jsonFilesToProcess = [];
    try {
      const files = fs.readdirSync(folderPath);
      for (const file of files) {
        if (file.endsWith('.json') && file !== 'test-report.json') {
          const filePath = path.join(folderPath, file);
          const jsonContent = await fs.promises.readFile(filePath, 'utf8');
          const parsedContent = JSON.parse(jsonContent);
          // Check if JSON contains metadata and testResults
          if (parsedContent.testResults && Array.isArray(parsedContent.testResults)) {
            if (parsedContent.metadata) {
              this.metadataList.push(parsedContent.metadata);
            }
            this.testResults.push(...parsedContent.testResults);
          } else if (Array.isArray(parsedContent)) {
            this.testResults.push(...parsedContent);
          }
          jsonFilesToProcess.push(filePath);
        }
      }

      // Compute overall metadata if any metadata was collected
      let overallStart = null;
      let overallEnd = null;
      if (this.metadataList.length > 0) {
        this.metadataList.forEach(meta => {
          if (meta.executionStartTime) {
            const startTime = new Date(meta.executionStartTime);
            if (!overallStart || startTime < overallStart) {
              overallStart = startTime;
            }
          }
          if (meta.executionEndTime) {
            const endTime = new Date(meta.executionEndTime);
            if (!overallEnd || endTime > overallEnd) {
              overallEnd = endTime;
            }
          }
        });
      }

      // Build a metadata object with overall values
      this.metadata = {
        browserName: this.metadataList[0] ? this.metadataList[0].browserName : 'N/A',
        executionStartTime: overallStart ? overallStart.toISOString() : 'N/A',
        executionEndTime: overallEnd ? overallEnd.toISOString() : 'N/A',
        totalTimeInMinutes: (overallStart && overallEnd)
          ? (((overallEnd - overallStart) / (1000 * 60)).toFixed(2))
          : 'N/A'
      };

      // Save consolidated JSON report
      const consolidatedReport = {
        metadata: this.metadata,
        testResults: this.testResults
      };
      const consolidatedFilePath = path.join(folderPath, 'test-report.json');
      fs.writeFileSync(consolidatedFilePath, JSON.stringify(consolidatedReport, null, 2));

      // If historyPath is provided and exists, read the history JSON data.
      if (this.historyPath && fs.existsSync(this.historyPath)) {
        try {
          const historyContent = fs.readFileSync(this.historyPath, 'utf8');
          historyData = JSON.parse(historyContent);
          if (!Array.isArray(historyData)) {
            historyData = [];
          }
        } catch (error) {
          console.error('Error reading history file:', error);
        }
      }


      this.generateHTMLReport(historyData);

      // Clean up individual JSON files after they were merged
      for (const filePath of jsonFilesToProcess) {
        try {
          fs.unlinkSync(filePath);
        } catch (unlinkErr) {
          console.warn(`Failed to delete temporary JSON file: ${filePath}`, unlinkErr);
        }
      }
    } catch (error) {
      console.error('Error converting JSON to HTML:', error);
    }
  }

  generateHTMLReport(historyData) {
    const summary = this.calculateSummaryStats();
    const metadata = this.metadata || {
      browserName: 'N/A',
      executionStartTime: 'N/A',
      executionEndTime: 'N/A',
      totalTimeInMinutes: 'N/A',
    };

    // Format the start and end date into the desired format: "Tue, 08 Apr 2025 21:16:16 GMT"
    const startDateStr = (metadata.executionStartTime !== 'N/A')
      ? new Date(metadata.executionStartTime).toUTCString()
      : 'N/A';
    const endDateStr = (metadata.executionEndTime !== 'N/A')
      ? new Date(metadata.executionEndTime).toUTCString()
      : 'N/A';

    // Compute suite statistics for current run
    const suiteStats = {};
    this.testResults.forEach(test => {
      const suite = test.suiteName || "Unknown";
      if (!suiteStats[suite]) {
        suiteStats[suite] = { total: 0, passed: 0, failed: 0 };
      }
      suiteStats[suite].total++;
      if (test.status === 'PASSED') {
        suiteStats[suite].passed++;
      } else if (test.status === 'FAILED') {
        suiteStats[suite].failed++;
      }
    });
    const totalSuiteCount = Object.keys(suiteStats).length;
    const failedSuiteCount = Object.keys(suiteStats).filter(suite => suiteStats[suite].failed > 0).length;
    const passedSuiteCount = totalSuiteCount - failedSuiteCount;

    // Process test results to embed screenshots and videos as data URLs.
    const videoMap = this.videoMap || {};
    const processedTestResults = this.testResults.map(test => {
      if (test.screenshot && !test.screenshot.startsWith('data:')) {
        const dataUrl = this.embedScreenshot(test.screenshot);
        if (dataUrl) test.screenshot = dataUrl;
      }
      // For FAILED tests: embed video as base64 data URL if available
      if (test.status === 'FAILED' && !test.video) {
        const videoPath = videoMap[test.suiteName];
        if (videoPath) {
          test.video = this.embedVideo(videoPath);
        }
      }
      return test;
    });

    // Group historical data by suite to build an interactive accordion.
    let historicalBySuite = {};
    if (historyData && historyData.length > 0) {
      // Sort history records by timestamp (oldest first)
      historyData.sort((a, b) => new Date(a.timestamp) - new Date(b.timestamp));
      historyData.forEach(record => {
        let timestamp = record.timestamp;
        if (record.suites) {
          Object.keys(record.suites).forEach(suite => {
            const data = record.suites[suite];
            let passRate = data.totalTests ? ((data.passed / data.totalTests) * 100).toFixed(2) : '0';
            let failRate = data.totalTests ? ((data.failed / data.totalTests) * 100).toFixed(2) : '0';
            if (!historicalBySuite[suite]) {
              historicalBySuite[suite] = [];
            }
            historicalBySuite[suite].push({
              timestamp: timestamp,
              totalTests: data.totalTests || 0,
              passed: data.passed || 0,
              failed: data.failed || 0,
              passRate: passRate,
              failRate: failRate,
              newIssues: data.defectComparison ? data.defectComparison.newDefects : [],
              resolvedIssues: data.defectComparison ? data.defectComparison.resolvedDefects : []
            });
          });
        }
      });
    }

    // Build the accordion HTML for historical execution details.
    let historicalAccordionHTML = '';
    if (Object.keys(historicalBySuite).length > 0) {
      historicalAccordionHTML += '<div class="historical-accordion">';
      Object.keys(historicalBySuite).forEach((suite) => {
        // For each suite, check the latest record for new/resolved issues
        let latestRecord = historicalBySuite[suite][historicalBySuite[suite].length - 1];
        let redDot = latestRecord.newIssues && latestRecord.newIssues.length > 0 ? '<span class="dot red-dot" title="New Issues"></span>' : '';
        let greenDot = latestRecord.resolvedIssues && latestRecord.resolvedIssues.length > 0 ? '<span class="dot green-dot" title="Resolved Issues"></span>' : '';
        historicalAccordionHTML += `<div class="suite-row" onclick="toggleSuiteDetails(this)">
            <span>${this.escapeHtml(suite)} ${redDot}${greenDot}</span>
            <span class="toggle-icon">+</span>
          </div>`;
        historicalAccordionHTML += '<div class="suite-details">';
        historicalAccordionHTML += '<div class="scrollable-table"><table><thead><tr><th>Timestamp</th><th>Total Tests</th><th>Passed</th><th>Failed</th><th>Pass Rate (%)</th><th>Fail Rate (%)</th><th>New Issues</th><th>Resolved Issues</th></tr></thead><tbody>';
        historicalBySuite[suite].forEach(record => {
          let newIssuesHTML = 'None';
          if (record.newIssues && record.newIssues.length > 0) {
            newIssuesHTML = '<ul>' + record.newIssues.map(t => `<li>${this.escapeHtml(t)}</li>`).join('') + '</ul>';
          }
          let resolvedIssuesHTML = 'None';
          if (record.resolvedIssues && record.resolvedIssues.length > 0) {
            resolvedIssuesHTML = '<ul>' + record.resolvedIssues.map(t => `<li>${this.escapeHtml(t)}</li>`).join('') + '</ul>';
          }
          historicalAccordionHTML += `<tr>
              <td>${record.timestamp}</td>
              <td>${record.totalTests}</td>
              <td>${record.passed}</td>
              <td>${record.failed}</td>
              <td>${record.passRate}</td>
              <td>${record.failRate}</td>
              <td>${newIssuesHTML}</td>
              <td>${resolvedIssuesHTML}</td>
          </tr>`;
        });
        historicalAccordionHTML += '</tbody></table></div></div>';
      });
      historicalAccordionHTML += '</div>';
    }

    // Include a chart container for history trends if historical data is provided.
    const historyChartHTML = (historyData && historyData.length > 0)
      ? `<div class="charts-row" id="historyChartRow">
           <div class="chart-container">
             <canvas id="historyChart"></canvas>
             <button class="expand-btn" onclick="openChartModal('history')">Expand History Chart</button>
           </div>
         </div>`
      : '';

    const htmlContent = `
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <title>Cypress Test Execution Report</title>
  <style>
    /* Modern Cypress-Inspired Styles */
    :root {
      /* Primary Colors */
      --ocean-blue: #4A90E2;
      --mint-green: #69D2B8;
      --charcoal: #2C3E50;
      
      /* Secondary Colors */
      --light-ocean: #6BA5E7;
      --deep-ocean: #3A7BC8;
      --soft-mint: #7FDDC4;
      --deep-mint: #5BC4A8;
      
      /* Neutral Colors */
      --background-color: #F8F9FA;
      --card-bg: #FFFFFF;
      --border-light: #E1E4E8;
      --border-medium: #D1D5DA;
      --text-primary: #2C3E50;
      --text-secondary: #6C757D;
      --text-muted: #95A5A6;
      
      /* Status Colors */
      --success-color: #69D2B8;
      --error-color: #E74C3C;
      --warning-color: #F39C12;
      --info-color: #4A90E2;
      
      /* Shadows */
      --shadow-sm: 0 1px 3px rgba(0, 0, 0, 0.08);
      --shadow-md: 0 4px 6px rgba(0, 0, 0, 0.1);
      --shadow-lg: 0 10px 20px rgba(0, 0, 0, 0.12);
      --shadow-xl: 0 20px 40px rgba(0, 0, 0, 0.15);
      --shadow-hover: 0 8px 16px rgba(74, 144, 226, 0.2);
      
      /* Border Radius */
      --radius-sm: 4px;
      --radius-md: 8px;
      --radius-lg: 12px;
      --radius-xl: 16px;
      
      /* Typography */
      --font-primary: -apple-system, BlinkMacSystemFont, 'Segoe UI', 'Roboto', 'Helvetica Neue', Arial, sans-serif;
      --font-mono: 'Courier New', Consolas, Monaco, monospace;
      
      /* Transitions */
      --transition-standard: all 0.3s cubic-bezier(0.4, 0, 0.2, 1);
      
      /* Legacy compatibility */
      --text-color: var(--text-primary);
      --subtext-color: var(--text-secondary);
      --card-shadow: var(--shadow-md);
      --card-hover-shadow: var(--shadow-hover);
      --table-border: var(--border-light);
      --table-header-bg: var(--charcoal);
      --table-text: var(--text-primary);
      --table-row-hover: #f5f5f5;
      --filter-menu-border: var(--border-medium);
      --filter-menu-bg: var(--card-bg);
      --border-radius: var(--radius-md);
    }
    body {
      font-family: var(--font-primary);
      margin: 0;
      padding: 0;
      background-color: var(--background-color);
      color: var(--text-primary);
      line-height: 1.6;
      -webkit-font-smoothing: antialiased;
      -moz-osx-font-smoothing: grayscale;
    }
    .header {
      background: linear-gradient(135deg, var(--ocean-blue) 0%, var(--mint-green) 100%);
      color: #FFFFFF;
      padding: 48px 32px;
      text-align: center;
      box-shadow: var(--shadow-lg);
      position: relative;
      overflow: hidden;
    }
    .header::before {
      content: '';
      position: absolute;
      top: 0;
      left: 0;
      right: 0;
      bottom: 0;
      background: url('data:image/svg+xml,<svg width="100" height="100" xmlns="http://www.w3.org/2000/svg"><defs><pattern id="grid" width="40" height="40" patternUnits="userSpaceOnUse"><path d="M 40 0 L 0 0 0 40" fill="none" stroke="rgba(255,255,255,0.05)" stroke-width="1"/></pattern></defs><rect width="100" height="100" fill="url(%23grid)"/></svg>');
      opacity: 0.3;
      pointer-events: none;
    }
    .header h1 {
      font-size: 2.5rem;
      font-weight: 700;
      margin: 0 0 24px 0;
      position: relative;
      z-index: 1;
      text-shadow: 0 2px 4px rgba(0, 0, 0, 0.1);
    }
    .header-details {
      display: flex;
      flex-wrap: wrap;
      justify-content: center;
      gap: 16px;
      font-size: 0.9em;
      margin-top: 24px;
      position: relative;
      z-index: 1;
    }
    .header-details .detail-item {
      background: rgba(255, 255, 255, 0.2);
      backdrop-filter: blur(10px);
      padding: 12px 20px;
      border-radius: var(--radius-md);
      border: 1px solid rgba(255, 255, 255, 0.3);
      transition: var(--transition-standard);
    }
    .header-details .detail-item:hover {
      background: rgba(255, 255, 255, 0.25);
      transform: translateY(-2px);
    }
    .header-details .detail-item .label {
      font-weight: 600;
      margin-right: 8px;
    }
    .nav {
      display: flex;
      justify-content: center;
      background-color: var(--charcoal);
      box-shadow: var(--shadow-md);
      position: sticky;
      top: 0;
      z-index: 100;
    }
    .nav button {
      background: none;
      border: none;
      color: #FFFFFF;
      padding: 16px 32px;
      font-size: 1em;
      font-weight: 500;
      cursor: pointer;
      transition: var(--transition-standard);
      position: relative;
      border-bottom: 3px solid transparent;
    }
    .nav button::after {
      content: '';
      position: absolute;
      bottom: 0;
      left: 50%;
      width: 0;
      height: 3px;
      background: var(--ocean-blue);
      transition: var(--transition-standard);
      transform: translateX(-50%);
    }
    .nav button:hover::after {
      width: 80%;
    }
    .nav button:hover {
      background-color: rgba(255, 255, 255, 0.1);
    }
    .nav button.active {
      background-color: rgba(74, 144, 226, 0.2);
      border-bottom-color: var(--ocean-blue);
    }
    .nav button.active::after {
      width: 100%;
    }
    .container {
      padding: 32px;
    }
    .tabcontent {
      display: none;
      animation: fadeIn 0.5s;
    }
    @keyframes fadeIn {
      from {
        opacity: 0;
        transform: translateY(10px);
      }
      to {
        opacity: 1;
        transform: translateY(0);
      }
    }
    @keyframes slideIn {
      from {
        transform: translateX(-20px);
        opacity: 0;
      }
      to {
        transform: translateX(0);
        opacity: 1;
      }
    }
    @keyframes pulse {
      0%, 100% {
        transform: scale(1);
      }
      50% {
        transform: scale(1.05);
      }
    }
    /* Modern Dashboard Styles */
    #Dashboard {
      background: transparent;
      border-radius: 0;
      padding: 32px;
      box-shadow: none;
      margin-bottom: 0;
    }
    #Dashboard .cards-group {
      margin-bottom: 48px;
    }
    #Dashboard .cards-group h2 {
      text-align: center;
      margin-bottom: 32px;
      font-size: 1.75em;
      font-weight: 600;
      color: var(--text-primary);
      position: relative;
      padding-bottom: 16px;
    }
    #Dashboard .cards-group h2::after {
      content: '';
      position: absolute;
      bottom: 0;
      left: 50%;
      transform: translateX(-50%);
      width: 60px;
      height: 4px;
      background: linear-gradient(90deg, var(--ocean-blue), var(--mint-green));
      border-radius: 2px;
    }
    #Dashboard .cards {
      display: flex;
      gap: 24px;
      flex-wrap: wrap;
      justify-content: center;
    }
    #Dashboard .card {
      background: var(--card-bg);
      border-radius: var(--radius-lg);
      padding: 28px 24px;
      box-shadow: var(--shadow-md);
      text-align: center;
      cursor: pointer;
      transition: var(--transition-standard);
      flex: 1 1 200px;
      max-width: 280px;
      border: 1px solid var(--border-light);
      position: relative;
      overflow: hidden;
    }
    #Dashboard .card::before {
      content: '';
      position: absolute;
      top: 0;
      left: 0;
      right: 0;
      height: 4px;
      background: linear-gradient(90deg, var(--ocean-blue), var(--mint-green));
      transform: scaleX(0);
      transition: var(--transition-standard);
    }
    #Dashboard .card:hover::before {
      transform: scaleX(1);
    }
    #Dashboard .card:hover {
      transform: translateY(-6px);
      box-shadow: var(--shadow-hover);
      border-color: var(--ocean-blue);
    }
    #Dashboard .card h3 {
      margin: 0 0 12px;
      font-size: 1em;
      color: var(--text-secondary);
      font-weight: 500;
      text-transform: uppercase;
      letter-spacing: 0.5px;
    }
    #Dashboard .card p {
      margin: 0;
      font-size: 2.5em;
      color: var(--ocean-blue);
      font-weight: 700;
      line-height: 1;
    }
    /* Modern Charts Row */
    .charts-row {
      display: flex;
      justify-content: space-around;
      gap: 24px;
      margin: 48px 0;
      flex-wrap: wrap;
    }
    .chart-container {
      background: var(--card-bg);
      border-radius: var(--radius-lg);
      padding: 28px;
      box-shadow: var(--shadow-md);
      flex: 1 1 400px;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      border: 1px solid var(--border-light);
      transition: var(--transition-standard);
    }
    .chart-container:hover {
      box-shadow: var(--shadow-lg);
      transform: translateY(-2px);
    }
    .chart-container canvas {
      width: 100%;
      height: auto;
      max-height: 300px;
    }
    .expand-btn {
      margin-top: 16px;
      padding: 10px 20px;
      font-size: 0.9em;
      font-weight: 600;
      cursor: pointer;
      border: 2px solid var(--ocean-blue);
      background-color: transparent;
      color: var(--ocean-blue);
      border-radius: var(--radius-md);
      transition: var(--transition-standard);
    }
    .expand-btn:hover {
      background-color: var(--ocean-blue);
      color: #FFFFFF;
      transform: translateY(-2px);
      box-shadow: var(--shadow-md);
    }
    /* Modern Tables Container */
    .tables-container {
      display: flex;
      flex-wrap: wrap;
      gap: 30px;
      margin-top: 30px;
    }
    .tables-container > div {
      flex: 1 1 45%;
      box-sizing: border-box;
    }
    .tables-container table {
      width: 100%;
      border-collapse: collapse;
      table-layout: auto;
    }
    .tables-container th, .tables-container td {
      border: 1px solid var(--table-border);
      padding: 10px;
      text-align: center;
      word-wrap: break-word;
      white-space: normal;
      overflow-wrap: break-word;
    }
    /* New CSS for resizable columns */
    #detailsTable th {
      position: relative;
    }
    .resizer {
      position: absolute;
      right: 0;
      top: 0;
      width: 5px;
      cursor: col-resize;
      user-select: none;
      height: 100%;
    }
    .tables-container th {
      background-color: var(--table-header-bg);
      color: #fff;
    }
    tr:nth-child(even) {
      background-color: #fafafa;
    }
    /* Modern Historical Accordion */
    .historical-accordion-container {
      overflow: hidden;
    }
    .historical-accordion {
      width: 100%;
    }
    .historical-accordion .suite-row {
      background: #f7f7f9;
      cursor: pointer;
      padding: 12px 20px;
      border-bottom: 1px solid #eaeaea;
      font-weight: 600;
      display: flex;
      justify-content: space-between;
      align-items: center;
      border-radius: var(--border-radius);
      margin-bottom: 8px;
      transition: background 0.2s;
    }
    .historical-accordion .suite-row:hover {
      background: #ececec;
    }
    .historical-accordion .suite-details {
      display: none;
      padding: 20px;
      background: #fff;
      border: 1px solid #eaeaea;
      border-radius: var(--border-radius);
      margin-bottom: 20px;
    }
    .historical-accordion .toggle-icon {
      font-size: 1.2em;
    }
    .historical-accordion .dot {
      height: 10px;
      width: 10px;
      border-radius: 50%;
      display: inline-block;
      margin-left: 5px;
    }
    .historical-accordion .red-dot {
      background-color: #e74c3c;
    }
    .historical-accordion .green-dot {
      background-color: #27ae60;
    }
    .dot-legend {
      font-size: 0.9em;
      margin-bottom: 10px;
    }
    .scrollable-table {
      max-height: 300px;
      overflow-y: auto;
      overflow-x: auto;
    }
    .scrollable-table th {
      position: sticky;
      top: 0;
      background-color: var(--table-header-bg);
      z-index: 2;
    }
    .collapse-all-btn {
      margin-bottom: 16px;
      padding: 10px 20px;
      font-size: 0.9em;
      font-weight: 600;
      cursor: pointer;
      border: none;
      background-color: var(--ocean-blue);
      color: #FFFFFF;
      border-radius: var(--radius-md);
      transition: var(--transition-standard);
      box-shadow: var(--shadow-sm);
    }
    .collapse-all-btn:hover {
      background-color: var(--light-ocean);
      transform: translateY(-2px);
      box-shadow: var(--shadow-md);
    }
    /* Modern Test Details Styles */
    #TestDetails {
      background: var(--card-bg);
      padding: 32px;
      border-radius: var(--radius-lg);
      box-shadow: var(--shadow-md);
      margin-top: 32px;
      border: 1px solid var(--border-light);
    }
    #TestDetails table {
      width: 100%;
      border-collapse: collapse;
      margin-top: 24px;
      font-size: 0.95em;
      table-layout: auto;
      border-radius: var(--radius-md);
      overflow: hidden;
    }
    #TestDetails th,
    #TestDetails td {
      border: 1px solid var(--border-light);
      padding: 14px 16px;
      text-align: left;
      color: var(--text-primary);
      word-wrap: break-word;
      white-space: normal;
      overflow-wrap: break-word;
    }
    #TestDetails th {
      background-color: var(--charcoal);
      color: #FFFFFF;
      font-weight: 600;
      text-align: center;
      border: 1px solid var(--charcoal);
      position: sticky;
      top: 0;
      z-index: 10;
    }
    #TestDetails td.passed {
      background-color: rgba(105, 210, 184, 0.15) !important;
      color: var(--deep-mint) !important;
      font-weight: 600;
    }
    #TestDetails td.failed {
      background-color: rgba(231, 76, 60, 0.15) !important;
      color: var(--error-color) !important;
      font-weight: 600;
    }
    #TestDetails td.skipped {
      background-color: rgba(243, 156, 18, 0.15) !important;
      color: var(--warning-color) !important;
      font-weight: 600;
    }
    #TestDetails tbody tr {
      transition: var(--transition-standard);
    }
    #TestDetails tbody tr:hover {
      background-color: rgba(74, 144, 226, 0.05);
      transform: scale(1.01);
    }
    #TestDetails tbody tr:nth-child(even) {
      background-color: #FAFBFC;
    }
    .filter-group {
      display: flex;
      gap: 12px;
      margin-bottom: 24px;
      align-items: center;
    }
    .filter-group input {
      padding: 12px 16px;
      border: 2px solid var(--border-light);
      border-radius: var(--radius-md);
      flex: 1;
      font-size: 1em;
      transition: var(--transition-standard);
      font-family: var(--font-primary);
    }
    .filter-group input:focus {
      outline: none;
      border-color: var(--ocean-blue);
      box-shadow: 0 0 0 3px rgba(74, 144, 226, 0.1);
    }
    .filter-group button {
      padding: 12px 24px;
      border: none;
      background-color: var(--ocean-blue);
      color: #FFFFFF;
      border-radius: var(--radius-md);
      cursor: pointer;
      font-size: 1em;
      font-weight: 600;
      transition: var(--transition-standard);
      box-shadow: var(--shadow-sm);
    }
    .filter-group button:hover {
      background-color: var(--light-ocean);
      transform: translateY(-2px);
      box-shadow: var(--shadow-md);
    }
    .filter-group button:active {
      background-color: var(--deep-ocean);
      transform: translateY(0);
    }
    /* Filter Menu Styles */
    .filter-icon {
      margin-left: 5px;
      cursor: pointer;
      font-size: 0.9em;
      color: var(--text-secondary);
      transition: var(--transition-standard);
    }
    .filter-icon:hover {
      color: var(--ocean-blue);
    }
    .filter-menu {
      position: absolute;
      background: var(--card-bg);
      border: 1px solid var(--border-medium);
      padding: 16px;
      border-radius: var(--radius-md);
      box-shadow: var(--shadow-lg);
      z-index: 1000;
      min-width: 200px;
      max-height: 400px;
      overflow-y: auto;
    }
    .filter-menu label {
      display: block;
      margin: 8px 0;
      padding: 6px 8px;
      border-radius: var(--radius-sm);
      transition: var(--transition-standard);
      cursor: pointer;
    }
    .filter-menu label:hover {
      background-color: rgba(74, 144, 226, 0.1);
    }
    .filter-menu button {
      margin-top: 12px;
      padding: 8px 16px;
      border: none;
      background-color: var(--ocean-blue);
      color: #FFFFFF;
      border-radius: var(--radius-sm);
      cursor: pointer;
      font-weight: 600;
      transition: var(--transition-standard);
    }
    .filter-menu button:hover {
      background-color: var(--light-ocean);
    }
    .thumbnail {
      max-width: 100px;
      cursor: pointer;
      transition: opacity 0.3s;
    }
    .thumbnail:hover {
      opacity: 0.8;
    }
    .video-thumb {
      max-width: 160px;
      max-height: 90px;
      cursor: pointer;
      border-radius: 6px;
      border: 2px solid var(--table-border);
      transition: opacity 0.3s;
    }
    .video-thumb:hover {
      opacity: 0.85;
    }
    /* Modal Styles */
    .modal,
    .chart-modal {
      display: none;
      position: fixed;
      z-index: 2000;
      left: 0;
      top: 0;
      width: 100%;
      height: 100%;
      overflow: auto;
      background-color: rgba(44, 62, 80, 0.85);
      backdrop-filter: blur(8px);
      animation: fadeIn 0.3s ease-out;
    }
    .modal-content {
      margin: 5% auto;
      display: block;
      max-width: 90%;
      max-height: 85%;
      border-radius: var(--radius-lg);
      box-shadow: var(--shadow-xl);
      animation: slideIn 0.3s ease-out;
    }
    .chart-modal-content {
      margin: auto;
      display: flex;
      align-items: center;
      justify-content: center;
      width: 90vmin;
      height: 90vmin;
      position: relative;
      background: var(--card-bg);
      border-radius: var(--radius-xl);
      padding: 32px;
      box-shadow: var(--shadow-xl);
    }
    .close,
    .chart-close {
      position: absolute;
      top: 20px;
      right: 30px;
      color: #FFFFFF;
      font-size: 40px;
      font-weight: bold;
      cursor: pointer;
      transition: var(--transition-standard);
      z-index: 2001;
      width: 50px;
      height: 50px;
      display: flex;
      align-items: center;
      justify-content: center;
      border-radius: 50%;
      background: rgba(0, 0, 0, 0.3);
      line-height: 1;
      padding: 0;
      margin: 0;
    }
    .close:hover,
    .chart-close:hover {
      background: var(--ocean-blue);
      transform: rotate(90deg);
    }
    .error-cell {
      max-width: 200px;
      overflow-y: auto;
      white-space: normal;
      word-wrap: break-word;
    }
    .error-message {
      cursor: pointer;
      color: #b0392e;
      text-decoration: underline;
    }
    .stack-trace {
      background-color: #f7f7f9;
      border: 1px solid #ccc;
      padding: 8px;
      margin-top: 6px;
      font-family: monospace;
      white-space: pre-wrap;
      overflow-wrap: break-word;
    }
    .suite-cell {
      text-align: center;
      font-weight: bold;
      vertical-align: middle;
    }
    .error-block {
      margin-bottom: 10px;
      padding-bottom: 4px;
      border-bottom: 1px dashed #ccc;
    }
    /* Pagination Styles */
    .pagination {
      text-align: center;
      margin-top: 32px;
    }
    .pagination button {
      background-color: var(--ocean-blue);
      color: #FFFFFF;
      border: none;
      padding: 10px 16px;
      margin: 0 4px;
      border-radius: var(--radius-md);
      cursor: pointer;
      font-weight: 600;
      transition: var(--transition-standard);
      box-shadow: var(--shadow-sm);
    }
    .pagination button:hover:not(:disabled) {
      background-color: var(--light-ocean);
      transform: translateY(-2px);
      box-shadow: var(--shadow-md);
    }
    .pagination button:active:not(:disabled) {
      background-color: var(--deep-ocean);
      transform: translateY(0);
    }
    .pagination button:disabled {
      opacity: 0.5;
      cursor: not-allowed;
      transform: none;
    }
    .pagination .page-number {
      background-color: var(--border-light);
      color: var(--text-primary);
      font-size: 0.9em;
      padding: 8px 12px;
      margin: 0 4px;
      border-radius: var(--radius-sm);
      min-width: 36px;
      font-weight: 500;
    }
    .pagination .page-number:hover:not(:disabled) {
      background-color: var(--ocean-blue);
      color: #FFFFFF;
    }
    .pagination .page-number:disabled {
      opacity: 0.5;
      cursor: not-allowed;
    }
    /* Common Table Header Style Override */
    table th {
      background-color: var(--table-header-bg) !important;
      color: #fff !important;
      padding: 12px !important;
      text-align: center !important;
      border: 1px solid var(--table-border) !important;
    }
    
    /* Responsive Design */
    @media (max-width: 1024px) {
      .header h1 {
        font-size: 2rem;
      }
      
      #Dashboard .card {
        flex: 1 1 calc(50% - 20px);
      }
      
      .charts-row {
        flex-direction: column;
      }
      
      .chart-container {
        flex: 1 1 100%;
      }
    }
    
    @media (max-width: 768px) {
      .header {
        padding: 32px 16px;
      }
      
      .header h1 {
        font-size: 1.75rem;
      }
      
      .header-details {
        flex-direction: column;
        gap: 12px;
      }
      
      .nav button {
        padding: 12px 16px;
        font-size: 0.9em;
      }
      
      #Dashboard {
        padding: 16px;
      }
      
      #Dashboard .card {
        flex: 1 1 100%;
        max-width: 100%;
      }
      
      #TestDetails {
        padding: 16px;
        overflow-x: auto;
      }
      
      .filter-group {
        flex-direction: column;
      }
      
      .filter-group input {
        width: 100%;
      }
      
      .container {
        padding: 16px;
      }
    }
  </style>
  <script src="https://cdn.jsdelivr.net/npm/chart.js"></script>
  <script src="https://cdn.jsdelivr.net/npm/chartjs-plugin-datalabels"></script>
</head>
<body>
  <div class="header">
    <h1>Cypress Test Execution Report</h1>
    <div class="header-details">
      <div class="detail-item"><span class="label">Browser Name:</span> ${metadata.browserName}</div>
      <div class="detail-item"><span class="label">Start:</span> ${startDateStr}</div>
      <div class="detail-item"><span class="label">End:</span> ${endDateStr}</div>
      <div class="detail-item"><span class="label">Duration (mins):</span> ${metadata.totalTimeInMinutes}</div>
    </div>
  </div>
  <div class="nav">
    <button class="tablinks" onclick="openTab(event, 'Dashboard')">Dashboard</button>
    <button class="tablinks" onclick="openTab(event, 'TestDetails')">Test Details</button>
  </div>
  <div class="container">
    <div id="Dashboard" class="tabcontent" style="display: block;">
      <!-- Overall Test Information Group -->
      <div class="cards-group">
        <h2>Overall Test Information</h2>
        <div class="cards">
          <div class="card" onclick="showAllTestDetails()" title="View All Tests">
            <h3>Total Tests</h3>
            <p>${summary.total}</p>
          </div>
          <div class="card" onclick="filterByStatus('PASSED')" title="View Passed Tests">
            <h3>Passed</h3>
            <p>${summary.passed}</p>
          </div>
          <div class="card" onclick="filterByStatus('FAILED')" title="View Failed Tests">
            <h3>Failed</h3>
            <p>${summary.failed}</p>
          </div>
          <div class="card" onclick="filterByStatus('SKIPPED')" title="View Skipped Tests">
            <h3>Skipped</h3>
            <p>${summary.skipped}</p>
          </div>
        </div>
      </div>
      <!-- Suite Information Group -->
      <div class="cards-group">
        <h2>Suite Information</h2>
        <div class="cards">
          <div class="card" title="Total Suites">
            <h3>Total Suites</h3>
            <p>${totalSuiteCount}</p>
          </div>
          <div class="card" onclick="filterByPassedSuites()" title="View Passed Suites">
            <h3>Passed Suites</h3>
            <p>${passedSuiteCount}</p>
          </div>
          <div class="card" onclick="filterByFailedSuites()" title="View Failed Suites">
            <h3>Failed Suites</h3>
            <p>${failedSuiteCount}</p>
          </div>
        </div>
      </div>
      <!-- Charts Row -->
      <div class="charts-row">
        <div class="chart-container">
          <canvas id="statusChart"></canvas>
          <button class="expand-btn" onclick="openChartModal('overall')">Expand Chart</button>
        </div>
        <div class="chart-container">
          <canvas id="suiteChart"></canvas>
          <button class="expand-btn" onclick="openChartModal('suite')">Expand Chart</button>
        </div>
      </div>
      <!-- History Chart (if available) -->
      ${historyChartHTML}
    </div>
    <div id="TestDetails" class="tabcontent">
      <div class="filter-group">
        <input type="text" id="filterSuiteDetails" placeholder="Search Suite Name..." onkeyup="applyFilters()">
        <button onclick="clearFilters()">Clear Filters</button>
      </div>
      <button onclick="exportTableToExcel('detailsTable', 'TestDetailsReport')" style="margin-bottom: 15px;">Export to Excel</button>
      <table id="detailsTable">
        <thead>
          <tr>
            <!-- Updated header for timestamp with (GMT) -->
            <th>Timestamp (GMT)</th>
            <th>Suite Name <span class="filter-icon" onclick="openFilterMenu(event, 1)">&#x1F50D;</span></th>
            <th>Test Name <span class="filter-icon" onclick="openFilterMenu(event, 2)">&#x1F50D;</span></th>
            <th>Status <span class="filter-icon" onclick="openFilterMenu(event, 3)">&#x1F50D;</span></th>
            <th>Error <span class="filter-icon" onclick="openFilterMenu(event, 4)">&#x1F50D;</span></th>
            <th>Screenshot</th>
          </tr>
        </thead>
        <tbody id="tableBody">
          <!-- Dynamic rows will be rendered here -->
        </tbody>
      </table>
      <div id="paginationControls"></div>
    </div>
  </div>
  
  <!-- Image Modal -->
  <div id="myModal" class="modal">
    <span class="close" onclick="closeModal()">&times;</span>
    <img class="modal-content" id="modalImage">
  </div>
  
  <!-- Chart Modal -->
  <div id="chartModal" class="chart-modal">
    <div class="chart-modal-content">
      <span class="chart-close" onclick="closeChartModal()">&times;</span>
      <canvas id="chartModalCanvas"></canvas>
    </div>
  </div>
  
  <script>
    // Expose processed data to client-side.
    // Strip large base64 screenshot/video data from the inline JSON to avoid
    // duplicating megabytes of binary data in the HTML (prevents out-of-memory errors).
    // The actual <img>/<video> tags are rendered separately with the full data URLs.
    window.allTestResults = ${JSON.stringify(processedTestResults.map(function (t) {
      var lite = Object.assign({}, t);
      if (lite.screenshot && lite.screenshot.startsWith('data:')) lite.screenshot = 'embedded';
      return lite;
    }))};
    // Keep a separate lookup of screenshot/video data URLs keyed by test uid
    // so the table renderer can still display them without duplicating the data in allTestResults.
    window._mediaByUid = {};
    ${JSON.stringify(processedTestResults.filter(function (t) {
      return (t.screenshot && t.screenshot.startsWith('data:'));
    }).map(function (t) {
      return { uid: t.uid, screenshot: t.screenshot && t.screenshot.startsWith('data:') ? t.screenshot : null };
    }))}.forEach(function(m) { window._mediaByUid[m.uid] = m; });
    window.filteredResults = window.allTestResults.slice();
    window.currentPage = 1;
    window.suiteStats = ${JSON.stringify(suiteStats)};
    window.historyData = ${JSON.stringify(historyData)};
    
    let activeFilters = {};
    let currentFilterMenu = null;
    let statusChartInstance, suiteChartInstance, modalChartInstance, historyChartInstance;
    const PAGE_SIZE = 50;
    
    function navigateToError(errorMsg) {
      activeFilters[4] = [errorMsg];
      applyFilters();
      openTab(null, 'TestDetails');
    }
    
    document.addEventListener("DOMContentLoaded", function() {
      document.querySelectorAll('#uniqueErrorsTable .error-row').forEach(function(row) {
        row.addEventListener('click', function() {
          var errorMsg = decodeURIComponent(row.getAttribute('data-error'));
          navigateToError(errorMsg);
        });
      });
      renderTable(1);
      openTab(null, 'Dashboard');

      // Initialize column resizing for the Test Details table.
      const table = document.getElementById('detailsTable');
      if (table) {
        makeColumnsResizable(table);
      }
    });
    
    function toggleSuiteDetails(element) {
      var details = element.nextElementSibling;
      var icon = element.querySelector('.toggle-icon');
      if (details.style.display === 'none' || details.style.display === '') {
        details.style.display = 'block';
        icon.textContent = '-';
      } else {
        details.style.display = 'none';
        icon.textContent = '+';
      }
    }
    
    function collapseAllSuites() {
      var suiteDetailsElements = document.querySelectorAll('.historical-accordion .suite-details');
      suiteDetailsElements.forEach(function(details) {
        details.style.display = 'none';
        var suiteRow = details.previousElementSibling;
        if (suiteRow) {
          var icon = suiteRow.querySelector('.toggle-icon');
          if (icon) icon.textContent = '+';
        }
      });
    }
    
    function renderTable(page) {
      page = page || 1;
      window.currentPage = page;
      const start = (page - 1) * PAGE_SIZE;
      const end = start + PAGE_SIZE;
      const currentData = window.filteredResults.slice(start, end);
      const tbody = document.getElementById('tableBody');
      let html = '';
      let lastSuite = null;
      currentData.forEach(test => {
        let screenshotHTML = 'No Screenshot';
        // Look up the actual base64 data from the media lookup (not stored in allTestResults to save memory)
        const media = window._mediaByUid[test.uid];
        const screenshotSrc = media && media.screenshot ? media.screenshot : (test.screenshot && test.screenshot !== 'embedded' ? test.screenshot : null);
        const dataUrl = embedScreenshot(screenshotSrc);
        if (dataUrl) {
          screenshotHTML = \`<img src="\${dataUrl}" class="thumbnail" alt="Screenshot for \${escapeHtml(test.testName)}" onclick="openModal(this.src)">\`;
        }
        html += \`<tr data-suite="\${escapeHtml(test.suiteName || '')}" data-test-name="\${escapeHtml(test.testName || '')}" data-status="\${test.status || ''}" data-error="\${escapeHtml(test.errors ? test.errors.map(e => e.message).join(' | ') : '')}" data-uid="\${test.uid || ''}">
          <td>\${test.timestamp || ''}</td>
          <td class="suite-cell">\${escapeHtml(test.suiteName || '')}</td>
          <td>\${escapeHtml(test.testName || '')}</td>
          <td class="\${test.status === 'PASSED' ? 'passed' : test.status === 'FAILED' ? 'failed' : test.status === 'SKIPPED' ? 'skipped' : ''}">\${test.status || ''}</td>
          <td class="error-cell">
            \${test.errors ? test.errors.map((error, idx) => \`
              <div class="error-block">
                <div class="error-message" onclick="toggleStack(this)">Error \${idx + 1}: \${escapeHtml(error.message)}</div>
                <div class="stack-trace" style="display: none;">\${escapeHtml(error.stack || 'No stack trace')}</div>
              </div>\`).join('') : ''}
          </td>
          <td>\${screenshotHTML}</td>
        </tr>\`;
      });
      tbody.innerHTML = html;
      mergeSuiteCellsAdvanced();
      renderPaginationControls();
    }
    

    
    function renderPaginationControls() {
      const totalPages = Math.ceil(window.filteredResults.length / PAGE_SIZE);
      const container = document.getElementById('paginationControls');
      let html = '';
      if (totalPages > 1) {
        html += \`<button onclick="changePage(1)" \${window.currentPage === 1 ? 'disabled' : ''}>First</button>\`;
        html += \` <button onclick="changePage(\${Math.max(window.currentPage - 1, 1)})" \${window.currentPage === 1 ? 'disabled' : ''}>Previous</button> \`;
        for (let i = 1; i <= totalPages; i++) {
          html += \`<button class="page-number" onclick="changePage(\${i})" \${window.currentPage === i ? 'disabled' : ''}>\${i}</button>\`;
        }
        html += \` <button onclick="changePage(\${Math.min(window.currentPage + 1, totalPages)})" \${window.currentPage === totalPages ? 'disabled' : ''}>Next</button> \`;
        html += \` <button onclick="changePage(\${totalPages})" \${window.currentPage === totalPages ? 'disabled' : ''}>Last</button>\`;
      }
      container.innerHTML = '<div class="pagination">' + html + '</div>';
    }
    
    function changePage(page) {
      renderTable(page);
    }
    
    function applyFilters() {
      const suiteFilterText = document.getElementById("filterSuiteDetails").value.toUpperCase();
      window.filteredResults = window.allTestResults.filter(test => {
        const suiteValue = (test.suiteName || "").toUpperCase();
        let textMatch = suiteValue.indexOf(suiteFilterText) > -1;
        let columnMatch = true;
        if (activeFilters[1] && activeFilters[1].length > 0 && !activeFilters[1].includes(test.suiteName || '')) columnMatch = false;
        if (activeFilters[2] && activeFilters[2].length > 0 && !activeFilters[2].includes(test.testName || '')) columnMatch = false;
        if (activeFilters[3] && activeFilters[3].length > 0 && !activeFilters[3].includes(test.status || '')) columnMatch = false;
        if (activeFilters[4] && activeFilters[4].length > 0) {
          const testErrorMessages = (test.errors && test.errors.length > 0) ? test.errors.map(e => e.message) : ["No Error"];
          if (!activeFilters[4].some(filterMsg => testErrorMessages.includes(filterMsg))) columnMatch = false;
        }
        return textMatch && columnMatch;
      });
      renderTable(1);
    }
    
    function clearFilters() {
      document.getElementById("filterSuiteDetails").value = "";
      activeFilters = {};
      window.filteredResults = window.allTestResults.slice();
      renderTable(1);
    }
    
    function openFilterMenu(event, colIndex) {
      event.stopPropagation();
      if (currentFilterMenu) {
        currentFilterMenu.remove();
        currentFilterMenu = null;
      }
      const menu = document.createElement('div');
      menu.className = 'filter-menu';
      
      const searchInput = document.createElement('input');
      searchInput.type = 'text';
      searchInput.placeholder = 'Search...';
      searchInput.style.width = '100%';
      searchInput.style.marginBottom = '10px';
      menu.appendChild(searchInput);
      
      const controlsDiv = document.createElement('div');
      controlsDiv.style.marginBottom = '10px';
      
      const uncheckAllBtn = document.createElement('button');
      uncheckAllBtn.textContent = 'Uncheck All';
      uncheckAllBtn.onclick = function(e) {
        e.stopPropagation();
        const checkboxes = optionsContainer.querySelectorAll('input[type="checkbox"]');
        checkboxes.forEach(chk => chk.checked = false);
      };
      controlsDiv.appendChild(uncheckAllBtn);
      
      const applyBtn = document.createElement('button');
      applyBtn.textContent = 'Apply';
      applyBtn.style.marginLeft = '5px';
      applyBtn.onclick = function(e) {
        e.stopPropagation();
        applyFilterMenu(colIndex, menu);
      };
      controlsDiv.appendChild(applyBtn);
      
      const clearBtn = document.createElement('button');
      clearBtn.textContent = 'Clear';
      clearBtn.style.marginLeft = '5px';
      clearBtn.onclick = function(e) {
        e.stopPropagation();
        clearFilterMenu(colIndex, menu);
      };
      controlsDiv.appendChild(clearBtn);
      
      menu.appendChild(controlsDiv);
      
      let dataset = window.allTestResults.filter(test => {
        for (let key in activeFilters) {
          if (Number(key) === colIndex) continue;
          if (activeFilters[key] && activeFilters[key].length > 0) {
            let value = "";
            if (Number(key) === 1) value = test.suiteName || "";
            else if (Number(key) === 2) value = test.testName || "";
            else if (Number(key) === 3) value = test.status || "";
            else if (Number(key) === 4) {
              if (test.errors && test.errors.length > 0) {
                value = test.errors.map(e => e.message).join(' | ');
              } else {
                value = "No Error";
              }
            }
            if (!activeFilters[key].includes(value)) return false;
          }
        }
        return true;
      });
      
      let uniqueValues = new Set();
      dataset.forEach(test => {
        if (colIndex === 1) {
          uniqueValues.add(test.suiteName || "");
        } else if (colIndex === 2) {
          uniqueValues.add(test.testName || "");
        } else if (colIndex === 3) {
          uniqueValues.add(test.status || "");
        } else if (colIndex === 4) {
          if (test.errors && test.errors.length > 0) {
            test.errors.forEach(e => uniqueValues.add(e.message));
          } else {
            uniqueValues.add("No Error");
          }
        }
      });
      
      const optionsContainer = document.createElement('div');
      let valuesArray = Array.from(uniqueValues).sort();
      valuesArray.forEach(value => {
        const label = document.createElement('label');
        label.className = 'filter-option';
        const checkbox = document.createElement('input');
        checkbox.type = 'checkbox';
        checkbox.value = value;
        if (activeFilters[colIndex]) {
          checkbox.checked = activeFilters[colIndex].includes(value);
        } else {
          checkbox.checked = true;
        }
        label.appendChild(checkbox);
        label.appendChild(document.createTextNode(' ' + value));
        optionsContainer.appendChild(label);
      });
      menu.appendChild(optionsContainer);
      
      searchInput.addEventListener('keyup', function() {
        const filterValue = searchInput.value.toLowerCase();
        const optionLabels = optionsContainer.querySelectorAll('.filter-option');
        optionLabels.forEach(label => {
          label.style.display = label.textContent.toLowerCase().includes(filterValue) ? '' : 'none';
        });
      });
      
      document.body.appendChild(menu);
      currentFilterMenu = menu;
      const rect = event.target.getBoundingClientRect();
      menu.style.top = rect.bottom + window.scrollY + 'px';
      menu.style.left = rect.left + window.scrollX + 'px';
      menu.onclick = function(e) {
        e.stopPropagation();
      };
      document.addEventListener('click', closeCurrentFilterMenu);
    }
    
    function applyFilterMenu(colIndex, menu) {
      const checkboxes = menu.querySelectorAll('input[type="checkbox"]');
      const selectedValues = [];
      checkboxes.forEach(chk => {
        if (chk.checked) selectedValues.push(chk.value);
      });
      activeFilters[colIndex] = selectedValues;
      applyFilters();
      menu.remove();
      currentFilterMenu = null;
      document.removeEventListener('click', closeCurrentFilterMenu);
    }
    
    function clearFilterMenu(colIndex, menu) {
      activeFilters[colIndex] = [];
      applyFilters();
      menu.remove();
      currentFilterMenu = null;
      document.removeEventListener('click', closeCurrentFilterMenu);
    }
    
    function closeCurrentFilterMenu() {
      if (currentFilterMenu) {
        currentFilterMenu.remove();
        currentFilterMenu = null;
        document.removeEventListener('click', closeCurrentFilterMenu);
      }
    }
    
    function mergeSuiteCellsAdvanced() {
      const tbody = document.getElementById("detailsTable").tBodies[0];
      const allRows = Array.from(tbody.rows).filter(row => row.style.display !== "none");
      let i = 0;
      while (i < allRows.length) {
        const currentSuite = allRows[i].dataset.suite || "";
        let count = 1;
        let j = i + 1;
        while (j < allRows.length && (allRows[j].dataset.suite || "") === currentSuite) {
          count++;
          j++;
        }
        if (count > 1) {
          const firstRow = allRows[i];
          const suiteCell = firstRow.querySelector('.suite-cell');
          if (suiteCell) suiteCell.rowSpan = count;
          for (let k = i + 1; k < j; k++) {
            const cellToRemove = allRows[k].querySelector('.suite-cell');
            if (cellToRemove) cellToRemove.parentNode.removeChild(cellToRemove);
          }
        }
        i = j;
      }
    }
    
    function embedScreenshot(screenshotPath) {
      if (screenshotPath && screenshotPath.startsWith('data:')) return screenshotPath;
      return null;
    }
    
    // Updated Excel export function using concatenated string for style block
    function exportTableToExcel(tableID, filename = '') {
      var dataType = 'application/vnd.ms-excel';
      var style = '<style>' +
        'table { border-collapse: collapse; width: 100%; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Arial, sans-serif; }' +
        'table, th, td { border: 1px solid #E1E4E8; }' +
        'th, td { padding: 12px; text-align: center; word-wrap: break-word; white-space: normal; }' +
        'th { background-color: #2C3E50; color: #fff; font-weight: 600; }' +
        'td.passed { background-color: rgba(105, 210, 184, 0.2); color: #5BC4A8; font-weight: 600; }' +
        'td.failed { background-color: rgba(231, 76, 60, 0.2); color: #E74C3C; font-weight: 600; }' +
        'td.skipped { background-color: rgba(243, 156, 18, 0.2); color: #F39C12; font-weight: 600; }' +
        '</style>';
      
      let htmlTable = '<table><thead><tr><th>Timestamp (GMT)</th><th>Suite Name</th><th>Test Name</th><th>Status</th><th>Error</th></tr></thead><tbody>';
      const results = window.filteredResults;
      for (let i = 0; i < results.length; i++) {
        const test = results[i];
        let suiteCell = '';
        if (i === 0 || (results[i].suiteName !== results[i - 1].suiteName)) {
          let rowspan = 1;
          for (let j = i + 1; j < results.length; j++) {
            if (results[j].suiteName === test.suiteName) {
              rowspan++;
            } else {
              break;
            }
          }
          suiteCell = '<td rowspan="' + rowspan + '">' + (test.suiteName || '') + '</td>';
        }
        let statusCell = '';
        if (test.status === 'PASSED') {
          statusCell = '<td class="passed">' + (test.status || '') + '</td>';
        } else if (test.status === 'FAILED') {
          statusCell = '<td class="failed">' + (test.status || '') + '</td>';
        } else if (test.status === 'SKIPPED') {
          statusCell = '<td class="skipped">' + (test.status || '') + '</td>';
        } else {
          statusCell = '<td>' + (test.status || '') + '</td>';
        }
        
        htmlTable += '<tr>';
        htmlTable += '<td>' + (test.timestamp || '') + '</td>';
        htmlTable += suiteCell;
        htmlTable += '<td>' + (test.testName || '') + '</td>';
        htmlTable += statusCell;
        htmlTable += '<td>' + (test.errors ? test.errors.map(e => e.message).join('; ') : '') + '</td>';
        htmlTable += '</tr>';
      }
      htmlTable += '</tbody></table>';
      
      var htmlContent = '<html><head><meta charset="UTF-8">' + style + '</head><body>' + htmlTable + '</body></html>';
      
      var downloadLink = document.createElement("a");
      document.body.appendChild(downloadLink);
      filename = filename ? filename + '.xls' : 'report.xls';
      if (navigator.msSaveOrOpenBlob) {
        var blob = new Blob(['\ufeff', htmlContent], { type: dataType });
        navigator.msSaveOrOpenBlob(blob, filename);
      } else {
        downloadLink.href = 'data:' + dataType + ', ' + encodeURIComponent(htmlContent);
        downloadLink.download = filename;
        downloadLink.click();
      }
      document.body.removeChild(downloadLink);
    }
          
    function openModal(src) {
      const modal = document.getElementById("myModal");
      const modalImg = document.getElementById("modalImage");
      modal.style.display = "block";
      modalImg.src = src;
    }
    
    function closeModal() {
      document.getElementById("myModal").style.display = "none";
    }
    
    function toggleStack(element) {
      var stackTraceDiv = element.nextElementSibling;
      if (stackTraceDiv.style.display === "none") {
        stackTraceDiv.style.display = "block";
      } else {
        stackTraceDiv.style.display = "none";
      }
    }
    
    function openChartModal(type) {
      document.getElementById("chartModal").style.display = "block";
      const modalCanvas = document.getElementById("chartModalCanvas");
      const ctx = modalCanvas.getContext('2d');
      if (modalChartInstance) {
        modalChartInstance.destroy();
      }
      if (type === 'overall') {
        modalChartInstance = new Chart(ctx, {
          type: 'pie',
          data: {
            labels: ['Passed', 'Failed', 'Skipped'],
            datasets: [{
              data: [${summary.passed}, ${summary.failed}, ${summary.skipped}],
              backgroundColor: ['#69D2B8', '#E74C3C', '#F39C12']
            }]
          },
          options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
              datalabels: {
                color: '#fff',
                font: { weight: 'bold', size: 16 },
                formatter: function(value, context) {
                  let sum = context.chart.data.datasets[0].data.reduce((a, b) => a + b, 0);
                  let percentage = sum ? Math.round((value / sum) * 100) + '%' : '0%';
                  return percentage;
                }
              },
              title: { display: true, text: 'Overall Execution Status' },
              legend: { position: 'bottom' }
            }
          },
          plugins: [ChartDataLabels]
        });
      } else if (type === 'suite') {
        const suiteNames = Object.keys(window.suiteStats);
        const passPercentages = suiteNames.map(suite => {
          const stats = window.suiteStats[suite];
          return stats.total > 0 ? parseFloat((stats.passed / stats.total * 100).toFixed(2)) : 0;
        });
        const failPercentages = suiteNames.map(suite => {
          const stats = window.suiteStats[suite];
          return stats.total > 0 ? parseFloat((stats.failed / stats.total * 100).toFixed(2)) : 0;
        });
        const skippedPercentages = suiteNames.map(suite => {
          const stats = window.suiteStats[suite];
          const skipped = stats.total - stats.passed - stats.failed;
          return stats.total > 0 ? parseFloat((skipped / stats.total * 100).toFixed(2)) : 0;
        });
        modalChartInstance = new Chart(ctx, {
          type: 'bar',
          data: {
            labels: suiteNames.map(name => name.length > 10 ? name.slice(0,10) + '...' : name),
            datasets: [
              { label: 'Passed %', data: passPercentages, backgroundColor: '#69D2B8' },
              { label: 'Failed %', data: failPercentages, backgroundColor: '#E74C3C' },
              { label: 'Skipped %', data: skippedPercentages, backgroundColor: '#F39C12' }
            ]
          },
          options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
              title: { display: true, text: 'Suite Level Pass/Fail/Skip Percentage' },
              legend: { position: 'bottom' },
              tooltip: {
                callbacks: {
                  title: function(context) {
                    return suiteNames[context[0].dataIndex];
                  }
                }
              }
            },
            scales: {
              x: { stacked: true, ticks: { font: { size: 12 } } },
              y: { stacked: true, beginAtZero: true, max: 100, ticks: { callback: function(value) { return value + '%'; } } }
            }
          }
        });
      } else if (type === 'history') {
        if (!window.historyData || window.historyData.length === 0) return;
        const labels = window.historyData.map(record => record.timestamp);
        const totalTests = window.historyData.map(record => record.totalTests);
        const passed = window.historyData.map(record => record.passed);
        const failed = window.historyData.map(record => record.failed);
        modalChartInstance = new Chart(ctx, {
          type: 'line',
          data: {
            labels: labels,
            datasets: [
              { label: 'Total Tests', data: totalTests, borderColor: '#4A90E2', fill: false },
              { label: 'Passed', data: passed, borderColor: '#69D2B8', fill: false },
              { label: 'Failed', data: failed, borderColor: '#E74C3C', fill: false }
            ]
          },
          options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
              title: { display: true, text: 'Historical Test Execution Trends' },
              legend: { position: 'bottom' }
            }
          }
        });
      }
    }
    
    function closeChartModal() {
      document.getElementById("chartModal").style.display = "none";
    }
    
    function drawChart() {
      const canvas = document.getElementById('statusChart');
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (statusChartInstance) {
        statusChartInstance.destroy();
      }
      statusChartInstance = new Chart(ctx, {
        type: 'pie',
        data: {
          labels: ['Passed', 'Failed', 'Skipped'],
          datasets: [{
            data: [${summary.passed}, ${summary.failed}, ${summary.skipped}],
            backgroundColor: ['#69D2B8', '#E74C3C', '#F39C12']
          }]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          aspectRatio: 1,
          plugins: {
            datalabels: {
              color: '#fff',
              font: { weight: 'bold', size: 16 },
              formatter: function(value, context) {
                let sum = context.chart.data.datasets[0].data.reduce((a, b) => a + b, 0);
                let percentage = sum ? Math.round((value / sum) * 100) + '%' : '0%';
                return percentage;
              }
            },
            title: { display: true, text: 'Overall Execution Status' },
            legend: { position: 'bottom' }
          }
        },
        plugins: [ChartDataLabels]
      });
    }
    
    function drawSuiteChart() {
      const canvas = document.getElementById('suiteChart');
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (suiteChartInstance) {
        suiteChartInstance.destroy();
      }
      
      const MAX_SUITES_DISPLAYED = 10;
      const suiteNamesAll = Object.keys(window.suiteStats);
      let suiteNames = suiteNamesAll;
      let passPercentagesAll = suiteNamesAll.map(suite => {
        const stats = window.suiteStats[suite];
        return stats.total > 0 ? parseFloat((stats.passed / stats.total * 100).toFixed(2)) : 0;
      });
      let failPercentagesAll = suiteNamesAll.map(suite => {
        const stats = window.suiteStats[suite];
        return stats.total > 0 ? parseFloat((stats.failed / stats.total * 100).toFixed(2)) : 0;
      });
      let skippedPercentagesAll = suiteNamesAll.map(suite => {
        const stats = window.suiteStats[suite];
        const skipped = stats.total - stats.passed - stats.failed;
        return stats.total > 0 ? parseFloat((skipped / stats.total * 100).toFixed(2)) : 0;
      });
      
      if (suiteNamesAll.length > MAX_SUITES_DISPLAYED) {
          suiteNames = suiteNamesAll.slice(0, MAX_SUITES_DISPLAYED);
          passPercentagesAll = passPercentagesAll.slice(0, MAX_SUITES_DISPLAYED);
          failPercentagesAll = failPercentagesAll.slice(0, MAX_SUITES_DISPLAYED);
          skippedPercentagesAll = skippedPercentagesAll.slice(0, MAX_SUITES_DISPLAYED);
      }
      
      const maxLabelLength = 10;
      const truncatedNames = suiteNames.map(name => name.length > maxLabelLength ? name.slice(0, maxLabelLength) + '...' : name);
      const fontSize = suiteNames.length > 10 ? 10 : 12;
      
      suiteChartInstance = new Chart(ctx, {
        type: 'bar',
        data: {
          labels: truncatedNames,
          datasets: [
            { label: 'Passed %', data: passPercentagesAll, backgroundColor: '#69D2B8' },
            { label: 'Failed %', data: failPercentagesAll, backgroundColor: '#E74C3C' },
            { label: 'Skipped %', data: skippedPercentagesAll, backgroundColor: '#F39C12' }
          ]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          plugins: {
            title: { display: true, text: 'Suite Level Pass/Fail/Skip Percentage' },
            legend: { position: 'bottom' },
            tooltip: {
              callbacks: {
                title: function(context) {
                  return suiteNames[context[0].dataIndex];
                }
              }
            }
          },
          scales: {
            x: { stacked: true, ticks: { font: { size: fontSize } } },
            y: { stacked: true, beginAtZero: true, max: 100, ticks: { callback: function(value) { return value + '%'; } } }
          }
        }
      });
    }
    
    function drawHistoryChart() {
      if (!window.historyData || window.historyData.length === 0) return;
      const canvas = document.getElementById('historyChart');
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (historyChartInstance) {
        historyChartInstance.destroy();
      }
      const labels = window.historyData.map(record => record.timestamp);
      const totalTests = window.historyData.map(record => record.totalTests);
      const passed = window.historyData.map(record => record.passed);
      const failed = window.historyData.map(record => record.failed);
      historyChartInstance = new Chart(ctx, {
        type: 'line',
        data: {
          labels: labels,
          datasets: [
            { label: 'Total Tests', data: totalTests, borderColor: '#4A90E2', fill: false },
            { label: 'Passed', data: passed, borderColor: '#69D2B8', fill: false },
            { label: 'Failed', data: failed, borderColor: '#E74C3C', fill: false }
          ]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          scales: {
            x: { ticks: { display: false } }
          },
          plugins: {
            title: { display: true, text: 'Historical Test Execution Trends' },
            legend: { position: 'bottom' }
          }
        }
      });
    }
    
    function openTab(evt, tabName) {
      const tabcontent = document.getElementsByClassName("tabcontent");
      for (let i = 0; i < tabcontent.length; i++) {
        tabcontent[i].style.display = "none";
      }
      const tablinks = document.getElementsByClassName("tablinks");
      for (let i = 0; i < tablinks.length; i++) {
        tablinks[i].classList.remove("active");
      }
      document.getElementById(tabName).style.display = "block";
      if (evt && evt.currentTarget) {
        evt.currentTarget.classList.add("active");
      }
      if (tabName === 'Dashboard'){
        setTimeout(() => {
          drawChart();
          drawSuiteChart();
          if (window.historyData && window.historyData.length > 0) {
            document.getElementById("historyChartRow").style.display = "flex";
            drawHistoryChart();
          }
        }, 0);
      }
      mergeSuiteCellsAdvanced();
    }
    
    function showAllTestDetails() {
      clearFilters();
      openTab(null, 'TestDetails');
    }
    
    function filterByStatus(status) {
      document.getElementById("filterSuiteDetails").value = "";
      activeFilters = {};
      window.filteredResults = window.allTestResults.filter(test => test.status === status);
      renderTable(1);
      openTab(null, 'TestDetails');
    }
    
    function filterByErrorTests() {
      window.filteredResults = window.allTestResults.filter(test => test.errors && test.errors.length > 0);
      renderTable(1);
      openTab(null, 'TestDetails');
    }
    
    function filterByFailedSuites() {
      const failedSuites = new Set();
      window.allTestResults.forEach(test => {
        if (test.status === 'FAILED' && test.suiteName) {
          failedSuites.add(test.suiteName);
        }
      });
      window.filteredResults = window.allTestResults.filter(test => failedSuites.has(test.suiteName));
      renderTable(1);
      openTab(null, 'TestDetails');
    }
    
    function filterByPassedSuites() {
      const passedSuites = Object.keys(window.suiteStats).filter(suite => window.suiteStats[suite].failed === 0);
      window.filteredResults = window.allTestResults.filter(test => passedSuites.includes(test.suiteName));
      renderTable(1);
      openTab(null, 'TestDetails');
    }
    
    function escapeHtml(str) {
      if (!str) return '';
      return str
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#039;');
    }

    // Function to add resizer handles and enable column resizing
    function makeColumnsResizable(table) {
      const cols = table.querySelectorAll('th');
      cols.forEach(col => {
        // Ensure the th has relative positioning.
        col.style.position = 'relative';
        // Create the resizer div.
        const resizer = document.createElement('div');
        resizer.classList.add('resizer');
        col.appendChild(resizer);
        
        // Variables to store initial positions.
        let startX, startWidth;
        
        resizer.addEventListener('mousedown', function(e) {
          startX = e.pageX;
          startWidth = col.offsetWidth;
          document.addEventListener('mousemove', resizeColumn);
          document.addEventListener('mouseup', stopResize);
        });
        
        function resizeColumn(e) {
          const diffX = e.pageX - startX;
          col.style.width = (startWidth + diffX) + 'px';
        }
        
        function stopResize() {
          document.removeEventListener('mousemove', resizeColumn);
          document.removeEventListener('mouseup', stopResize);
        }
      });
    }
  </script>
</body>
</html>
    `;
    fs.writeFileSync(this.outputFilePath, htmlContent, 'utf8');
    console.log(`HTML report successfully written to ${this.outputFilePath}`);
  }

  calculateSummaryStats() {
    const total = this.testResults.length;
    const passed = this.testResults.filter(test => test.status === 'PASSED').length;
    const failed = this.testResults.filter(test => test.status === 'FAILED').length;
    const skipped = this.testResults.filter(test => test.status === 'SKIPPED').length;
    return { total, passed, failed, skipped };
  }

  /**
   * Converts a video file to a base64 data URL.
   * Returns null if the file cannot be read.
   */
  embedVideo(videoPath) {
    try {
      if (fs.existsSync(videoPath)) {
        const ext = path.extname(videoPath).toLowerCase();
        const mimeType = ext === '.webm' ? 'video/webm' : 'video/mp4';
        const videoData = fs.readFileSync(videoPath);
        return `data:${mimeType};base64,${videoData.toString('base64')}`;
      }
      return null;
    } catch (e) {
      return null;
    }
  }

  embedScreenshot(screenshotPath) {
    try {
      if (fs.existsSync(screenshotPath)) {
        const ext = path.extname(screenshotPath).toLowerCase();
        let mimeType = 'image/png';
        if (ext === '.jpg' || ext === '.jpeg') {
          mimeType = 'image/jpeg';
        } else if (ext === '.gif') {
          mimeType = 'image/gif';
        }
        const imageData = fs.readFileSync(screenshotPath);
        const base64Image = imageData.toString('base64');
        return `data:${mimeType};base64,${base64Image}`;
      }
      return null;
    } catch (e) {
      return null;
    }
  }
}

module.exports = HTMLReportGenerator;