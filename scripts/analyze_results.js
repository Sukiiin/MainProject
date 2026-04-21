/**
 * Analyze route evaluation CSV exported from the app.
 *
 * Usage:
 *   node scripts/analyze_results.js <path-to-csv>
 */

const fs = require('fs');
const path = require('path');

const filePath = process.argv[2];

if (!filePath) {
  console.error('Usage: node scripts/analyze_results.js <path-to-csv>');
  process.exit(1);
}

const raw = fs.readFileSync(path.resolve(filePath), 'utf-8');
const lines = raw.trim().split('\n');

if (lines.length < 2) {
  console.error('CSV file is empty or has no data rows.');
  process.exit(1);
}

const headers = lines[0].split(',');
const col = (name) => headers.indexOf(name);

const rows = lines.slice(1).map((line) => {
  const cols = line.split(',');
  return {
    currentTravelTime: parseFloat(cols[col('currentTravelTime')]) || 0,
    currentDelay: parseFloat(cols[col('currentDelay')]) || 0,
    predictedDelay: cols[col('predictedDelay')] !== '' ? parseFloat(cols[col('predictedDelay')]) : null,
    finalScore: parseFloat(cols[col('finalScore')]) || 0,
    isSelected: cols[col('isSelected')] === 'true',
  };
});

const total = rows.length;
const selected = rows.filter((r) => r.isSelected);
const withPrediction = rows.filter((r) => r.predictedDelay !== null);

const avgTravelTime = rows.reduce((s, r) => s + r.currentTravelTime, 0) / total;
const avgDelay = rows.reduce((s, r) => s + r.currentDelay, 0) / total;

const avgPredictedDelay = withPrediction.length > 0
  ? withPrediction.reduce((s, r) => s + r.predictedDelay, 0) / withPrediction.length
  : null;

// Count how many times the selected route had a lower delay than the average
const avgDelayAll = avgDelay;
const selectedLowerDelay = selected.filter((r) => r.currentDelay < avgDelayAll).length;

const improvement = avgDelay > 0 && avgPredictedDelay !== null
  ? ((avgDelay - avgPredictedDelay) / avgDelay) * 100
  : null;

console.log('=== Route Evaluation Summary ===\n');
console.log(`Total entries:              ${total}`);
console.log(`Selected routes:            ${selected.length}`);
console.log(`Entries with prediction:    ${withPrediction.length}`);
console.log('');
console.log(`Avg travel time:            ${avgTravelTime.toFixed(1)}s`);
console.log(`Avg current delay:          ${avgDelay.toFixed(1)}s`);
console.log(`Avg predicted delay:        ${avgPredictedDelay !== null ? avgPredictedDelay.toFixed(1) + 's' : 'N/A'}`);
console.log('');
console.log(`Selected with lower delay:  ${selectedLowerDelay}/${selected.length}`);
console.log(`% improvement (approx):     ${improvement !== null ? improvement.toFixed(1) + '%' : 'N/A'}`);
