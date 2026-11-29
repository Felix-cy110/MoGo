import React, { useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { useTranslation } from 'react-i18next';
import { Label } from '../components/Primitives';
import { usePreferences } from '../platform/PreferencesProvider';

export default function MoGoAgentScreen() {
  const { t } = useTranslation();
  const { colors } = usePreferences();
  const [draft, setDraft] = useState('');
  const [messages, setMessages] = useState([]);
  const canSend = draft.trim().length > 0;

  const send = () => {
    const content = draft.trim();
    if (!content) return;
    setMessages(current => [
      ...current,
      { id: `${Date.now()}-${current.length}`, content },
    ]);
    setDraft('');
  };

  return (
    <KeyboardAvoidingView
      style={styles.root}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView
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
                style={[styles.message, { backgroundColor: colors.surface }]}
              >
                <Label>{message.content}</Label>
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
          </Pressable>
        </View>
      </View>
    </KeyboardAvoidingView>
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
    alignSelf: 'flex-end',
    maxWidth: '82%',
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 8,
  },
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
