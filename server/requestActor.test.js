import assert from 'node:assert/strict';
import test from 'node:test';
import { runWithRequestActor, currentRequestActor } from './requestActor.js';

test('currentRequestActor returns undefined outside a request context', () => {
	assert.equal(currentRequestActor(), undefined);
});

test('runWithRequestActor exposes actorUserId within the callback', () => {
	runWithRequestActor({ actorUserId: 'user-123' }, () => {
		assert.equal(currentRequestActor()?.actorUserId, 'user-123');
		assert.equal(currentRequestActor()?.requestId, undefined);
	});
});

test('runWithRequestActor exposes requestId within the callback', () => {
	runWithRequestActor({ requestId: 'req-456' }, () => {
		assert.equal(currentRequestActor()?.requestId, 'req-456');
		assert.equal(currentRequestActor()?.actorUserId, undefined);
	});
});

test('runWithRequestActor exposes both actorUserId and requestId', () => {
	runWithRequestActor({ actorUserId: 'user-1', requestId: 'req-1' }, () => {
		assert.equal(currentRequestActor()?.actorUserId, 'user-1');
		assert.equal(currentRequestActor()?.requestId, 'req-1');
	});
});

test('runWithRequestActor returns the callback result', () => {
	const result = runWithRequestActor({ actorUserId: 'u' }, () => 'done');
	assert.equal(result, 'done');
});

test('runWithRequestActor runs callback directly when no actor context is provided', () => {
	let called = false;
	const result = runWithRequestActor({}, () => { called = true; return 'ok'; });
	assert.equal(called, true);
	assert.equal(result, 'ok');
	assert.equal(currentRequestActor(), undefined);
});

test('runWithRequestActor runs callback directly when authentication is undefined', () => {
	const result = runWithRequestActor(undefined, () => 'ok');
	assert.equal(result, 'ok');
});

test('runWithRequestActor context does not leak outside the callback', () => {
	runWithRequestActor({ actorUserId: 'leak-check' }, () => {});
	assert.equal(currentRequestActor(), undefined);
});

test('runWithRequestActor context is frozen', () => {
	runWithRequestActor({ actorUserId: 'u', requestId: 'r' }, () => {
		assert.ok(Object.isFrozen(currentRequestActor()));
	});
});

test('runWithRequestActor preserves async context across awaits', async () => {
	await runWithRequestActor({ actorUserId: 'async-user' }, async () => {
		await new Promise(resolve => setImmediate(resolve));
		assert.equal(currentRequestActor()?.actorUserId, 'async-user');
	});
});

test('runWithRequestActor restores outer context after nested calls', () => {
	runWithRequestActor({ actorUserId: 'outer' }, () => {
		runWithRequestActor({ actorUserId: 'inner' }, () => {
			assert.equal(currentRequestActor()?.actorUserId, 'inner');
		});
		assert.equal(currentRequestActor()?.actorUserId, 'outer');
	});
});
