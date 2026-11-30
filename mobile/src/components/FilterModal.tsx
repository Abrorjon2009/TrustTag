import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  Modal,
  TouchableOpacity,
  TextInput,
  Switch,
  StyleSheet,
  ScrollView,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { THEME } from '../theme';
import { useLocation } from '../context/LocationContext';
import { useTranslation } from '../locales/i18n';

export interface ProductFilters {
  minPrice: string;
  maxPrice: string;
  condition: string;
  negotiableOnly: boolean;
}

interface FilterModalProps {
  visible: boolean;
  filters: ProductFilters;
  onApply: (filters: ProductFilters) => void;
  onOpenLocation: () => void;
  onClose: () => void;
}

const CONDITIONS = [
  { id: '', labelKey: 'catAll' },
  { id: 'BRAND_NEW', labelKey: 'condNew' },
  { id: 'LIKE_NEW', labelKey: 'condLikeNew' },
  { id: 'USED_GOOD', labelKey: 'condGood' },
  { id: 'USED_FAIR', labelKey: 'condFair' },
] as const;

export const FilterModal: React.FC<FilterModalProps> = ({
  visible,
  filters,
  onApply,
  onOpenLocation,
  onClose,
}) => {
  const { displayLocationName } = useLocation();
  const { t } = useTranslation();
  const [minPrice, setMinPrice] = useState(filters.minPrice);
  const [maxPrice, setMaxPrice] = useState(filters.maxPrice);
  const [condition, setCondition] = useState(filters.condition);
  const [negotiableOnly, setNegotiableOnly] = useState(filters.negotiableOnly);

  useEffect(() => {
    if (visible) {
      setMinPrice(filters.minPrice);
      setMaxPrice(filters.maxPrice);
      setCondition(filters.condition);
      setNegotiableOnly(filters.negotiableOnly);
    }
  }, [visible, filters]);

  const handleReset = () => {
    setMinPrice('');
    setMaxPrice('');
    setCondition('');
    setNegotiableOnly(false);
    onApply({ minPrice: '', maxPrice: '', condition: '', negotiableOnly: false });
    onClose();
  };

  if (!visible) return null;

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.overlay}>
        <View style={styles.sheet}>
          <View style={styles.header}>
            <Text style={styles.title}>{t.fltTitle}</Text>
            <TouchableOpacity onPress={onClose} style={styles.closeBtn}>
              <Ionicons name="close" size={22} color={THEME.colors.textPrimary} />
            </TouchableOpacity>
          </View>

          <ScrollView showsVerticalScrollIndicator={false}>
            {/* Location Shortcut */}
            <Text style={styles.label}>{t.fltLocation}</Text>
            <TouchableOpacity
              style={styles.locationRow}
              onPress={() => {
                onClose();
                onOpenLocation();
              }}
            >
              <Ionicons name="location" size={18} color={THEME.colors.primary} />
              <Text style={styles.locationText}>{displayLocationName}</Text>
              <Ionicons name="chevron-forward" size={16} color={THEME.colors.textMuted} />
            </TouchableOpacity>

            {/* Price Range */}
            <Text style={styles.label}>{t.fltPriceRange}</Text>
            <View style={styles.priceRow}>
              <TextInput
                style={styles.priceInput}
                placeholder={t.fltMin}
                keyboardType="numeric"
                value={minPrice}
                onChangeText={setMinPrice}
              />
              <Text style={{ color: THEME.colors.textMuted }}>—</Text>
              <TextInput
                style={styles.priceInput}
                placeholder={t.fltMax}
                keyboardType="numeric"
                value={maxPrice}
                onChangeText={setMaxPrice}
              />
            </View>

            {/* Condition */}
            <Text style={styles.label}>{t.fltCondition}</Text>
            <View style={styles.chipsRow}>
              {CONDITIONS.map((c) => {
                const active = condition === c.id;
                return (
                  <TouchableOpacity
                    key={c.id || 'ALL'}
                    style={[styles.chip, active && styles.chipActive]}
                    onPress={() => setCondition(c.id)}
                  >
                    <Text style={[styles.chipText, active && styles.chipTextActive]}>{t[c.labelKey]}</Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            {/* Negotiable / Swap only */}
            <View style={styles.switchRow}>
              <View style={{ flex: 1 }}>
                <Text style={styles.switchTitle}>{t.fltNegotiableTitle}</Text>
                <Text style={styles.switchSub}>{t.fltNegotiableSub}</Text>
              </View>
              <Switch
                value={negotiableOnly}
                onValueChange={setNegotiableOnly}
                trackColor={{ false: '#D1D5DB', true: THEME.colors.primary }}
              />
            </View>
          </ScrollView>

          <View style={styles.footer}>
            <TouchableOpacity style={styles.resetBtn} onPress={handleReset}>
              <Text style={styles.resetText}>{t.fltReset}</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.applyBtn}
              onPress={() => {
                onApply({ minPrice, maxPrice, condition, negotiableOnly });
                onClose();
              }}
            >
              <Text style={styles.applyText}>{t.fltApply}</Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'flex-end' },
  sheet: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: 20,
    maxHeight: '80%',
    width: '100%',
    maxWidth: 440,
    alignSelf: 'center',
  },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 },
  title: { fontSize: 17, fontWeight: '800', color: THEME.colors.textPrimary },
  closeBtn: { padding: 4 },
  label: { fontSize: 12, fontWeight: '700', color: THEME.colors.textSecondary, marginTop: 14, marginBottom: 8 },
  locationRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: THEME.colors.primaryTint,
    padding: 12,
    borderRadius: 12,
    gap: 8,
  },
  locationText: { flex: 1, fontSize: 13, fontWeight: '700', color: THEME.colors.primary },
  priceRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  priceInput: {
    flex: 1,
    borderWidth: 1,
    borderColor: THEME.colors.borderMedium,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    backgroundColor: '#F8FAFC',
  },
  chipsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: THEME.borderRadius.pill,
    backgroundColor: '#F1F5F9',
  },
  chipActive: { backgroundColor: THEME.colors.primary },
  chipText: { fontSize: 12, fontWeight: '600', color: THEME.colors.textDark },
  chipTextActive: { color: '#FFFFFF', fontWeight: '700' },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 18,
    paddingTop: 14,
    borderTopWidth: 1,
    borderTopColor: THEME.colors.borderSubtle,
  },
  switchTitle: { fontSize: 13, fontWeight: '700', color: THEME.colors.textPrimary },
  switchSub: { fontSize: 11, color: THEME.colors.textSecondary, marginTop: 2 },
  footer: { flexDirection: 'row', gap: 10, marginTop: 20 },
  resetBtn: {
    flex: 1,
    height: 46,
    borderRadius: 12,
    backgroundColor: '#F1F5F9',
    justifyContent: 'center',
    alignItems: 'center',
  },
  resetText: { fontSize: 14, fontWeight: '700', color: THEME.colors.textSecondary },
  applyBtn: {
    flex: 2,
    height: 46,
    borderRadius: 12,
    backgroundColor: THEME.colors.primary,
    justifyContent: 'center',
    alignItems: 'center',
  },
  applyText: { fontSize: 14, fontWeight: '800', color: '#FFFFFF' },
});
