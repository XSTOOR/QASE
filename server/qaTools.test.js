import assert from 'node:assert/strict';
import test from 'node:test';
import { createQaTools } from './qaTools.js';
import { storeSecrets, clearSecrets } from './secrets.js';

const SESSION_ID = 'test-session-qa-tools';

function makeSession(overrides = {}) {
	return {
		id: SESSION_ID,
		targetUrl: 'https://example.test',
		findings: [],
		todos: [],
		...overrides
	};
}

function makeRunStore() {
	const commits = [];
	return {
		commits,
		async commit(session, type, payload) { commits.push({ type, payload }); }
	};
}

test('createQaTools returns report_finding and finish_qa_report tools', () => {
	const [reportFinding, finishReport] = createQaTools(makeSession(), makeRunStore());
	assert.equal(reportFinding.name, 'report_finding');
	assert.equal(reportFinding.category, 'qa');
	assert.equal(finishReport.name, 'finish_qa_report');
	assert.equal(finishReport.category, 'qa');
});

test('report_finding requires a title', async () => {
	const session = makeSession();
	const [reportFinding] = createQaTools(session, makeRunStore());
	const result = await reportFinding.run({ title: '', severity: 'high', expected: 'E', actual: 'A' });
	assert.equal(result.success, false);
	assert.match(result.error, /requires a title/);
	assert.equal(session.findings.length, 0);
});

test('report_finding records a valid finding and commits it', async () => {
	const session = makeSession();
	const runStore = makeRunStore();
	const [reportFinding] = createQaTools(session, runStore);
	const result = await reportFinding.run({
		title: 'Login returns 500',
		severity: 'critical',
		category: 'authentication',
		url: 'https://example.test/login',
		steps: ['Open login', 'Submit empty form'],
		expected: 'Validation error',
		actual: '500 error',
		evidence: 'TypeError in console'
	});
	assert.equal(result.success, true);
	assert.ok(result.finding_id);
	assert.match(result.recorded, /CRITICAL: Login returns 500/);
	assert.equal(result.total_findings, 1);
	assert.equal(session.findings.length, 1);
	assert.equal(session.findings[0].severity, 'critical');
	assert.equal(runStore.commits[0].type, 'finding');
});

test('report_finding defaults unknown severity to medium', async () => {
	const session = makeSession();
	const [reportFinding] = createQaTools(session, makeRunStore());
	const result = await reportFinding.run({ title: 'T', severity: 'blocker', expected: 'E', actual: 'A' });
	assert.equal(result.success, true);
	assert.equal(session.findings[0].severity, 'medium');
});

test('report_finding defaults category to general when absent', async () => {
	const session = makeSession();
	const [reportFinding] = createQaTools(session, makeRunStore());
	await reportFinding.run({ title: 'T', severity: 'low', expected: 'E', actual: 'A' });
	assert.equal(session.findings[0].category, 'general');
});

test('report_finding falls back to session.targetUrl when url is absent', async () => {
	const session = makeSession();
	const [reportFinding] = createQaTools(session, makeRunStore());
	await reportFinding.run({ title: 'T', severity: 'low', expected: 'E', actual: 'A' });
	assert.equal(session.findings[0].url, 'https://example.test');
});

test('report_finding trims and bounds text fields', async () => {
	const session = makeSession();
	const [reportFinding] = createQaTools(session, makeRunStore());
	await reportFinding.run({
		title: '  Padded  ',
		severity: 'low',
		expected: '  expected  ',
		actual: '  actual  ',
		evidence: '  ev  '
	});
	assert.equal(session.findings[0].title, 'Padded');
	assert.equal(session.findings[0].expected, 'expected');
	assert.equal(session.findings[0].actual, 'actual');
	assert.equal(session.findings[0].evidence, 'ev');
});

test('report_finding sets evidence to undefined when not provided', async () => {
	const session = makeSession();
	const [reportFinding] = createQaTools(session, makeRunStore());
	await reportFinding.run({ title: 'T', severity: 'low', expected: 'E', actual: 'A' });
	assert.equal(session.findings[0].evidence, undefined);
});

test('report_finding filters empty steps from the list', async () => {
	const session = makeSession();
	const [reportFinding] = createQaTools(session, makeRunStore());
	await reportFinding.run({
		title: 'T',
		severity: 'low',
		expected: 'E',
		actual: 'A',
		steps: ['Valid', '   ', '']
	});
	assert.deepEqual(session.findings[0].steps, ['Valid']);
});

test('report_finding redacts secrets from the finding', async () => {
	storeSecrets(SESSION_ID, { QA_PASSWORD: 'leaked-secret-value' });
	const session = makeSession();
	const [reportFinding] = createQaTools(session, makeRunStore());
	await reportFinding.run({
		title: 'leaked-secret-value in title',
		severity: 'low',
		expected: 'leaked-secret-value',
		actual: 'A'
	});
	assert.equal(session.findings[0].title, '•••••••• in title');
	assert.equal(session.findings[0].expected, '••••••••');
	clearSecrets(SESSION_ID);
});

