import test from 'node:test';
import assert from 'node:assert/strict';
import {
  mergeTurnPage,
  normalizeTurnPage,
  selectVisibleAgentLogTurns,
} from '../src/turnHistory.js';

const page = (ids, nextCursor = null) => ({
  items: ids.map(id => ({
    id,
    input: `input-${id}`,
    output: `output-${id}`,
    status: 'complete',
    date: '2026-12-01',
  })),
  nextCursor,
});

test('normalizes persisted turn pages for shared React consumers', () => {
  assert.deepEqual(normalizeTurnPage(page([8, 9, 10, 11, 12], '8')), {
    turns: [8, 9, 10, 11, 12].map(id => ({
      id: `persisted-${id}`,
      persistedId: id,
      input: `input-${id}`,
      output: `output-${id}`,
      status: 'complete',
      date: '2026-12-01',
      logDate: '2026-12-01',
      logSynced: true,
    })),
    nextCursor: '8',
  });
  assert.throws(() => normalizeTurnPage({ items: [], nextCursor: 8 }));
});

test('prepends older pages without duplicating persisted turns', () => {
  const current = normalizeTurnPage(page([8, 9, 10, 11, 12], '8')).turns;
  const older = normalizeTurnPage(page([4, 5, 6, 7, 8], '4')).turns;
  assert.deepEqual(
    mergeTurnPage({ current, loaded: older, reset: false }).map(turn => turn.persistedId),
    [4, 5, 6, 7, 8, 9, 10, 11, 12],
  );
});

test('refreshes persisted history while retaining turns whose logs are not synced yet', () => {
  const current = [
    ...normalizeTurnPage(page([1, 2, 3, 4, 5], '1')).turns,
    { id: 'pending', input: 'current', output: '', status: 'pending', logSynced: false },
    {
      id: 'completed',
      input: 'current-complete',
      output: 'answer',
      responseId: 'response-current',
      status: 'complete',
      logSynced: false,
    },
    { id: 'settled', input: 'old', output: 'old', status: 'complete' },
  ];
  const latest = normalizeTurnPage({
    items: [
      ...page([6, 7, 8, 9]).items,
      {
        id: 10,
        input: 'current-complete',
        output: 'answer',
        responseId: 'response-current',
        status: 'complete',
        date: '2026-12-01',
      },
    ],
    nextCursor: '6',
  }).turns;
  const merged = mergeTurnPage({ current, loaded: latest, reset: true });
  assert.deepEqual(merged.map(turn => turn.id), [
    'persisted-6',
    'persisted-7',
    'persisted-8',
    'persisted-9',
    'pending',
    'completed',
  ]);
});

test('replaces a completed local turn after its Provider log has synced', () => {
  const current = [{
    id: 'completed',
    input: 'current',
    output: 'answer',
    responseId: 'response-current',
    status: 'complete',
    logSynced: true,
  }];
  const latest = normalizeTurnPage({
    items: [{
      id: 10,
      input: 'current',
      output: 'answer',
      responseId: 'response-current',
      status: 'complete',
      date: '2026-12-01',
    }],
    nextCursor: null,
  }).turns;

  assert.deepEqual(
    mergeTurnPage({ current, loaded: latest, reset: true }).map(turn => turn.id),
    ['persisted-10'],
  );
});

test('hides error logs without changing the original turn numbers', () => {
  const turns = [
    { id: 1, status: 'complete' },
    { id: 2, status: 'error' },
    { id: 3, status: 'complete' },
  ];

  assert.deepEqual(
    selectVisibleAgentLogTurns(turns, false).map(({ turn, requestNumber }) => [
      turn.id,
      requestNumber,
    ]),
    [[1, 1], [2, 2], [3, 3]],
  );
  assert.deepEqual(
    selectVisibleAgentLogTurns(turns, true).map(({ turn, requestNumber }) => [
      turn.id,
      requestNumber,
    ]),
    [[1, 1], [3, 3]],
  );
});
