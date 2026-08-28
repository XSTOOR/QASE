import assert from 'node:assert/strict';
import test from 'node:test';
import { vaultFor, storeSecrets, clearSecrets, secretNames, resolveSecrets, hasUnresolvedPlaceholder, redact } from './secrets.js';

const SESSION = 'test-session-secrets';

test('vaultFor returns a Map and caches it per session', () => {
	const vault = vaultFor(SESSION);
	assert.ok(vault instanceof Map);
	assert.equal(vaultFor(SESSION), vault);
});

test('storeSecrets normalises names to uppercase and stores non-empty string values', () => {
	const names = storeSecrets(SESSION, { qa_password: 'secret123', QA_TOKEN: 'tok', empty: '', notString: 42 });
	assert.deepEqual(names.sort(), ['QA_PASSWORD', 'QA_TOKEN']);
	assert.equal(secretNames(SESSION).length, 2);
});

test('storeSecrets replaces non-alphanumeric characters with underscores in names', () => {
	const names = storeSecrets(SESSION, { 'qa-password!': 'val' });
	assert.deepEqual(names, ['QA_PASSWORD_']);
});

test('secretNames returns an empty array for a session with no secrets', () => {
	clearSecrets('empty-session');
	assert.deepEqual(secretNames('empty-session'), []);
});

test('clearSecrets removes all secrets for a session', () => {
	storeSecrets(SESSION, { QA_PASSWORD: 'secret123' });
	assert.ok(secretNames(SESSION).length > 0);
	clearSecrets(SESSION);
	assert.deepEqual(secretNames(SESSION), []);
});

test('resolveSecrets substitutes placeholders with stored values', () => {
	storeSecrets(SESSION, { QA_PASSWORD: 'real-password' });
	const result = resolveSecrets(SESSION, 'Fill with {{QA_PASSWORD}} please');
	assert.equal(result, 'Fill with real-password please');
});

test('resolveSecrets leaves unresolved placeholders in place', () => {
	storeSecrets(SESSION, { QA_PASSWORD: 'real-password' });
	const result = resolveSecrets(SESSION, 'Fill with {{UNKNOWN_SECRET}}');
	assert.equal(result, 'Fill with {{UNKNOWN_SECRET}}');
});

test('resolveSecrets returns non-string input unchanged', () => {
	assert.equal(resolveSecrets(SESSION, 42), 42);
	assert.equal(resolveSecrets(SESSION, null), null);
	assert.equal(resolveSecrets(SESSION, undefined), undefined);
});

test('resolveSecrets returns text without placeholders unchanged', () => {
	storeSecrets(SESSION, { QA_PASSWORD: 'val' });
	assert.equal(resolveSecrets(SESSION, 'no placeholders here'), 'no placeholders here');
});

test('resolveSecrets handles whitespace inside placeholder braces', () => {
	storeSecrets(SESSION, { QA_PASSWORD: 'val' });
	assert.equal(resolveSecrets(SESSION, 'Use {{  QA_PASSWORD  }} now'), 'Use val now');
});

test('hasUnresolvedPlaceholder returns true when a placeholder has no matching secret', () => {
	storeSecrets(SESSION, { QA_PASSWORD: 'val' });
	assert.equal(hasUnresolvedPlaceholder(SESSION, 'Use {{UNKNOWN}}'), true);
});

test('hasUnresolvedPlaceholder returns false when all placeholders resolve', () => {
	storeSecrets(SESSION, { QA_PASSWORD: 'val' });
	assert.equal(hasUnresolvedPlaceholder(SESSION, 'Use {{QA_PASSWORD}}'), false);
});

test('hasUnresolvedPlaceholder returns false for non-string input', () => {
	assert.equal(hasUnresolvedPlaceholder(SESSION, 42), false);
	assert.equal(hasUnresolvedPlaceholder(SESSION, null), false);
});

test('hasUnresolvedPlaceholder returns false when there are no placeholders', () => {
	assert.equal(hasUnresolvedPlaceholder(SESSION, 'plain text'), false);
});

test('redact replaces stored secrets in strings with a mask', () => {
	storeSecrets(SESSION, { QA_PASSWORD: 'super-secret-value' });
	const result = redact(SESSION, 'The password is super-secret-value here');
	assert.equal(result, 'The password is •••••••• here');
});

test('redact walks objects and arrays replacing secrets', () => {
	storeSecrets(SESSION, { QA_PASSWORD: 'leaked-value' });
	const result = redact(SESSION, {
		nested: { secret: 'leaked-value' },
		list: ['leaked-value', 'clean']
	});
	assert.equal(result.nested.secret, '••••••••');
	assert.equal(result.list[0], '••••••••');
	assert.equal(result.list[1], 'clean');
});

test('redact returns value unchanged when vault is empty', () => {
	clearSecrets('empty-vault-session');
	assert.equal(redact('empty-vault-session', 'text'), 'text');
	assert.deepEqual(redact('empty-vault-session', { a: 1 }), { a: 1 });
});

test('redact ignores secrets shorter than 3 characters', () => {
	storeSecrets(SESSION, { SHORT: 'ab' });
	const result = redact(SESSION, 'The value ab appears');
	assert.equal(result, 'The value ab appears');
});

test('redact stops recursing beyond depth 8 leaving deeply nested secrets unscrubbed', () => {
	storeSecrets(SESSION, { QA_PASSWORD: 'deep-secret-value' });
	let nested = 'deep-secret-value';
	for (let i = 0; i < 12; i++) nested = { level: nested };
	const result = redact(SESSION, nested);
	// Walk 12 levels deep — beyond the depth-8 limit, so the secret survives.
	let current = result;
	for (let i = 0; i < 12; i++) current = current.level;
	assert.equal(current, 'deep-secret-value');
});

test('redact handles multiple different secrets in the same text', () => {
	storeSecrets(SESSION, { QA_PASSWORD: 'alpha-secret', QA_TOKEN: 'beta-secret' });
	const result = redact(SESSION, 'alpha-secret and beta-secret');
	assert.equal(result, '•••••••• and ••••••••');
});

test('redact preserves non-string primitive values', () => {
	storeSecrets(SESSION, { QA_PASSWORD: 'val' });
	const result = redact(SESSION, { num: 42, bool: true, nil: null });
	assert.equal(result.num, 42);
	assert.equal(result.bool, true);
	assert.equal(result.nil, null);
});
