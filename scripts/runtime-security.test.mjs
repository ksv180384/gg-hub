import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import test from 'node:test';
import { checkRuntimes, isPatched } from './check-runtime-security.mjs';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

test('npm installation retries a failed download, reuses a verified archive and rejects damaged contents',
  { skip: process.platform !== 'linux' }, (t) => {
    const dir = mkdtempSync(join(tmpdir(), 'gg-npm-test-'));
    t.after(() => rmSync(dir, { recursive: true, force: true }));
    const cache = join(dir, 'cache');
    const installed = join(dir, 'installed');
    const fixture = join(dir, 'fixture.tgz');
    const calls = join(dir, 'requests');
    mkdirSync(cache);
    mkdirSync(join(dir, 'package'));
    writeFileSync(join(dir, 'package', 'package.json'), '{"version":"test"}');
    assert.equal(spawnSync('tar', ['-czf', fixture, '-C', dir, 'package']).status, 0);
    const checksum = createHash('sha256').update(readFileSync(fixture)).digest('hex');
    const script = read('_docker/install-npm.sh')
      .replaceAll('/var/cache/gg-npm', cache)
      .replaceAll('/usr/local/lib/node_modules/npm', installed)
      .replace(/^checksum=[a-f0-9]{64}$/m, 'checksum=' + checksum);
    const mock = join(dir, 'mock-fetch.mjs');
    writeFileSync(mock, `
      import { appendFileSync, existsSync, readFileSync } from 'node:fs';
      globalThis.fetch = async () => {
        const first = !existsSync(process.env.CALLS);
        appendFileSync(process.env.CALLS, 'x');
        if (first) throw Error('connection timed out');
        return new Response(process.env.DAMAGED ? 'bad download' : readFileSync(process.env.FIXTURE));
      };
    `);
    const run = (damaged = '') => spawnSync('sh', ['-c', script], {
      env: {
        ...process.env,
        FIXTURE: fixture,
        CALLS: calls,
        DAMAGED: damaged,
        NODE_OPTIONS: '--import=' + pathToFileURL(mock).href,
      },
      encoding: 'utf8',
    });
    const initial = run();
    assert.equal(initial.status, 0, initial.stderr);
    assert.equal(readFileSync(calls, 'utf8'), 'xx');
    assert.equal(run().status, 0);
    assert.equal(readFileSync(calls, 'utf8'), 'xx');
    const archive = join(cache, 'npm-12.2.3.tgz');
    writeFileSync(archive, 'bad cache');
    assert.notEqual(run('1').status, 0);
    assert.equal(readFileSync(join(installed, 'package.json'), 'utf8'), '{"version":"test"}');
    assert.equal(run().status, 0);
    assert.deepEqual(readFileSync(archive), readFileSync(fixture));
  });

test('APCu installation bypasses PECL discovery and verifies the loaded extension', () => {
  const source = read('_docker/php/php.dockerfile');
  assert.doesNotMatch(source, /pecl install apcu(?:\s|$)/);
  assert.match(source, /https:\/\/pecl\.php\.net\/get\/apcu-5\.1\.28\.tgz -o \/tmp\/apcu\.tgz/);
  assert.match(source, /--retry 5 --retry-delay 3 --retry-all-errors/);
  assert.match(source, /&& pecl install \/tmp\/apcu\.tgz/);
  assert.match(source, /&& docker-php-ext-enable apcu/);
  assert.match(source, /&& php -r 'exit\(extension_loaded\("apcu"\) \? 0 : 1\);'/);
});

test('rejects vulnerable releases, unsupported branches and prereleases', () => {
  const floors = {
    php: ['8.2.36', '8.3.37', '8.4.28', '8.5.13'],
    node: ['22.23.5', '24.22.3', '26.13.1'],
    nginx: ['1.30.8', '1.31.10'],
  };
  for (const [runtime, versions] of Object.entries(floors)) {
    for (const version of versions) {
      const parts = version.split('.').map(Number);
      assert.equal(isPatched(runtime, version), true, version);
      parts[2] -= 1;
      assert.equal(isPatched(runtime, parts.join('.')), false, parts.join('.'));
      assert.equal(isPatched(runtime, `${version}-RC1`), false);
    }
  }
  for (const version of ['20.20.0', '23.0.0', '25.8.0', '22.22.99']) {
    assert.equal(isPatched('node', version), false, version);
  }
  assert.equal(isPatched('php', '8.1.99'), false);
  assert.equal(isPatched('nginx', '1.28.99'), false);
  assert.equal(isPatched('node', '22.24.0'), true);
  assert.equal(isPatched('php', '8.4.28'), true);
  assert.equal(isPatched('php', undefined), false);
});

