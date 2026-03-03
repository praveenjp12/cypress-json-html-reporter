// Test ESM import
import { CypressJSONReporter, HTMLReportGenerator } from './dist/esm/index.js';

console.log('ESM import successful.');
console.log('CypressJSONReporter:', typeof CypressJSONReporter);
console.log('HTMLReportGenerator:', typeof HTMLReportGenerator);
console.log('✅ ESM import works!');