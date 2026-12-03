import React from 'react';
import { Pressable, StyleProp, StyleSheet, View, ViewStyle } from 'react-native';
import Animated from 'react-native-reanimated';
import { Icon, IconName, useTheme } from '../../design';
import { Text } from './Text';
import { usePress } from './usePress';

export interface ListRowProps {
  title: string;
  subtitle?: string;
  /** Leading icon (drawn in a line-coloured circle) or any node such as an Avatar. */
  icon?: IconName;
  leading?: React.ReactNode;
  /** Trailing node such as a Money, Badge or Switch. */
  trailing?: React.ReactNode;
  /** Shows a chevron; defaults to true when the row is pressable. */
  chevron?: boolean;
  onPress?: () => void;
  /** Title in danger colour (e.g. "Delete account"). */
  destructive?: boolean;
  style?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
}

/** A 56dp+ row on surface. Use inside a Card or a plain list with Dividers between rows. */
export function ListRow({
  title,
  subtitle,
  icon,
  leading,
  trailing,
  chevron,
  onPress,
  destructive = false,
  style,
  accessibilityLabel,
}: ListRowProps) {
  const { colors, space } = useTheme();
  const press = usePress({ haptic: false, disabled: !onPress });
  const showChevron = chevron ?? !!onPress;

  const content = (
    <View style={[styles.row, { paddingHorizontal: space.lg, paddingVertical: space.md, gap: space.md }]}>
      {leading ??
        (icon ? (
          <View style={[styles.iconWrap, { backgroundColor: colors.paper }]}>
            <Icon name={icon} size={20} color={destructive ? colors.danger : colors.ink} />
          </View>
        ) : null)}
      <View style={styles.texts}>
        <Text variant="bodyStrong" tone={destructive ? 'danger' : 'ink'} numberOfLines={1}>
          {title}
        </Text>
        {subtitle ? (
          <Text variant="small" tone="muted" numberOfLines={2}>
            {subtitle}
          </Text>
        ) : null}
      </View>
      {trailing}
      {showChevron ? <Icon name="chevron-right" size={20} color={colors.muted} /> : null}
    </View>
  );

  if (!onPress) return <View style={[{ backgroundColor: colors.surface }, style]}>{content}</View>;

  return (
    <Animated.View style={[press.animatedStyle, { backgroundColor: colors.surface }, style]}>
      <Pressable
        onPress={onPress}
        onPressIn={press.onPressIn}
        onPressOut={press.onPressOut}
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel ?? (subtitle ? `${title}, ${subtitle}` : title)}
      >
        {content}
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  row: { minHeight: 56, flexDirection: 'row', alignItems: 'center' },
  iconWrap: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  texts: { flex: 1, minWidth: 0 },
});
