import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';

const source = await readFile(new URL('../src/shared/lib/shadowClaimReturn.ts', import.meta.url), 'utf8');
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
});
const path = '/claim-character/15#' + 'a'.repeat(64);
const tomorrow = new Date(Date.now() + 86_400_000).toISOString();

function newTab(shared, blocked = false) {
  const api = {};
  const window = {
    get localStorage() {
      if (blocked) throw new Error('Blocked storage');
      return {
        setItem: (key, value) => shared.set(key, value),
        getItem: (key) => shared.get(key) ?? null,
        removeItem: (key) => shared.delete(key),
      };
    },
  };
  vm.runInNewContext(outputText, { exports: api, window });
  return api;
}

test('the email confirmation tab can resume the exact claim, and successful return clears it', () => {
  const storage = new Map();
  const registration = newTab(storage);
  registration.rememberShadowClaim(path, tomorrow);
  const verifiedLogin = newTab(storage);
  assert.equal(verifiedLogin.pendingShadowClaim(), path);
  verifiedLogin.forgetShadowClaim('/unrelated');
  assert.equal(verifiedLogin.pendingShadowClaim(), path);
  verifiedLogin.forgetShadowClaim(path);
  assert.equal(registration.pendingShadowClaim(), null);
});

test('the header login URL keeps the claim key out of HTTP requests while preserving ordinary return paths', () => {
  const tab = newTab(new Map());
  const login = tab.loginLocation('shadow-character-claim', path);
  assert.equal(login.name, 'login');
  assert.equal(login.query, undefined);
  assert.equal(tab.loginLocation('guild-roster', '/guilds/1/roster').query.redirect, '/guilds/1/roster');
});

test('expired, malformed and external destinations cannot redirect a signed-in user', () => {
  const storage = new Map();
  const tab = newTab(storage);
  tab.rememberShadowClaim(path, new Date(0).toISOString());
  assert.equal(tab.pendingShadowClaim(), null);
  assert.equal(storage.size, 0);
  for (const invalid of ['//example.org', '/claim-character/15', '/claim-character/15#bad']) {
    tab.rememberShadowClaim(invalid, tomorrow);
    assert.equal(tab.pendingShadowClaim(), null);
  }
});

test('login still returns within the same tab when persistent storage is disabled', () => {
  const tab = newTab(new Map(), true);
  tab.rememberShadowClaim(path, tomorrow);
  assert.equal(tab.pendingShadowClaim(), path);
  tab.forgetShadowClaim(path);
  assert.equal(tab.pendingShadowClaim(), null);
});

test('party claim links survive registration without including the token in the login URL', () => {
  const storage = new Map();
  const tab = newTab(storage);
  const party = '/claim-party-character/15#' + 'b'.repeat(64);
  tab.rememberShadowClaim(party, tomorrow);
  assert.equal(newTab(storage).pendingShadowClaim(), party);
  assert.equal(tab.loginLocation('party-character-claim', party).query, undefined);
  tab.forgetShadowClaim(party);
  assert.equal(tab.pendingShadowClaim(), null);
});
