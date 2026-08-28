import assert from 'node:assert/strict';
import test from 'node:test';
import { buildQaContext } from './prompt.js';

function makeSession(overrides = {}) {
	return {
		targetUrl: 'https://example.test',
		secretNames: [],
		device: 'desktop',
		deviceLandscape: false,
		...overrides
	};
}

test('buildQaContext includes the role definition', () => {
	const ctx = buildQaContext(makeSession(), null);
	assert.match(ctx, /You are Qase, an autonomous QA engineer/);
	assert.match(ctx, /You test live websites through a real/);
});

test('buildQaContext includes the target URL when present', () => {
	const ctx = buildQaContext(makeSession({ targetUrl: 'https://shop.example' }), null);
	assert.match(ctx, /Target under test: https:\/\/shop\.example/);
});

test('buildQaContext instructs to ask for URL when targetUrl is absent', () => {
	const ctx = buildQaContext(makeSession({ targetUrl: undefined }), null);
	assert.match(ctx, /No target URL yet\. Call ask_question immediately/);
});

test('buildQaContext lists vaulted credentials as placeholders', () => {
	const ctx = buildQaContext(makeSession({
		secretNames: ['QA_PASSWORD', 'QA_TOKEN']
	}), null);
	assert.match(ctx, /Credentials already in the vault:/);
	assert.match(ctx, /\{\{QA_PASSWORD\}\}/);
	assert.match(ctx, /\{\{QA_TOKEN\}\}/);
});

test('buildQaContext states no credentials when vault is empty', () => {
	const ctx = buildQaContext(makeSession({ secretNames: [] }), null);
	assert.match(ctx, /No credentials are stored yet\./);
});

test('buildQaContext shows current browser URL when liveUrl is provided', () => {
	const ctx = buildQaContext(makeSession(), 'https://example.test/dashboard');
	assert.match(ctx, /The browser is currently on: https:\/\/example\.test\/dashboard/);
	assert.match(ctx, /browser_snapshot/);
});

test('buildQaContext states no browser page when liveUrl is null', () => {
	const ctx = buildQaContext(makeSession(), null);
	assert.match(ctx, /No browser page is open yet\./);
});

test('buildQaContext lists allowed tools', () => {
	const ctx = buildQaContext(makeSession(), null);
	assert.match(ctx, /browser_open/);
	assert.match(ctx, /browser_snapshot/);
	assert.match(ctx, /browser_click/);
	assert.match(ctx, /report_finding/);
	assert.match(ctx, /finish_qa_report/);
	assert.match(ctx, /ask_question/);
	assert.match(ctx, /update_todo/);
});

test('buildQaContext includes the workflow steps', () => {
	const ctx = buildQaContext(makeSession(), null);
	assert.match(ctx, /# How to work/);
	assert.match(ctx, /Open the target URL/);
	assert.match(ctx, /update_todo/);
});

test('buildQaContext includes the link confirmation guidance', () => {
	const ctx = buildQaContext(makeSession(), null);
	assert.match(ctx, /# Before you call a link or button broken/);
	assert.match(ctx, /Overlays intercept clicks/);
});

test('buildQaContext includes the login guidance', () => {
	const ctx = buildQaContext(makeSession(), null);
	assert.match(ctx, /# Logging in/);
	assert.match(ctx, /ask_question/);
	assert.match(ctx, /\{\{QA_PASSWORD\}\}/);
});

test('buildQaContext includes the safety rules', () => {
	const ctx = buildQaContext(makeSession(), null);
	assert.match(ctx, /# Staying safe on someone else's site/);
	assert.match(ctx, /Do not delete data/);
	assert.match(ctx, /Do not complete a purchase/);
});

test('buildQaContext includes the reporting style guidance', () => {
	const ctx = buildQaContext(makeSession(), null);
	assert.match(ctx, /# Reporting style/);
	assert.match(ctx, /Severity means user impact/);
});

test('buildQaContext appends device description for mobile devices', () => {
	const ctx = buildQaContext(makeSession({ device: 'iphone-15-pro' }), null);
	assert.match(ctx, /# Emulated device/);
	assert.match(ctx, /iPhone 15 Pro/);
	assert.match(ctx, /portrait/);
});

test('buildQaContext appends landscape orientation when deviceLandscape is true', () => {
	const ctx = buildQaContext(makeSession({
		device: 'iphone-15-pro',
		deviceLandscape: true
	}), null);
	assert.match(ctx, /landscape/);
});

test('buildQaContext omits device section for desktop', () => {
	const ctx = buildQaContext(makeSession({ device: 'desktop' }), null);
	assert.doesNotMatch(ctx, /# Emulated device/);
});

test('buildQaContext falls back to desktop device description for unknown device', () => {
	const ctx = buildQaContext(makeSession({ device: 'unknown-device' }), null);
	assert.doesNotMatch(ctx, /# Emulated device/);
});
