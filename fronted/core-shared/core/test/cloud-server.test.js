import assert from 'node:assert/strict';
import test from 'node:test';
import {
  CLOUD_SERVER_STORAGE_KEY,
  formatCloudServerEndpoint,
  isValidCloudServerIp,
  parseCloudServerPort,
  parseStoredCloudServer,
  validateCloudServerDraft,
} from '../src/index.js';

test('exports stable cloud server storage key', () => {
  assert.equal(CLOUD_SERVER_STORAGE_KEY, 'mogo.cloud-server');
});

test('validates IPv4 and IPv6 cloud server addresses', () => {
  assert.equal(isValidCloudServerIp('192.168.1.10'), true);
  assert.equal(isValidCloudServerIp('127.0.0.1'), true);
  assert.equal(isValidCloudServerIp('::1'), true);
  assert.equal(isValidCloudServerIp('2001:db8::1'), true);
  assert.equal(isValidCloudServerIp('[2001:db8::1]'), true);
  assert.equal(isValidCloudServerIp('::ffff:192.168.1.1'), true);

  assert.equal(isValidCloudServerIp('256.0.0.1'), false);
  assert.equal(isValidCloudServerIp('01.2.3.4'), false);
  assert.equal(isValidCloudServerIp('http://1.2.3.4'), false);
  assert.equal(isValidCloudServerIp('1.2.3'), false);
  assert.equal(isValidCloudServerIp('2001:::1'), false);
  assert.equal(isValidCloudServerIp('[::1'), false);
  assert.equal(isValidCloudServerIp('[192.168.1.1]'), false);
  assert.equal(isValidCloudServerIp(''), false);
});

test('parses valid cloud server ports and rejects invalid ones', () => {
  assert.equal(parseCloudServerPort('1'), 1);
  assert.equal(parseCloudServerPort('8080'), 8080);
  assert.equal(parseCloudServerPort(65535), 65535);

  assert.equal(parseCloudServerPort('0'), null);
  assert.equal(parseCloudServerPort('65536'), null);
  assert.equal(parseCloudServerPort('80.5'), null);
  assert.equal(parseCloudServerPort('abc'), null);
  assert.equal(parseCloudServerPort('-1'), null);
  assert.equal(parseCloudServerPort(''), null);
});

test('validates cloud server drafts across empty, missing, invalid, and valid states', () => {
  assert.deepEqual(validateCloudServerDraft({ ip: '  ', port: '' }), {
    valid: true,
    cleared: true,
    value: null,
    errorKey: null,
  });
  assert.equal(validateCloudServerDraft({ ip: '', port: '8080' }).errorKey, 'cloudServerIpRequired');
  assert.equal(validateCloudServerDraft({ ip: '999.1.1.1', port: '8080' }).errorKey, 'cloudServerIpInvalid');
  assert.equal(validateCloudServerDraft({ ip: '192.168.1.1', port: '' }).errorKey, 'cloudServerPortRequired');
  assert.equal(validateCloudServerDraft({ ip: '192.168.1.1', port: '70000' }).errorKey, 'cloudServerPortInvalid');
  assert.deepEqual(validateCloudServerDraft({ ip: ' 192.168.1.10 ', port: ' 8080 ' }), {
    valid: true,
    cleared: false,
    value: { ip: '192.168.1.10', port: 8080 },
    errorKey: null,
  });
  assert.deepEqual(validateCloudServerDraft({ ip: ' [2001:db8::1] ', port: '443' }), {
    valid: true,
    cleared: false,
    value: { ip: '2001:db8::1', port: 443 },
    errorKey: null,
  });
});

test('parses stored cloud server config safely', () => {
  assert.deepEqual(parseStoredCloudServer('{"ip":"10.0.0.2","port":3000}'), {
    ip: '10.0.0.2',
    port: 3000,
  });
  assert.equal(parseStoredCloudServer('{not-json'), null);
  assert.equal(parseStoredCloudServer('{"ip":"10.0.0.2","port":0}'), null);
  assert.equal(parseStoredCloudServer(null), null);
});

test('formats cloud server endpoints for IPv4, IPv6, and empty configs', () => {
  assert.equal(formatCloudServerEndpoint({ ip: '192.168.1.10', port: 8080 }), '192.168.1.10:8080');
  assert.equal(formatCloudServerEndpoint({ ip: '2001:db8::1', port: 8080 }), '[2001:db8::1]:8080');
  assert.equal(formatCloudServerEndpoint(null), '');
});
