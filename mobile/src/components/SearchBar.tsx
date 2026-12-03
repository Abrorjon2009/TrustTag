import React, { useEffect, useState } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';
import { Icon, useTheme } from '../design';
import { IconButton } from './ui';
import { useTranslation } from '../locales/i18n';

interface SearchBarProps {
  value?: string;
  onSearch: (query: string) => void;
  onClear: () => void;
}

/** 48px pill search field: icon, input, clear button. Submits on the keyboard's search key. */
export const SearchBar: React.FC<SearchBarProps> = ({ value = '', onSearch, onClear }) => {
  const { colors, type, space, radii } = useTheme();
  const { t } = useTranslation();
  const [query, setQuery] = useState(value);

  useEffect(() => {
    setQuery(value);
  }, [value]);

  const handleClear = () => {
    setQuery('');
    onClear();
  };

  return (
    <View style={{ backgroundColor: colors.paper, paddingHorizontal: space.lg, paddingVertical: space.sm }}>
      <View
        style={[
          styles.field,
          {
            borderRadius: radii.pill,
            backgroundColor: colors.surface,
            borderColor: colors.lineStrong,
            paddingLeft: space.lg,
            gap: space.sm,
          },
        ]}
      >
        <Icon name="search" size={20} color={colors.muted} />
        <TextInput
          style={[type.body, styles.input, { color: colors.ink }]}
          placeholder={t.searchPlaceholder}
          placeholderTextColor={colors.muted}
          value={query}
          onChangeText={setQuery}
          onSubmitEditing={() => onSearch(query.trim())}
          returnKeyType="search"
          accessibilityLabel={t.searchPlaceholder}
        />
        {query.length > 0 ? (
          <IconButton icon="close" accessibilityLabel={t.searchClear} onPress={handleClear} iconSize={18} />
        ) : (
          <View style={styles.trailingSpacer} />
        )}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  field: { height: 48, flexDirection: 'row', alignItems: 'center', borderWidth: 1, overflow: 'hidden' },
  input: { flex: 1, height: '100%', paddingVertical: 0 },
  trailingSpacer: { width: 12 },
});
