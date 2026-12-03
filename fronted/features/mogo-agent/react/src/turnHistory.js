const toPersistedTurn = turn => ({
  ...turn,
  id: `persisted-${turn.id}`,
  persistedId: turn.id,
  logDate: turn.date,
  logSynced: true,
});

export const normalizeTurnPage = page => {
  if (!page || !Array.isArray(page.items) ||
      (page.nextCursor !== null && typeof page.nextCursor !== 'string')) {
    throw new Error('Invalid Agent turn message page');
  }
  return {
    turns: page.items.map(toPersistedTurn),
    nextCursor: page.nextCursor,
  };
};

export const mergeTurnPage = ({ current, loaded, reset }) => {
  if (reset) {
    const unsynced = current.filter(turn => turn.logSynced === false);
    const unsyncedResponseIds = new Set(
      unsynced.map(turn => turn.responseId).filter(Boolean),
    );
    return [
      ...loaded.filter(turn => !unsyncedResponseIds.has(turn.responseId)),
      ...unsynced,
    ];
  }
  const loadedIds = new Set(current.map(turn => turn.persistedId).filter(Boolean));
  return [
    ...loaded.filter(turn => !loadedIds.has(turn.persistedId)),
    ...current,
  ];
};

export const selectVisibleAgentLogTurns = (turns, hideErrorTurns) =>
  turns
    .map((turn, index) => ({ turn, requestNumber: index + 1 }))
    .filter(({ turn }) => !hideErrorTurns || turn.status !== 'error');
