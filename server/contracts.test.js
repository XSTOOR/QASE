import assert from 'node:assert/strict';
import test from 'node:test';
import { assertApplicationServices } from './contracts.js';

function makeValidServices(overrides = {}) {
	const fn = () => {};
	return {
		runs: { load: fn, create: fn, get: fn, list: fn, delete: fn, commit: fn, addMessage: fn, addActivity: fn, updateActivity: fn, setStatus: fn },
		events: { publish: fn, subscribe: fn },
		configuration: { getPublic: fn, save: fn, testConnection: fn },
		secrets: { clear: fn, names: fn, store: fn },
		reports: { buildMarkdown: fn },
		agent: { ensureRuntime: fn, runTurn: fn, closeBrowser: fn, getLiveState: fn, stop: fn, invalidateIdleRuntimes: fn },
		readiness: { check: fn },
		lifecycle: { close: fn },
		...overrides
	};
}

test('assertApplicationServices accepts a fully implemented service object', () => {
	const services = makeValidServices();
	assert.equal(assertApplicationServices(services), services);
});

test('assertApplicationServices rejects null and non-objects', () => {
	assert.throws(() => assertApplicationServices(null), /Application services are required/);
	assert.throws(() => assertApplicationServices(undefined), /Application services are required/);
	assert.throws(() => assertApplicationServices('string'), /Application services are required/);
});

test('assertApplicationServices rejects a missing service group', () => {
	const services = makeValidServices();
	delete services.runs;
	assert.throws(() => assertApplicationServices(services), /Application service group is missing: runs/);
});

test('assertApplicationServices rejects a group that is not an object', () => {
	const services = makeValidServices({ runs: null });
	assert.throws(() => assertApplicationServices(services), /Application service group is missing: runs/);
});

test('assertApplicationServices rejects a missing method within a group', () => {
	const services = makeValidServices();
	delete services.runs.commit;
	assert.throws(() => assertApplicationServices(services), /Application service method is missing: runs\.commit/);
});

test('assertApplicationServices rejects a method that is not a function', () => {
	const services = makeValidServices({ events: { publish: 'not a function', subscribe: () => {} } });
	assert.throws(() => assertApplicationServices(services), /Application service method is missing: events\.publish/);
});

test('assertApplicationServices checks every required group', () => {
	for (const group of ['runs', 'events', 'configuration', 'secrets', 'reports', 'agent', 'readiness', 'lifecycle']) {
		const services = makeValidServices();
		delete services[group];
		assert.throws(() => assertApplicationServices(services), new RegExp(`Application service group is missing: ${group}`));
	}
});

test('assertApplicationServices checks every required method in runs', () => {
	for (const method of ['load', 'create', 'get', 'list', 'delete', 'commit', 'addMessage', 'addActivity', 'updateActivity', 'setStatus']) {
		const services = makeValidServices();
		delete services.runs[method];
		assert.throws(() => assertApplicationServices(services), new RegExp(`Application service method is missing: runs\\.${method}`));
	}
});

test('assertApplicationServices checks every required method in agent', () => {
	for (const method of ['ensureRuntime', 'runTurn', 'closeBrowser', 'getLiveState', 'stop', 'invalidateIdleRuntimes']) {
		const services = makeValidServices();
		delete services.agent[method];
		assert.throws(() => assertApplicationServices(services), new RegExp(`Application service method is missing: agent\\.${method}`));
	}
});
