import React, { useEffect, useState } from 'react';
import {
  StyleSheet,
  Text,
  View,
  Modal,
  TouchableOpacity,
  ActivityIndicator,
  Linking,
  Alert,
  ScrollView,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { THEME } from '../theme';
import { formatPrice } from '../utils/formatters';
import { api, ApiError } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useTranslation } from '../locales/i18n';

interface PaymentModalProps {
  visible: boolean;
  amount: number;
  /** Set when paying for a trade (escrow deposit); omitted for wallet top-up. */
  tradeSessionId?: string;
  onClose: () => void;
  onPaymentSuccess: () => void;
}

type PaymentMethod = 'WALLET' | 'PAYME' | 'CLICK';

export const PaymentModal: React.FC<PaymentModalProps> = ({
  visible,
  amount,
  tradeSessionId,
  onClose,
  onPaymentSuccess,
}) => {
  const { currentUser } = useAuth();
  const { t } = useTranslation();
  const isTradePayment = !!tradeSessionId;

  const [selectedMethod, setSelectedMethod] = useState<PaymentMethod>(isTradePayment ? 'WALLET' : 'PAYME');
  const [isProcessing, setIsProcessing] = useState(false);

  // Reset the default method each time the modal opens.
  useEffect(() => {
    if (visible) setSelectedMethod(isTradePayment ? 'WALLET' : 'PAYME');
  }, [visible, isTradePayment]);

  const errorMessage = (err: ApiError): string => {
    switch (err.code) {
      case 'PROVIDER_NOT_CONFIGURED':
        return t.payProviderUnavailable;
      case 'TOPUP_DISABLED':
        return t.payTopupDisabled;
      case 'TOPUP_LIMIT':
        return t.payTopupLimit;
      case 'INSUFFICIENT_FUNDS':
        return t.payInsufficient;
      default:
        return err.message || t.payErrorGeneric;
    }
  };

  const handleExecutePayment = async () => {
    if (!currentUser || isProcessing) return;
    setIsProcessing(true);
    try {
      if (isTradePayment) {
        const res = await api.initiatePayment(tradeSessionId!, selectedMethod);
        if (res?.paymentUrl) {
          // External checkout (Payme/Click): status updates arrive via webhook + socket.
          await Linking.openURL(res.paymentUrl);
          Alert.alert(t.payRedirectTitle, t.payRedirectBody);
          onClose();
          return;
        }
        Alert.alert(t.successTitle, t.payDepositSuccess.replace('{amount}', formatPrice(amount)));
      } else {
        const res = await api.topupWallet(currentUser.id, amount, selectedMethod);
        if (res?.paymentUrl) {
          await Linking.openURL(res.paymentUrl);
          onClose();
          return;
        }
        Alert.alert(t.successTitle, t.payTopupSuccess.replace('{amount}', formatPrice(amount)));
      }
      onPaymentSuccess();
      onClose();
    } catch (err) {
      Alert.alert(t.payErrorTitle, errorMessage(err as ApiError));
    } finally {
      setIsProcessing(false);
    }
  };

  const methods: { id: PaymentMethod; icon: keyof typeof Ionicons.glyphMap; iconColor: string; bg: string; title: string; desc: string }[] = [
    ...(isTradePayment
      ? [{ id: 'WALLET' as const, icon: 'wallet' as const, iconColor: THEME.colors.primary, bg: '#FFF2EB', title: t.payMethodWallet, desc: t.payMethodWalletDesc }]
      : []),
    { id: 'PAYME', icon: 'flash', iconColor: '#0284C7', bg: '#E0F2FE', title: 'Payme', desc: t.payMethodPaymeDesc },
    { id: 'CLICK', icon: 'checkmark-done', iconColor: '#16A34A', bg: '#DCFCE7', title: 'Click', desc: t.payMethodClickDesc },
  ];

  return (
    <Modal visible={visible} animationType="slide" transparent={true} onRequestClose={onClose}>
      <View style={styles.overlay}>
        <View style={styles.container}>
          {/* Header */}
          <View style={styles.header}>
            <View>
              <Text style={styles.title}>{isTradePayment ? t.payTitle : t.payTopupTitle}</Text>
              <Text style={styles.subtitle}>{t.paySubtitle}</Text>
            </View>
            <TouchableOpacity onPress={onClose} style={styles.closeBtn}>
              <Ionicons name="close" size={24} color="#6B7280" />
            </TouchableOpacity>
          </View>

          {/* Amount Badge */}
          <View style={styles.amountBox}>
            <Text style={styles.amountLabel}>{t.payAmountLabel}</Text>
            <Text style={styles.amountVal}>{formatPrice(amount)}</Text>
            {isTradePayment && (
              <View style={styles.shieldRow}>
                <Ionicons name="shield-checkmark" size={14} color="#16A34A" />
                <Text style={styles.shieldText}>{t.payShieldNote}</Text>
              </View>
            )}
          </View>

          <ScrollView style={styles.methodList} showsVerticalScrollIndicator={false}>
            {methods.map((m) => {
              const active = selectedMethod === m.id;
              return (
                <TouchableOpacity
                  key={m.id}
                  style={[styles.methodCard, active && styles.methodCardActive]}
                  onPress={() => setSelectedMethod(m.id)}
                >
                  <View style={styles.methodLeft}>
                    <View style={[styles.methodIconBox, { backgroundColor: m.bg }]}>
                      <Ionicons name={m.icon} size={22} color={m.iconColor} />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.methodTitle}>{m.title}</Text>
                      <Text style={styles.methodDesc}>{m.desc}</Text>
                    </View>
                  </View>
                  <Ionicons
                    name={active ? 'radio-button-on' : 'radio-button-off'}
                    size={20}
                    color={active ? THEME.colors.primary : '#9CA3AF'}
                  />
                </TouchableOpacity>
              );
            })}
          </ScrollView>

          {/* Action Button */}
          <TouchableOpacity
            style={[styles.payBtn, isProcessing && { opacity: 0.7 }]}
            onPress={handleExecutePayment}
            disabled={isProcessing}
          >
            {isProcessing ? (
              <ActivityIndicator color="#FFFFFF" />
            ) : (
              <Text style={styles.payBtnText}>
                {(isTradePayment ? t.payBtnDeposit : t.payBtnTopup).replace('{amount}', formatPrice(amount))}
              </Text>
            )}
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'flex-end',
  },
  container: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: 20,
    maxHeight: '90%',
    width: '100%',
    maxWidth: 440,
    alignSelf: 'center',
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
  },
  title: {
    fontSize: 18,
    fontWeight: '800',
    color: '#111827',
  },
  subtitle: {
    fontSize: 12,
    color: '#6B7280',
    marginTop: 2,
  },
  closeBtn: {
    padding: 4,
  },
  amountBox: {
    backgroundColor: '#F8FAFC',
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    marginBottom: 16,
  },
  amountLabel: {
    fontSize: 12,
    color: '#64748B',
    fontWeight: '600',
  },
  amountVal: {
    fontSize: 24,
    fontWeight: '900',
    color: THEME.colors.primary,
    marginVertical: 4,
  },
  shieldRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 4,
  },
  shieldText: {
    fontSize: 11,
    color: '#16A34A',
    fontWeight: '600',
  },
  methodList: {
    maxHeight: 320,
  },
  methodCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 14,
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: '#E2E8F0',
    marginBottom: 10,
    backgroundColor: '#FFFFFF',
  },
  methodCardActive: {
    borderColor: THEME.colors.primary,
    backgroundColor: '#FFFBF9',
  },
  methodLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    flex: 1,
  },
  methodIconBox: {
    width: 40,
    height: 40,
    borderRadius: 10,
    justifyContent: 'center',
    alignItems: 'center',
  },
  methodTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: '#1E293B',
  },
  methodDesc: {
    fontSize: 11,
    color: '#64748B',
    marginTop: 2,
  },
  payBtn: {
    backgroundColor: THEME.colors.primary,
    height: 52,
    borderRadius: 14,
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: 14,
    shadowColor: THEME.colors.primary,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 4,
  },
  payBtnText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '800',
  },
});

