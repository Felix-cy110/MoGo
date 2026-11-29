import test from 'node:test';
import assert from 'node:assert/strict';
import { mogoAgentMessages } from '../src/index.js';

test('keeps MoGo Agent messages aligned across supported languages', () => {
  assert.deepEqual(
    Object.keys(mogoAgentMessages.zh).sort(),
    Object.keys(mogoAgentMessages.en).sort(),
  );
  for (const messages of Object.values(mogoAgentMessages)) {
    assert.ok(
      Object.values(messages).every(
        message => typeof message === 'string' && message.length > 0,
      ),
    );
  }
});
