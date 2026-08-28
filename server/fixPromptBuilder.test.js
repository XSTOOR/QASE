import assert from 'node:assert/strict';
import test from 'node:test';
import { buildFindingFixPrompt, buildAllFixPromptsMarkdown } from './fixPromptBuilder.js';

test('buildFindingFixPrompt returns empty string for non-object input', () => {
	assert.equal(buildFindingFixPrompt(null), '');
	assert.equal(buildFindingFixPrompt(undefined), '');
	assert.equal(buildFindingFixPrompt('string'), '');
	assert.equal(buildFindingFixPrompt(42), '');
});

test('buildFindingFixPrompt uses defaults for missing fields', () => {
	const prompt = buildFindingFixPrompt({});
	assert.match(prompt, /\[MEDIUM\]/);
	assert.match(prompt, /Untitled defect/);
	assert.match(prompt, /\(target URL not recorded\)/);
	assert.match(prompt, /Area: general/);
	assert.match(prompt, /\(not stated\)/);
	assert.match(prompt, /\(no explicit steps recorded/);
});

test('buildFindingFixPrompt normalises unknown severity to medium', () => {
	const prompt = buildFindingFixPrompt({ severity: 'blocker', title: 'X' });
	assert.match(prompt, /\[MEDIUM\]/);
});

test('buildFindingFixPrompt preserves known severities', () => {
	for (const severity of ['critical', 'high', 'medium', 'low', 'info']) {
		const prompt = buildFindingFixPrompt({ severity, title: 'T' });
		assert.match(prompt, new RegExp(`\\[${severity.toUpperCase()}\\]`));
	}
});

test('buildFindingFixPrompt trims whitespace from text fields', () => {
	const prompt = buildFindingFixPrompt({
		title: '  Padded title  ',
		category: '  forms  ',
		expected: '  should work  ',
		actual: '  broke  '
	});
	assert.match(prompt, /Padded title/);
	assert.match(prompt, /Area: forms/);
	assert.match(prompt, /Expected: should work/);
	assert.match(prompt, /Actual:\s+broke/);
});

test('buildFindingFixPrompt prefers finding.url over targetUrl', () => {
	const prompt = buildFindingFixPrompt(
		{ url: 'https://page.example/here' },
		{ targetUrl: 'https://target.example' }
	);
	assert.match(prompt, /https:\/\/page\.example\/here/);
	assert.doesNotMatch(prompt, /https:\/\/target\.example/);
});

test('buildFindingFixPrompt falls back to targetUrl when finding.url is absent', () => {
	const prompt = buildFindingFixPrompt({}, { targetUrl: 'https://target.example' });
	assert.match(prompt, /https:\/\/target\.example/);
});

test('buildFindingFixPrompt numbers reproduction steps', () => {
	const prompt = buildFindingFixPrompt({
		steps: ['Open the page', 'Click submit', 'Observe error']
	});
	assert.match(prompt, /1\. Open the page/);
	assert.match(prompt, /2\. Click submit/);
	assert.match(prompt, /3\. Observe error/);
});

test('buildFindingFixPrompt filters empty steps', () => {
	const prompt = buildFindingFixPrompt({
		steps: ['Valid step', '   ', '']
	});
	assert.match(prompt, /1\. Valid step/);
	// The reproduction section should contain only one numbered step.
	const reproSection = prompt.split('## Reproduction')[1].split('##')[0];
	assert.match(reproSection, /1\. Valid step/);
	assert.doesNotMatch(reproSection, /2\. /);
});

test('buildFindingFixPrompt includes evidence when present', () => {
	const prompt = buildFindingFixPrompt({ evidence: 'Console error: TypeError' });
	assert.match(prompt, /Evidence captured during the run:/);
	assert.match(prompt, /Console error: TypeError/);
});

test('buildFindingFixPrompt omits evidence section when absent', () => {
	const prompt = buildFindingFixPrompt({});
	assert.doesNotMatch(prompt, /Evidence captured during the run:/);
});

test('buildFindingFixPrompt labels mode as SQA assessment', () => {
	const prompt = buildFindingFixPrompt({ title: 'T' }, { mode: 'sqa' });
	assert.match(prompt, /SQA assessment/);
});

test('buildFindingFixPrompt labels mode as Founder review', () => {
	const prompt = buildFindingFixPrompt({ title: 'T' }, { mode: 'founder' });
	assert.match(prompt, /Founder review/);
});

test('buildFindingFixPrompt labels default mode as QA run', () => {
	const prompt = buildFindingFixPrompt({ title: 'T' });
	assert.match(prompt, /QA run/);
});

test('buildFindingFixPrompt includes the coding-agent instructions', () => {
	const prompt = buildFindingFixPrompt({ title: 'T' });
	assert.match(prompt, /## What I need from you/);
	assert.match(prompt, /## Constraints/);
	assert.match(prompt, /Reply with:/);
});

test('buildAllFixPromptsMarkdown returns empty string for no findings', () => {
	assert.equal(buildAllFixPromptsMarkdown({ findings: [] }), '');
	assert.equal(buildAllFixPromptsMarkdown({}), '');
	assert.equal(buildAllFixPromptsMarkdown(null), '');
});

test('buildAllFixPromptsMarkdown sorts findings by severity', () => {
	const markdown = buildAllFixPromptsMarkdown({
		id: 'run-1',
		mode: 'qa',
		targetUrl: 'https://example.test',
		findings: [
			{ id: 'f1', severity: 'low', title: 'Low issue' },
			{ id: 'f2', severity: 'critical', title: 'Critical issue' },
			{ id: 'f3', severity: 'high', title: 'High issue' }
		]
	});
	const criticalPos = markdown.indexOf('Critical issue');
	const highPos = markdown.indexOf('High issue');
	const lowPos = markdown.indexOf('Low issue');
	assert.ok(criticalPos < highPos, 'critical should come before high');
	assert.ok(highPos < lowPos, 'high should come before low');
});

test('buildAllFixPromptsMarkdown includes header with count and run metadata', () => {
	const markdown = buildAllFixPromptsMarkdown({
		id: 'run-42',
		mode: 'sqa',
		targetUrl: 'https://example.test',
		findings: [{ id: 'f1', severity: 'high', title: 'Single' }]
	});
	assert.match(markdown, /# Fix prompts — 1 finding\b/);
	assert.match(markdown, /Run ID: run-42/);
	assert.match(markdown, /Source: Qase SQA run against https:\/\/example\.test/);
	assert.match(markdown, /Generated: \d{4}-\d{2}-\d{2}T/);
});

test('buildAllFixPromptsMarkdown pluralises header for multiple findings', () => {
	const markdown = buildAllFixPromptsMarkdown({
		id: 'run-1',
		findings: [
			{ id: 'f1', severity: 'low', title: 'A' },
			{ id: 'f2', severity: 'low', title: 'B' }
		]
	});
	assert.match(markdown, /# Fix prompts — 2 findings/);
});

test('buildAllFixPromptsMarkdown numbers each finding section', () => {
	const markdown = buildAllFixPromptsMarkdown({
		id: 'run-1',
		findings: [
			{ id: 'f1', severity: 'critical', title: 'First' },
			{ id: 'f2', severity: 'low', title: 'Second' }
		]
	});
	assert.match(markdown, /## 1\. \[CRITICAL\] First/);
	assert.match(markdown, /## 2\. \[LOW\] Second/);
});

test('buildAllFixPromptsMarkdown labels founder mode in header', () => {
	const markdown = buildAllFixPromptsMarkdown({
		id: 'run-1',
		mode: 'founder',
		findings: [{ id: 'f1', severity: 'medium', title: 'X' }]
	});
	assert.match(markdown, /Qase Founder run/);
});