test('finish_qa_report rejects when plan items are incomplete', async () => {
	const session = makeSession({
		todos: [
			{ text: 'Check login', status: 'pending' },
			{ text: 'Check search', status: 'in_progress' }
		]
	});
	const [_, finishReport] = createQaTools(session, makeRunStore());
	const result = await finishReport.run({ verdict: 'pass', summary: 'Done' });
	assert.equal(result.success, false);
	assert.match(result.error, /cannot be called until every plan item is completed/);
	assert.equal(result.remaining_count, 2);
	assert.equal(result.remaining_plan_items.length, 2);
});

test('finish_qa_report allows force to bypass incomplete plan', async () => {
	const session = makeSession({
		todos: [{ text: 'Check login', status: 'pending' }]
	});
	const runStore = makeRunStore();
	const [_, finishReport] = createQaTools(session, runStore);
	const result = await finishReport.run({ verdict: 'pass', summary: 'Forced', force: true });
	assert.equal(result.success, true);
	assert.equal(result.published, true);
	assert.equal(runStore.commits[0].type, 'report');
});

test('finish_qa_report upgrades pass to pass_with_issues when findings exist', async () => {
	const session = makeSession({
		findings: [{ id: 'f1', severity: 'low', title: 'Minor' }]
	});
	const [_, finishReport] = createQaTools(session, makeRunStore());
	const result = await finishReport.run({ verdict: 'pass', summary: 'S' });
	assert.equal(result.success, true);
	assert.equal(result.verdict, 'pass_with_issues');
});

test('finish_qa_report upgrades pass_with_issues to fail on critical or high findings', async () => {
	const session = makeSession({
		findings: [{ id: 'f1', severity: 'high', title: 'Bad' }]
	});
	const [_, finishReport] = createQaTools(session, makeRunStore());
	const result = await finishReport.run({ verdict: 'pass_with_issues', summary: 'S' });
	assert.equal(result.success, true);
	assert.equal(result.verdict, 'fail');
});

test('finish_qa_report keeps fail verdict when critical findings exist', async () => {
	const session = makeSession({
		findings: [{ id: 'f1', severity: 'critical', title: 'Worst' }]
	});
	const [_, finishReport] = createQaTools(session, makeRunStore());
	const result = await finishReport.run({ verdict: 'fail', summary: 'S' });
	assert.equal(result.verdict, 'fail');
});

test('finish_qa_report computes bySeverity counts', async () => {
	const session = makeSession({
		findings: [
			{ id: 'f1', severity: 'critical', title: 'A' },
			{ id: 'f2', severity: 'critical', title: 'B' },
			{ id: 'f3', severity: 'low', title: 'C' }
		]
	});
	const [_, finishReport] = createQaTools(session, makeRunStore());
	const result = await finishReport.run({ verdict: 'fail', summary: 'S' });
	assert.equal(session.report.bySeverity.critical, 2);
	assert.equal(session.report.bySeverity.low, 1);
	assert.equal(session.report.bySeverity.medium, 0);
	assert.equal(result.findings, 3);
});

test('finish_qa_report defaults verdict to pass_with_issues when absent', async () => {
	const session = makeSession();
	const [_, finishReport] = createQaTools(session, makeRunStore());
	const result = await finishReport.run({ summary: 'S' });
	assert.equal(result.verdict, 'pass_with_issues');
});

test('finish_qa_report records covered, notCovered, and recommendations', async () => {
	const session = makeSession();
	const [_, finishReport] = createQaTools(session, makeRunStore());
	await finishReport.run({
		verdict: 'pass',
		summary: 'S',
		covered: ['Login', 'Search'],
		not_covered: ['Checkout'],
		recommendations: ['Fix login']
	});
	assert.deepEqual(session.report.covered, ['Login', 'Search']);
	assert.deepEqual(session.report.notCovered, ['Checkout']);
	assert.deepEqual(session.report.recommendations, ['Fix login']);
});

test('finish_qa_report handles empty todos array', async () => {
	const session = makeSession({ todos: [] });
	const [_, finishReport] = createQaTools(session, makeRunStore());
	const result = await finishReport.run({ verdict: 'pass', summary: 'S' });
	assert.equal(result.success, true);
});

test('finish_qa_report handles undefined todos', async () => {
	const session = makeSession({ todos: undefined });
	const [_, finishReport] = createQaTools(session, makeRunStore());
	const result = await finishReport.run({ verdict: 'pass', summary: 'S' });
	assert.equal(result.success, true);
});

test('finish_qa_report treats completed-only todos as ready', async () => {
	const session = makeSession({
		todos: [{ text: 'Done', status: 'completed' }]
	});
	const [_, finishReport] = createQaTools(session, makeRunStore());
	const result = await finishReport.run({ verdict: 'pass', summary: 'S' });
	assert.equal(result.success, true);
});

test('finish_qa_report ignores todo items without text', async () => {
	const session = makeSession({
		todos: [{ status: 'pending' }, { text: 'Real item', status: 'completed' }]
	});
	const [_, finishReport] = createQaTools(session, makeRunStore());
	const result = await finishReport.run({ verdict: 'pass', summary: 'S' });
	assert.equal(result.success, true);
});
