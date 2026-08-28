import assert from 'node:assert/strict';
import test from 'node:test';
import { buildReportMarkdown } from './report.js';

function makeSession(overrides = {}) {
	return {
		targetUrl: 'https://example.test',
		title: 'Test run',
		createdAt: new Date('2025-01-15T10:00:00Z').getTime(),
		findings: [],
		todos: [],
		...overrides
	};
}

test('buildReportMarkdown renders header with target URL and verdict', () => {
	const md = buildReportMarkdown(makeSession({
		report: { verdict: 'pass', summary: 'All good.' }
	}));
	assert.match(md, /# QA report — https:\/\/example\.test/);
	assert.match(md, /\*\*Verdict:\*\* Pass/);
	assert.match(md, /\*\*Findings:\*\* 0/);
});

test('buildReportMarkdown falls back to title when targetUrl is absent', () => {
	const md = buildReportMarkdown({
		title: 'Fallback title',
		createdAt: Date.now(),
		findings: [],
		todos: []
	});
	assert.match(md, /# QA report — Fallback title/);
});

test('buildReportMarkdown shows "Run not finished" when no report exists', () => {
	const md = buildReportMarkdown(makeSession());
	assert.match(md, /\*\*Verdict:\*\* Run not finished/);
});

test('buildReportMarkdown renders known verdict labels', () => {
	for (const [verdict, label] of [
		['pass', 'Pass'],
		['pass_with_issues', 'Pass with issues'],
		['fail', 'Fail'],
		['blocked', 'Blocked']
	]) {
		const md = buildReportMarkdown(makeSession({ report: { verdict, summary: 'S' } }));
		assert.match(md, new RegExp(`\\*\\*Verdict:\\*\\* ${label}`));
	}
});

test('buildReportMarkdown renders raw verdict for unknown values', () => {
	const md = buildReportMarkdown(makeSession({ report: { verdict: 'custom_verdict', summary: 'S' } }));
	assert.match(md, /\*\*Verdict:\*\* custom_verdict/);
});

test('buildReportMarkdown includes summary when present', () => {
	const md = buildReportMarkdown(makeSession({
		report: { verdict: 'pass', summary: 'Site is healthy.' }
	}));
	assert.match(md, /## Summary[\s\S]*Site is healthy\./);
});

test('buildReportMarkdown renders test plan with status marks', () => {
	const md = buildReportMarkdown(makeSession({
		todos: [
			{ text: 'Check login', status: 'completed' },
			{ text: 'Check search', status: 'in_progress' },
			{ text: 'Check settings', status: 'pending' }
		]
	}));
	assert.match(md, /- \[x\] Check login/);
	assert.match(md, /- \[\/\] Check search/);
	assert.match(md, /- \[ \] Check settings/);
});

test('buildReportMarkdown omits test plan section when todos is empty', () => {
	const md = buildReportMarkdown(makeSession());
	assert.doesNotMatch(md, /## Test plan/);
});

test('buildReportMarkdown renders covered and not covered sections', () => {
	const md = buildReportMarkdown(makeSession({
		report: {
			verdict: 'pass',
			summary: 'S',
			covered: ['Login flow', 'Search'],
			notCovered: ['Checkout — requires payment']
		}
	}));
	assert.match(md, /## Covered[\s\S]*- Login flow[\s\S]*- Search/);
	assert.match(md, /## Not covered[\s\S]*- Checkout — requires payment/);
});

test('buildReportMarkdown sorts findings by severity', () => {
	const md = buildReportMarkdown(makeSession({
		findings: [
			{ title: 'Low issue', severity: 'low', category: 'polish', expected: 'E', actual: 'A' },
			{ title: 'Critical issue', severity: 'critical', category: 'auth', expected: 'E', actual: 'A' },
			{ title: 'High issue', severity: 'high', category: 'forms', expected: 'E', actual: 'A' }
		]
	}));
	const criticalPos = md.indexOf('Critical issue');
	const highPos = md.indexOf('High issue');
	const lowPos = md.indexOf('Low issue');
	assert.ok(criticalPos < highPos, 'critical should come before high');
	assert.ok(highPos < lowPos, 'high should come before low');
});

test('buildReportMarkdown renders finding details with steps and evidence', () => {
	const md = buildReportMarkdown(makeSession({
		findings: [{
			title: 'Login 500',
			severity: 'critical',
			category: 'authentication',
			url: 'https://example.test/login',
			steps: ['Open login', 'Submit empty form'],
			expected: 'Validation error',
			actual: '500 error',
			evidence: 'TypeError in console'
		}]
	}));
	assert.match(md, /### 1\. Login 500/);
	assert.match(md, /\*\*Severity:\*\* critical/);
	assert.match(md, /\*\*Area:\*\* authentication/);
	assert.match(md, /\*\*URL:\*\* https:\/\/example\.test\/login/);
	assert.match(md, /1\. Open login/);
	assert.match(md, /2\. Submit empty form/);
	assert.match(md, /\*\*Expected:\*\* Validation error/);
	assert.match(md, /\*\*Actual:\*\* 500 error/);
	assert.match(md, /```[\s\S]*TypeError in console[\s\S]*```/);
});

test('buildReportMarkdown omits URL line when finding has no url', () => {
	const md = buildReportMarkdown(makeSession({
		findings: [{ title: 'No URL', severity: 'low', category: 'x', expected: 'E', actual: 'A' }]
	}));
	assert.doesNotMatch(md, /\*\*URL:\*\*/);
});

test('buildReportMarkdown omits steps when finding has none', () => {
	const md = buildReportMarkdown(makeSession({
		findings: [{ title: 'No steps', severity: 'low', category: 'x', expected: 'E', actual: 'A' }]
	}));
	assert.doesNotMatch(md, /Steps to reproduce/);
});

test('buildReportMarkdown omits evidence when finding has none', () => {
	const md = buildReportMarkdown(makeSession({
		findings: [{ title: 'No evidence', severity: 'low', category: 'x', expected: 'E', actual: 'A' }]
	}));
	assert.doesNotMatch(md, /## Evidence|```/);
});

test('buildReportMarkdown shows "None recorded" when there are no findings', () => {
	const md = buildReportMarkdown(makeSession());
	assert.match(md, /## Findings[\s\S]*None recorded\./);
});

test('buildReportMarkdown includes recommendations when present', () => {
	const md = buildReportMarkdown(makeSession({
		report: { verdict: 'pass', summary: 'S', recommendations: ['Fix login', 'Add tests'] }
	}));
	assert.match(md, /## Recommendations[\s\S]*- Fix login[\s\S]*- Add tests/);
});
