// Test CommonJS require
const { CypressJSONReporter, HTMLReportGenerator } = require('./dist/cjs/index.js');

console.log('Require successful.');
console.log('CypressJSONReporter:', typeof CypressJSONReporter);
console.log('HTMLReportGenerator:', typeof HTMLReportGenerator);
console.log('✅ CommonJS require works!');