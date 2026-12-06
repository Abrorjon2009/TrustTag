import React, { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useTheme } from '../../design';
import { Button, Chip, Input, Sheet, Text, useToast } from '../ui';
import { useTranslation } from '../../locales/i18n';
import { api } from '../../api/client';
import { formatPrice } from '../../utils/formatters';

/** Server-side minimum for withdraw-bank (BELOW_MINIMUM below this). */
const WITHDRAW_MIN = 10000;

const digits = (s: string) => s.replace(/\D/g, '');
const groupCard = (s: string) => digits(s).slice(0, 16).replace(/(\d{4})(?=\d)/g, '$1 ');
const groupAmount = (s: string) => digits(s).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');

interface Props {
  visible: boolean;
  userId: string;
  available: number;
  onClose: () => void;
  onDone: () => void;
}

export function WithdrawSheet({ visible, userId, available, onClose, onDone }: Props) {
  const { space } = useTheme();
  const { t } = useTranslation();
  const toast = useToast();
  const [amount, setAmount] = useState('');
  const [card, setCard] = useState('');
  const [amountError, setAmountError] = useState<string | null>(null);
  const [cardError, setCardError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (visible) {
      setAmount('');
      setCard('');
      setAmountError(null);
      setCardError(null);
    }
  }, [visible]);

  const currency = t.uiCurrency;
  const minLabel = formatPrice(WITHDRAW_MIN, currency);

  const submit = async () => {
    const value = Number(digits(amount));
    const cardDigits = digits(card);
    let bad = false;
    if (!value || value <= 0) {
      setAmountError(t.wdInvalidAmount);
      bad = true;
    } else if (value < WITHDRAW_MIN) {
      setAmountError(t.wdBelowMinimum.replace('{amount}', minLabel));
      bad = true;
    } else if (value > available) {
      setAmountError(t.payInsufficient);
      bad = true;
    } else setAmountError(null);
    if (cardDigits.length !== 16) {
      setCardError(t.wdInvalidCard);
      bad = true;
    } else setCardError(null);
    if (bad) return;

    setBusy(true);
    try {
      await api.withdrawBank(userId, value, cardDigits);
      toast.show(
        t.wdSuccess.replace('{amount}', formatPrice(value, currency)).replace('{last4}', cardDigits.slice(-4)),
        { tone: 'success' },
      );
      onDone();
      onClose();
    } catch (err: any) {
      const code = err?.code || err?.data?.code;
      if (code === 'BELOW_MINIMUM') setAmountError(t.wdBelowMinimum.replace('{amount}', minLabel));
      else if (code === 'INVALID_CARD') setCardError(t.wdInvalidCard);
      else if (code === 'INSUFFICIENT_FUNDS') setAmountError(t.payInsufficient);
      else setAmountError(err?.message || t.wdErrorGeneric);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet visible={visible} onClose={busy ? () => {} : onClose} dismissible={!busy} title={t.wlWithdraw}>
      <View style={{ gap: space.lg }}>
        <View style={{ gap: space.sm }}>
          <Input
            label={t.wlAmount}
            value={groupAmount(amount)}
            onChangeText={(v) => {
              setAmount(digits(v));
              setAmountError(null);
            }}
            keyboardType="number-pad"
            inputMode="numeric"
            placeholder="0"
            error={amountError}
            hint={amountError ? undefined : t.wlWithdrawMin.replace('{amount}', minLabel)}
            trailing={<Text variant="body" tone="muted">{currency}</Text>}
            editable={!busy}
          />
          <View style={styles.helper}>
            <Text variant="small" tone="muted" style={styles.flex}>
              {t.wlAvailableShort.replace('{amount}', formatPrice(available, currency))}
            </Text>
            <Chip
              label={t.wlWithdrawAll}
              onPress={() => {
                setAmount(String(Math.floor(available)));
                setAmountError(null);
              }}
            />
          </View>
        </View>
        <Input
          label={t.wlCard}
          value={groupCard(card)}
          onChangeText={(v) => {
            setCard(digits(v).slice(0, 16));
            setCardError(null);
          }}
          keyboardType="number-pad"
          inputMode="numeric"
          placeholder="0000 0000 0000 0000"
          maxLength={19}
          icon="card"
          error={cardError}
          hint={cardError ? undefined : t.wlCardHint}
          editable={!busy}
        />
        <Button label={t.wlWithdrawSend} onPress={submit} loading={busy} disabled={busy} fullWidth />
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  helper: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  flex: { flex: 1 },
});
