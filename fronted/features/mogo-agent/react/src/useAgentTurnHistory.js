import { useCallback, useEffect, useRef, useState } from 'react';
import { mergeTurnPage, normalizeTurnPage } from './turnHistory.js';

export const useAgentTurnHistory = ({ api }) => {
  const [turns, setTurns] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const [hasOlder, setHasOlder] = useState(false);
  const cursorRef = useRef(null);
  const requestRef = useRef(false);
  const queuedRefreshRef = useRef(false);
  const failedResetRef = useRef(false);

  const load = useCallback(async ({ reset = false, background = false } = {}) => {
    if (requestRef.current) {
      if (reset) queuedRefreshRef.current = true;
      return false;
    }
    const cursor = reset ? null : cursorRef.current;
    if (!reset && !cursor) return false;
    requestRef.current = true;
    if (reset) {
      if (!background) setLoading(true);
    } else {
      setLoadingOlder(true);
    }
    setLoadFailed(false);
    try {
      const page = normalizeTurnPage(await api.getTurnMessages(cursor));
      cursorRef.current = page.nextCursor;
      setHasOlder(Boolean(page.nextCursor));
      setTurns(current => mergeTurnPage({
        current,
        loaded: page.turns,
        reset,
      }));
      return true;
    } catch {
      failedResetRef.current = reset;
      setLoadFailed(true);
      return false;
    } finally {
      requestRef.current = false;
      if (reset) {
        if (!background) setLoading(false);
      } else {
        setLoadingOlder(false);
      }
      if (queuedRefreshRef.current) {
        queuedRefreshRef.current = false;
        queueMicrotask(() => load({ reset: true, background: true }));
      }
    }
  }, [api]);

  useEffect(() => {
    cursorRef.current = null;
    load({ reset: true });
  }, [load]);

  const appendTurn = useCallback(turn => {
    setTurns(current => [...current, turn]);
  }, []);

  const updateTurn = useCallback((id, update) => {
    setTurns(current => current.map(turn => (
      turn.id === id
        ? { ...turn, ...(typeof update === 'function' ? update(turn) : update) }
        : turn
    )));
  }, []);

  const removeTurn = useCallback(id => {
    setTurns(current => current.filter(turn => turn.id !== id));
  }, []);

  const loadOlder = useCallback(() => load(), [load]);
  const refreshLatest = useCallback(
    () => load({ reset: true, background: true }),
    [load],
  );
  const retry = useCallback(
    () => load({
      reset: failedResetRef.current,
      background: failedResetRef.current && turns.length > 0,
    }),
    [load, turns.length],
  );

  return {
    turns,
    loading,
    loadingOlder,
    loadFailed,
    hasOlder,
    appendTurn,
    updateTurn,
    removeTurn,
    loadOlder,
    refreshLatest,
    retry,
  };
};
