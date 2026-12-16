const runOutcomeFields = {
    passed: 'passed',
    failed: 'failed',
    skipped: 'skipped',
    error: 'errors'
};

const runOutcomes = Object.keys(runOutcomeFields);
const caseOutcomes = [...runOutcomes, 'unknown'];

function parseOutcomes(value, allowed) {
    if (typeof value !== 'string') return null;
    const outcomes = value.split(',');
    if (!outcomes.every(outcome => allowed.includes(outcome))) return null;
    return [...new Set(outcomes)];
}

function runOutcomeClauses(outcomes) {
    return outcomes.map(outcome => ({ [runOutcomeFields[outcome]]: { $gt: 0 } }));
}

module.exports = { runOutcomes, caseOutcomes, parseOutcomes, runOutcomeClauses };
