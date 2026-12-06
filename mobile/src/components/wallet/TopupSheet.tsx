import React, { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useTheme } from '../../design';
import { Button, Chip, Input, Sheet, Text } from '../ui';
import { useTranslation } from '../../locales/i18n';
import { formatUzs } from '../../utils/formatters';

const PRESETS = [50000, 100000, 500000, 1000000];

const digits = (s: string) => s.replace(/\D/g, '');

interface Props {
  visible: boolean;
  onClose: () => void;
  /** Called with the chosen amount; the screen then opens the payment flow. */
  onContinue: (amount: number) => void;
}

/** Step one of a top-up: pick the amount. Payment itself happens in PaymentModal. */
export function TopupSheet({ visible, onClose, onContinue }: Props) {
  const { space } = useTheme();
  const { t } = useTranslation();
  const [amount, setAmount] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (visible) {
      setAmount('');
      setError(null);
    }
  }, [visible]);

  const value = Number(amount);

  const submit = () => {
    if (!value || value <= 0) {
      setError(t.wdInvalidAmount);
      return;
    }
    onContinue(value);
  };

  return (
    <Sheet visible={visible} onClose={onClose} title={t.wlTopup}>
      <View style={{ gap: space.lg }}>
        <View style={[styles.presets, { gap: space.sm }]}>
          {PRESETS.map((p) => (
            <Chip
              key={p}
              label={formatUzs(p)}
              selected={value === p}
              onPress={() => {
                setAmount(String(p));
                setError(null);
              }}
            />
          ))}
        </View>
        <Input
          label={t.wlAmount}
          value={amount ? formatUzs(Number(amount)) : ''}
          onChangeText={(v) => {
            setAmount(digits(v).slice(0, 10));
            setError(null);
          }}
          keyboardType="number-pad"
          inputMode="numeric"
          placeholder="0"
          error={error}
          trailing={<Text variant="body" tone="muted">{t.uiCurrency}</Text>}
        />
        <Button label={t.wlContinue} onPress={submit} fullWidth />
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  presets: { flexDirection: 'row', flexWrap: 'wrap' },
});
