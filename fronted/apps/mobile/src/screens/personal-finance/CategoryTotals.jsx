import React, { useMemo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { formatMoney, getLocale } from '@mogo/personal-finance-core';
import { Label, Section } from '../../components/Primitives';
import { usePreferences } from '../../platform/PreferencesProvider';
import { categoryLabel } from './categoryLabel';

export default function CategoryTotals({
  items = [],
  breakdown = false,
  selectedCategoryId = null,
  onSelectCategory = null,
}) {
  const { t, i18n } = useTranslation();
  const { colors } = usePreferences();
  const number = useMemo(
    () => new Intl.NumberFormat(getLocale(i18n.language)),
    [i18n.language],
  );
  const percent = useMemo(
    () =>
      new Intl.NumberFormat(getLocale(i18n.language), {
        style: 'percent',
      }),
    [i18n.language],
  );
  return (
    <Section
      plain
      title={t(breakdown ? 'categoryBreakdown' : 'categorySummary')}
    >
      {!items.length ? (
        <Label muted>{t('noCategoryData')}</Label>
      ) : (
        <View style={[styles.table, { borderColor: colors.line }]}>
          {!breakdown && (
            <View style={[styles.row, { borderBottomColor: colors.line }]}>
              <Label muted style={styles.name}>
                {t('category')}
              </Label>
              <Label muted style={styles.count}>
                {t('count')}
              </Label>
              <Label muted style={styles.amount}>
                {t('amount')}
              </Label>
            </View>
          )}
          {items.map(item => {
            const label = categoryLabel(item, t);
            const selected =
              onSelectCategory != null &&
              selectedCategoryId === item.categoryId;
            const rowStyle = [
              styles.row,
              { borderBottomColor: colors.line },
              selected && [
                styles.selectedRow,
                {
                  backgroundColor: colors.background,
                  borderLeftColor: colors.accent,
                },
              ],
            ];
            const content = (
              <>
                <View style={styles.name}>
                  <Label
                    style={[
                      styles.text,
                      selected && [styles.selectedText, { color: colors.accent }],
                    ]}
                  >
                    {label}
                  </Label>
                  {breakdown && (
                    <Label muted style={styles.detail}>
                      {number.format(item.expenseCount || 0)} {t('count')} ·{' '}
                      {percent.format((item.sharePercent || 0) / 100)}
                    </Label>
                  )}
                </View>
                {!breakdown && (
                  <Label muted style={styles.count}>
                    {number.format(item.expenseCount || 0)}
                  </Label>
                )}
                <Label
                  style={[
                    styles.amount,
                    selected && [styles.selectedText, { color: colors.accent }],
                  ]}
                >
                  {formatMoney(item.amountCents, i18n.language)}
                </Label>
              </>
            );
            if (onSelectCategory) {
              return (
                <Pressable
                  key={item.categoryId}
                  accessibilityRole="button"
                  accessibilityLabel={label}
                  accessibilityState={{ selected }}
                  onPress={() => onSelectCategory(item.categoryId)}
                  style={({ pressed }) => [
                    ...rowStyle,
                    pressed && styles.pressedRow,
                  ]}
                >
                  {content}
                </Pressable>
              );
            }
            return (
              <View key={item.categoryId} style={rowStyle}>
                {content}
              </View>
            );
          })}
        </View>
      )}
    </Section>
  );
}
const styles = StyleSheet.create({
  table: { borderTopWidth: StyleSheet.hairlineWidth },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 44,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  selectedRow: {
    borderLeftWidth: 3,
    paddingHorizontal: 10,
  },
  pressedRow: { opacity: 0.7 },
  name: { flex: 1, fontSize: 14 },
  count: {
    width: '16%',
    textAlign: 'right',
    fontSize: 14,
    fontVariant: ['tabular-nums'],
  },
  amount: {
    width: '38%',
    textAlign: 'right',
    fontSize: 14,
    fontVariant: ['tabular-nums'],
  },
  text: { fontSize: 14 },
  selectedText: { fontWeight: '600' },
  detail: { fontSize: 12, marginTop: 4 },
});
