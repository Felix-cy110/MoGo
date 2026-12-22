import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
  Pressable,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { useTranslation } from 'react-i18next';
import KeyboardAwareScrollView from './KeyboardAwareScrollView';
import { Label } from './Primitives';
import { usePreferences } from '../platform/PreferencesProvider';

export function AgentInputModal({ request, submitting, onSubmit }) {
  const { t } = useTranslation();
  const { colors } = usePreferences();
  const [selectedOptionId, setSelectedOptionId] = useState('');
  const [customInput, setCustomInput] = useState('');

  useEffect(() => {
    setSelectedOptionId('');
    setCustomInput('');
  }, [request?.id]);

  const customValue = customInput.trim();
  const canSubmit = Boolean(request) && !submitting && Boolean(selectedOptionId || customValue);

  return (
    <Modal
      visible={Boolean(request)}
      transparent
      animationType="fade"
      onRequestClose={() => {}}
    >
      <KeyboardAvoidingView behavior="padding" style={styles.backdrop}>
        <View
          style={[
            styles.dialog,
            { backgroundColor: colors.surface, borderColor: colors.line },
          ]}
        >
          <KeyboardAwareScrollView contentContainerStyle={styles.content}>
            <Label accessibilityRole="header" style={styles.question}>
              {request?.question || ''}
            </Label>
            <View style={styles.options}>
              {(request?.options || []).map(option => (
                <Pressable
                  key={option.id}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: selectedOptionId === option.id }}
                  disabled={submitting}
                  onPress={() => {
                    setSelectedOptionId(option.id);
                    setCustomInput('');
                  }}
                  style={({ pressed }) => [
                    styles.option,
                    { borderColor: selectedOptionId === option.id ? colors.text : colors.line },
                    { opacity: pressed ? 0.7 : 1 },
                  ]}
                >
                  <View
                    style={[
                      styles.radio,
                      { borderColor: colors.text },
                      selectedOptionId === option.id && { backgroundColor: colors.text },
                    ]}
                  />
                  <Label style={styles.optionLabel}>{option.label}</Label>
                </Pressable>
              ))}
            </View>
            {request?.allowCustomInput && (
              <TextInput
                accessibilityLabel={t('mogoAgentCustomInputPlaceholder')}
                placeholder={t('mogoAgentCustomInputPlaceholder')}
                placeholderTextColor={colors.muted}
                value={customInput}
                editable={!submitting}
                onChangeText={value => {
                  setCustomInput(value);
                  if (value) setSelectedOptionId('');
                }}
                style={[
                  styles.customInput,
                  { color: colors.text, borderColor: colors.line, backgroundColor: colors.background },
                ]}
              />
            )}
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('mogoAgentInputSubmit')}
              disabled={!canSubmit}
              onPress={() => onSubmit({
                requestId: request.id,
                selectedOptionId: selectedOptionId || null,
                customInput: selectedOptionId ? null : customValue,
              })}
              style={({ pressed }) => [
                styles.submit,
                { backgroundColor: colors.text },
                { opacity: !canSubmit ? 0.3 : pressed ? 0.7 : 1 },
              ]}
            >
              {submitting ? (
                <ActivityIndicator size="small" color={colors.background} />
              ) : (
                <Label style={{ color: colors.background }}>{t('mogoAgentInputSubmit')}</Label>
              )}
            </Pressable>
          </KeyboardAwareScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0, 0, 0, 0.38)',
    padding: 20,
  },
  dialog: {
    width: '100%',
    maxWidth: 420,
    maxHeight: '90%',
    borderWidth: 1,
  },
  content: { padding: 18 },
  question: { fontSize: 16, lineHeight: 23, fontWeight: '600' },
  options: { marginTop: 14, gap: 8 },
  option: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  radio: { width: 14, height: 14, borderRadius: 7, borderWidth: 1 },
  optionLabel: { flex: 1 },
  customInput: {
    minHeight: 44,
    marginTop: 10,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 15,
  },
  submit: {
    minHeight: 44,
    marginTop: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