test('Docker probes check image or running container versions and fail closed', () => {
  for (const running of [false, true]) {
    const calls = [];
    const execute = (command, args) => {
      calls.push(args);
      assert.equal(command, 'docker');
      const executable = running ? args[4] : args[6];
      if (executable === 'php') {
        return { status: 0, stdout: '{"version":"8.4.28","uploadProgress":false}', stderr: '' };
      }
      return executable === 'nginx'
        ? { status: 0, stdout: '', stderr: 'nginx version: nginx/1.30.8\n' }
        : { status: 0, stdout: 'v22.23.5\n', stderr: '' };
    };
    checkRuntimes(running, execute);
    assert.equal(calls.length, 6);
    assert.ok(calls.every((args) => args.includes(running ? 'exec' : '--no-deps')));
  }
  assert.throws(() => checkRuntimes(false, () => ({ status: 1, stderr: 'Docker unavailable' })), /Docker unavailable/);
  assert.throws(() => checkRuntimes(false, () => ({ status: 0, stdout: '{"version":"8.4.26","uploadProgress":false}' })), /unapproved/);
  assert.throws(() => checkRuntimes(false, () => ({ status: 0, stdout: '{"version":"8.4.27","uploadProgress":true}' })), /must be Off/);
});

test('Docker runtime pins and PHP mitigation meet security floors', () => {
  for (const path of [
    '_docker/php/php.dockerfile',
    '_docker/frontend/node.dockerfile',
    '_docker/socket_server/socket_server.dockerfile',
  ]) {
    const source = read(path);
    const stages = [...source.matchAll(/^FROM (php|node):([^\s]+)(?: AS \w+)?\r?$/gm)];
    assert.ok(stages.length > 0, path);
    for (const match of stages) {
      assert.equal(isPatched(match[1], match[2].split('-')[0]), true, match[0]);
    }
    assert.doesNotMatch(source, /setup_current|npm@latest|install -y nodejs/);
  }
  assert.match(read('_docker/php/php.dockerfile'), /COPY --from=node_runtime \/usr\/local\/bin\/node/);
  assert.equal(isPatched('node', read('frontend/.nvmrc').trim()), true);
  const compose = read('docker-compose.yml');
  const nginx = read('_docker/nginx/nginx.dockerfile').match(/^FROM nginx:([^\s]+)/m);
  assert.ok(nginx);
  assert.equal(isPatched('nginx', nginx[1].split('-')[0]), true);
  for (const path of ['_docker/php/php.ini', '_docker/php/security.ini']) {
    assert.match(read(path), /^session\.upload_progress\.enabled\s*=\s*Off\s*$/m);
  }
  assert.match(compose, /\.\/_docker\/php\/security\.ini:\/usr\/local\/etc\/php\/conf\.d\/zz-security\.ini:ro/);
});

test('every Compose image and build stage pins an immutable digest', () => {
  const images = [...read('docker-compose.yml').matchAll(/^\s*image:\s*(\S+)/gm)]
    .map((match) => match[1]);
  for (const path of ['_docker/frontend/node.dockerfile', '_docker/socket_server/socket_server.dockerfile',
    '_docker/php/php.dockerfile', '_docker/nginx/nginx.dockerfile', '_docker/certbot/renew.dockerfile']) {
    const stages = new Set();
    for (const match of read(path).matchAll(/^FROM (\S+)(?: AS (\w+))?/gm)) {
      if (!stages.has(match[1])) images.push(match[1]);
      if (match[2]) stages.add(match[2]);
    }
  }
  for (const image of images) {
    assert.match(image, /:[^:@]+@sha256:[a-f0-9]{64}$/, image);
  }
});

test('the development PHP service mounts its configured Composer cache', () => {
  const compose = read('docker-compose.yml');
  const phpService = compose.split(/^    gg-php_8\.4:\s*$/m)[1].split(/^    [\w.-]+:\s*$/m)[0];
  const mount = phpService.match(/^\s*- composer_cache:(\S+)/m);
  assert.ok(mount, 'PHP service must mount the shared Composer cache');
  assert.equal(phpService.match(/^\s*COMPOSER_CACHE_DIR:\s*(\S+)/m)?.[1], mount[1]);
});
