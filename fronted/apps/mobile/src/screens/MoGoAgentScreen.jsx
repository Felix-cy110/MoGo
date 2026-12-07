import React, { useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { useTranslation } from 'react-i18next';
import { mogoAgentErrorKey, requireAgentApiKey } from '@mogo/mogo-agent-core';
import { AgentInputModal } from '../components/AgentInputModal';
import { AgentMarkdownMessage } from '../components/AgentMarkdownMessage';
import { Label } from '../components/Primitives';
import { usePreferences } from '../platform/PreferencesProvider';

export default function MoGoAgentScreen({ client }) {
  const { t } = useTranslation();
  const { colors } = usePreferences();
  const [draft, setDraft] = useState('');
  const [messages, setMessages] = useState([]);
  const [busy, setBusy] = useState(false);
  const [pendingInput, setPendingInput] = useState(null);
  const [submittingInput, setSubmittingInput] = useState(false);
  const sendingRef = useRef(false);
  const canSend = draft.trim().length > 0 && !busy && !pendingInput;

  const send = async () => {
    const content = draft.trim();
    if (!content || sendingRef.current) return;
    sendingRef.current = true;
    setBusy(true);
    let messageId;
    try {
      await requireAgentApiKey(client);
      messageId = `user-${Date.now()}`;
      setMessages(current => [
        ...current,
        { id: messageId, role: 'user', content },
      ]);
      setDraft(current => current === draft ? '' : current);
      const response = await client.createResponse({ input: content });
      if (response.status === 'requires_input' && response.inputRequest) {
        setPendingInput(response.inputRequest);
      } else {
        setMessages(current => [
          ...current,
          {
            id: response.id || `${Date.now()}-${current.length}`,
            role: 'assistant',
            content: response.text,
          },
        ]);
      }
    } catch (error) {
      if (messageId && error?.code === 'MOGO_AGENT_API_KEY_REQUIRED') {
        setMessages(current => current.filter(message => message.id !== messageId));
        setDraft(current => current || draft);
      }
      Alert.alert(t(mogoAgentErrorKey(error)), '', [{ text: t('confirm') }], {
        cancelable: true,
      });
    } finally {
      sendingRef.current = false;
      setBusy(false);
    }
  };

  const submitRequestedInput = async answer => {
    if (!pendingInput || submittingInput) return;
    setSubmittingInput(true);
    try {
      const response = await client.submitInput(answer);
      if (response.status === 'requires_input' && response.inputRequest) {
        setPendingInput(response.inputRequest);
      } else {
        setPendingInput(null);
        setMessages(current => [
          ...current,
          {
            id: response.id || `${Date.now()}-${current.length}`,
            role: 'assistant',
            content: response.text,
          },
        ]);
      }
    } catch (error) {
      Alert.alert(t(mogoAgentErrorKey(error)), '', [{ text: t('confirm') }], {
        cancelable: true,
      });
    } finally {
      setSubmittingInput(false);
    }
  };

  return (
    <View style={styles.root}>
      <ScrollView
        style={styles.root}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={[
          styles.conversation,
          !messages.length && styles.emptyConversation,
        ]}
      >
        {messages.length ? (
          <View style={styles.messages} accessibilityLiveRegion="polite">
            {messages.map(message => (
              <View
                key={message.id}
                style={[
                  styles.message,
                  message.role === 'user'
                    ? styles.userMessage
                    : styles.assistantMessage,
                  {
                    backgroundColor: colors.surface,
                    borderColor: colors.line,
                  },
                ]}
              >
                {message.role === 'assistant' ? (
                  <AgentMarkdownMessage>{message.content}</AgentMarkdownMessage>
                ) : (
                  <Label>{message.content}</Label>
                )}
              </View>
            ))}
          </View>
        ) : (
          <View style={styles.welcome}>
            <Label accessibilityRole="header" style={styles.welcomeTitle}>
              {t('mogoAgentWelcomeTitle')}
            </Label>
            <Label muted style={styles.welcomeMessage}>
              {t('mogoAgentWelcomeMessage')}
            </Label>
          </View>
        )}
      </ScrollView>

      <View style={styles.composerArea}>
        <View
          style={[
            styles.composer,
            {
              backgroundColor: colors.surface,
              borderColor: colors.line,
            },
          ]}
        >
          <TextInput
            accessibilityLabel={t('mogoAgentInputPlaceholder')}
            value={draft}
            onChangeText={setDraft}
            onSubmitEditing={send}
            placeholder={t('mogoAgentInputPlaceholder')}
            placeholderTextColor={colors.muted}
            returnKeyType="send"
            style={[styles.input, { color: colors.text }]}
          />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('mogoAgentSend')}
            accessibilityState={{ disabled: !canSend }}
            disabled={!canSend}
            onPress={send}
            style={({ pressed }) => [
              styles.sendButton,
              { backgroundColor: colors.text },
              { opacity: !canSend ? 0.28 : pressed ? 0.65 : 1 },
            ]}
          >
            {busy ? (
              <ActivityIndicator size="small" color={colors.background} />
            ) : (
              <Svg
                width={18}
                height={18}
                viewBox="0 0 24 24"
                fill="none"
                stroke={colors.background}
                strokeWidth={2}
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <Path d="m5 12 7-7 7 7" />
                <Path d="M12 19V5" />
              </Svg>
            )}
          </Pressable>
        </View>
      </View>

      <AgentInputModal
        request={pendingInput}
        submitting={submittingInput}
        onSubmit={submitRequestedInput}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  conversation: {
    flexGrow: 1,
    paddingHorizontal: 16,
    paddingTop: 16,
    paddingBottom: 12,
  },
  emptyConversation: {
    justifyContent: 'center',
    paddingBottom: 64,
  },
  messages: { gap: 12 },
  message: {
    maxWidth: '82%',
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 8,
  },
  userMessage: { alignSelf: 'flex-end' },
  assistantMessage: { alignSelf: 'flex-start', borderWidth: 1 },
  welcome: {
    alignSelf: 'center',
    maxWidth: 320,
    paddingHorizontal: 12,
  },
  welcomeTitle: {
    fontSize: 30,
    lineHeight: 38,
    fontWeight: '600',
    textAlign: 'center',
  },
  welcomeMessage: {
    marginTop: 10,
    textAlign: 'center',
    lineHeight: 22,
  },
  composerArea: {
    paddingHorizontal: 16,
    paddingTop: 4,
    paddingBottom: 16,
  },
  composer: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: 8,
    paddingLeft: 13,
    paddingRight: 6,
  },
  input: {
    flex: 1,
    minWidth: 0,
    minHeight: 46,
    paddingVertical: 10,
    paddingRight: 10,
    fontSize: 15,
  },
  sendButton: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
