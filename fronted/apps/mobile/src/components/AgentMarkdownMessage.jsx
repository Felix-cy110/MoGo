import React, { useMemo } from 'react';
import { Platform } from 'react-native';
import Markdown, { MarkdownIt } from 'react-native-markdown-display';
import { usePreferences } from '../platform/PreferencesProvider';

const monoFont = Platform.select({ ios: 'Menlo', android: 'monospace' });
const markdownIt = MarkdownIt({
  html: false,
  linkify: false,
  typographer: false,
});

export function AgentMarkdownMessage({ children }) {
  const { colors } = usePreferences();
  const styles = useMemo(
    () => ({
      body: {
        color: colors.text,
        fontSize: 14,
        lineHeight: 21,
      },
      heading1: {
        color: colors.text,
        fontSize: 20,
        lineHeight: 26,
        fontWeight: '600',
        marginTop: 10,
        marginBottom: 6,
      },
      heading2: {
        color: colors.text,
        fontSize: 18,
        lineHeight: 24,
        fontWeight: '600',
        marginTop: 10,
        marginBottom: 6,
      },
      heading3: {
        color: colors.text,
        fontSize: 16,
        lineHeight: 22,
        fontWeight: '600',
        marginTop: 8,
        marginBottom: 4,
      },
      heading4: {
        color: colors.text,
        fontSize: 15,
        lineHeight: 21,
        fontWeight: '600',
        marginTop: 8,
        marginBottom: 4,
      },
      heading5: {
        color: colors.text,
        fontSize: 14,
        lineHeight: 20,
        fontWeight: '600',
        marginTop: 6,
        marginBottom: 3,
      },
      heading6: {
        color: colors.muted,
        fontSize: 14,
        lineHeight: 20,
        fontWeight: '600',
        marginTop: 6,
        marginBottom: 3,
      },
      paragraph: {
        marginTop: 3,
        marginBottom: 5,
        flexWrap: 'wrap',
        flexDirection: 'row',
      },
      bullet_list: { marginVertical: 4 },
      ordered_list: { marginVertical: 4 },
      bullet_list_icon: {
        color: colors.text,
        marginLeft: 3,
        marginRight: 8,
      },
      ordered_list_icon: {
        color: colors.text,
        marginLeft: 3,
        marginRight: 8,
      },
      list_item: { marginVertical: 1 },
      blockquote: {
        backgroundColor: colors.background,
        borderColor: colors.line,
        borderLeftWidth: 3,
        marginVertical: 6,
        marginLeft: 0,
        paddingHorizontal: 9,
        paddingVertical: 3,
      },
      code_inline: {
        color: colors.text,
        borderWidth: 0,
        backgroundColor: colors.background,
        paddingHorizontal: 4,
        paddingVertical: 1,
        borderRadius: 3,
        fontFamily: monoFont,
        fontSize: 12,
      },
      code_block: {
        color: colors.text,
        borderWidth: 1,
        borderColor: colors.line,
        backgroundColor: colors.background,
        padding: 10,
        marginVertical: 6,
        borderRadius: 4,
        fontFamily: monoFont,
        fontSize: 12,
        lineHeight: 18,
      },
      fence: {
        color: colors.text,
        borderWidth: 1,
        borderColor: colors.line,
        backgroundColor: colors.background,
        padding: 10,
        marginVertical: 6,
        borderRadius: 4,
        fontFamily: monoFont,
        fontSize: 12,
        lineHeight: 18,
      },
      link: {
        color: colors.highlight,
        textDecorationLine: 'underline',
      },
      hr: {
        backgroundColor: colors.line,
        height: 1,
        marginVertical: 8,
      },
      table: {
        borderWidth: 1,
        borderColor: colors.line,
        borderRadius: 3,
        marginVertical: 6,
      },
      tr: {
        borderBottomWidth: 1,
        borderColor: colors.line,
        flexDirection: 'row',
      },
      th: {
        flex: 1,
        backgroundColor: colors.background,
        padding: 6,
      },
      td: { flex: 1, padding: 6 },
    }),
    [colors],
  );

  return (
    <Markdown style={styles} markdownit={markdownIt} mergeStyle>
      {children}
    </Markdown>
  );
}
