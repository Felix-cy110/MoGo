import { useCallback, useEffect, useState } from 'react';

export const useAgentApiKeySettings = ({ api }) => {
  const [configured, setConfigured] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [editorOpen, setEditorOpen] = useState(false);
  const [draft, setDraft] = useState('');
  const [saving, setSaving] = useState(false);
  const [saveFailed, setSaveFailed] = useState(false);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setLoadFailed(false);
    api.getSettings()
      .then(settings => {
        if (active) setConfigured(Boolean(settings.apiKeyConfigured));
      })
      .catch(() => {
        if (active) setLoadFailed(true);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [api]);

  const openEditor = useCallback(() => {
    setDraft('');
    setSaveFailed(false);
    setEditorOpen(true);
  }, []);

  const closeEditor = useCallback(() => {
    if (saving) return;
    setEditorOpen(false);
    setDraft('');
    setSaveFailed(false);
  }, [saving]);

  const updateDraft = useCallback(value => {
    setDraft(value);
    setSaveFailed(false);
  }, []);

  const save = useCallback(async () => {
    const apiKey = draft.trim();
    if (!apiKey || saving) return false;
    setSaving(true);
    setSaveFailed(false);
    try {
      const settings = await api.saveSettings(apiKey);
      setConfigured(Boolean(settings.apiKeyConfigured));
      setEditorOpen(false);
      setDraft('');
      return true;
    } catch {
      setSaveFailed(true);
      return false;
    } finally {
      setSaving(false);
    }
  }, [api, draft, saving]);

  const dismissLoadError = useCallback(() => setLoadFailed(false), []);

  return {
    configured,
    loading,
    loadFailed,
    editorOpen,
    draft,
    saving,
    saveFailed,
    openEditor,
    closeEditor,
    updateDraft,
    save,
    dismissLoadError,
  };
};
