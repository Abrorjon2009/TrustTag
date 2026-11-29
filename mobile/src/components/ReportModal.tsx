import React, { useState } from 'react';
import { View, Text, Modal, TouchableOpacity, TextInput, StyleSheet, ScrollView, ActivityIndicator, Alert, Image } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import { THEME } from '../theme';
import { useAuth } from '../context/AuthContext';
import { api } from '../api/client';

interface ReportModalProps {
  tradeSessionId: string | null;
  visible: boolean;
  onClose: () => void;
  onReportFiled: () => void;
}

const REPORT_REASONS = [
  { code: 'CUSTOMER_WITHDREW_AFTER_DELIVERY', label: 'Xaridor mahsulotni olib, pulni qaytarib oldi' },
  { code: 'CUSTOMER_REFUSES_CONFIRMATION', label: 'Xaridor mahsulotni oldi, lekin "Oldim" tugmasini bosmayapti' },
  { code: 'SELLER_DISAPPEARED_AFTER_DEPOSIT', label: 'Sotuvchi pul kiritilgandan keyin aloqaga chiqmayapti' },
  { code: 'FAKE_OR_DAMAGED_PRODUCT', label: 'Mahsulot soxta, buzilgan yoki tavsifga mos emas' },
  { code: 'PRESSURE_PAY_OUTSIDE_APP', label: 'Sotuvchi ilovadan tashqarida to\'lashni talab qilmoqda' },
  { code: 'HARASSMENT_OR_SCAM', label: 'Haqorat / Firibgarlik urinishi' },
];

export const ReportModal: React.FC<ReportModalProps> = ({
  tradeSessionId,
  visible,
  onClose,
  onReportFiled,
}) => {
  const { currentUser } = useAuth();
  const [selectedReason, setSelectedReason] = useState(REPORT_REASONS[0].code);
  const [description, setDescription] = useState('');
  const [evidenceUrls, setEvidenceUrls] = useState<string[]>([]);
  const [isUploading, setIsUploading] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handlePickEvidence = async () => {
    try {
      const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!perm.granted) {
        Alert.alert('Ruxsat kerak', 'Dalil rasmlarini yuklash uchun galereyaga ruxsat bering.');
        return;
      }
      const res = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ImagePicker.MediaTypeOptions.Images,
        allowsMultipleSelection: true,
        quality: 0.8,
      });
      if (!res.canceled && res.assets?.length) {
        setIsUploading(true);
        try {
          for (const asset of res.assets) {
            const uploaded = await api.uploadImage(asset.uri, asset.fileName || 'evidence.jpg');
            setEvidenceUrls((prev) => [...prev, uploaded.url]);
          }
        } catch (err) {
          Alert.alert('Xatolik', 'Rasmni yuklashda xatolik yuz berdi.');
        } finally {
          setIsUploading(false);
        }
      }
    } catch (e) {
      console.error('Evidence pick error:', e);
    }
  };

  const handleClose = () => {
    setDescription('');
    setEvidenceUrls([]);
    setSelectedReason(REPORT_REASONS[0].code);
    onClose();
  };

  const handleSubmitReport = async () => {
    if (!tradeSessionId || !currentUser) return;
    if (!description.trim()) {
      Alert.alert('Diqqat', 'Iltimos, vaziyatni batafsil tushuntirib yozing.');
      return;
    }

    setIsSubmitting(true);
    try {
      await api.fileDispute({
        tradeSessionId,
        reporterId: currentUser.id,
        reasonCode: selectedReason,
        description: description.trim(),
        evidenceUrls,
      });

      Alert.alert(
        'Shikoyat Yuborildi!',
        'Savdo tekshiruvga o\'tkazildi, mablag\'lar muzlatildi va administratorlar holatni ko\'rib chiqadi.'
      );
      onReportFiled();
      handleClose();
    } catch (err: any) {
      Alert.alert('Xatolik', `Shikoyat yuborib bo'lmadi: ${err.message}`);
    } finally {
      setIsSubmitting(false);
    }
  };

  if (!visible) return null;

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={handleClose}>
      <View style={styles.overlay}>
        <View style={styles.sheet}>
          {/* Header */}
          <View style={styles.header}>
            <View>
              <Text style={styles.title}>🚨 Shikoyat Yuborish</Text>
              <Text style={styles.subtitle}>Administratorlar mablag'ni muzlatib, dalillarni tekshiradi</Text>
            </View>
            <TouchableOpacity onPress={handleClose} style={styles.closeBtn}>
              <Ionicons name="close" size={22} color={THEME.colors.textPrimary} />
            </TouchableOpacity>
          </View>

          <ScrollView style={styles.body} showsVerticalScrollIndicator={false}>
            {/* Reason Selection */}
            <Text style={styles.sectionLabel}>Sababni tanlang *</Text>
            {REPORT_REASONS.map((r) => {
              const isSelected = selectedReason === r.code;
              return (
                <TouchableOpacity
                  key={r.code}
                  style={[styles.reasonOption, isSelected && styles.reasonOptionActive]}
                  onPress={() => setSelectedReason(r.code)}
                >
                  <Ionicons
                    name={isSelected ? 'radio-button-on' : 'radio-button-off'}
                    size={18}
                    color={isSelected ? THEME.colors.alertRed : THEME.colors.textMuted}
                    style={{ marginRight: 8 }}
                  />
                  <Text style={[styles.reasonText, isSelected && styles.reasonTextActive]}>
                    {r.label}
                  </Text>
                </TouchableOpacity>
              );
            })}

            {/* Description */}
            <Text style={styles.sectionLabel}>Batafsil izoh *</Text>
            <TextInput
              style={styles.textArea}
              placeholder="Nima bo'lganini, vaqti va chatdagi kelishuvlarni aniq yozing..."
              multiline
              numberOfLines={4}
              value={description}
              onChangeText={setDescription}
            />

            {/* Evidence attachment */}
            <Text style={styles.sectionLabel}>Dalil Rasmlari (Skrinshot, chek, mahsulot rasmi)</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginVertical: 6 }}>
              <TouchableOpacity
                style={styles.uploadBox}
                onPress={handlePickEvidence}
                disabled={isUploading}
              >
                {isUploading ? (
                  <ActivityIndicator size="small" color={THEME.colors.alertRed} />
                ) : (
                  <>
                    <Ionicons name="camera-outline" size={22} color={THEME.colors.alertRed} />
                    <Text style={{ fontSize: 10, fontWeight: '700', color: THEME.colors.alertRed, marginTop: 2 }}>
                      + Rasm
                    </Text>
                  </>
                )}
              </TouchableOpacity>
              {evidenceUrls.map((url, idx) => (
                <View key={idx} style={styles.evidenceThumbBox}>
                  <Image source={{ uri: url }} style={styles.evidenceThumb} />
                  <TouchableOpacity
                    style={styles.removeEvidenceBtn}
                    onPress={() => setEvidenceUrls((prev) => prev.filter((_, i) => i !== idx))}
                  >
                    <Ionicons name="close" size={12} color="#FFF" />
                  </TouchableOpacity>
                </View>
              ))}
            </ScrollView>

            <View style={styles.warningBox}>
              <Ionicons name="alert-circle-outline" size={18} color={THEME.colors.alertRed} />
              <Text style={styles.warningText}>
                Shikoyat yuborilganda Markaziy Xavfsiz Hisobdagi yoki ayblanuvchining balansidagi mablag' darhol muzlatiladi.
              </Text>
            </View>
          </ScrollView>

          {/* Submit Button */}
          <TouchableOpacity
            style={[styles.submitBtn, (isSubmitting || isUploading) && { opacity: 0.6 }]}
            onPress={handleSubmitReport}
            disabled={isSubmitting || isUploading}
          >
            {isSubmitting ? (
              <ActivityIndicator color="#FFF" />
            ) : (
              <Text style={styles.submitBtnText}>Administratorga Yuborish</Text>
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
    backgroundColor: 'rgba(0,0,0,0.6)',
    justifyContent: 'flex-end',
  },
  sheet: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: THEME.borderRadius.xl,
    borderTopRightRadius: THEME.borderRadius.xl,
    maxHeight: '85%',
    padding: 18,
    width: '100%',
    maxWidth: 440,
    alignSelf: 'center',
    ...THEME.shadows.float,
  },
  uploadBox: {
    width: 68,
    height: 68,
    borderRadius: 10,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: THEME.colors.alertRed,
    backgroundColor: THEME.colors.alertRedLight,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 10,
  },
  evidenceThumbBox: {
    width: 68,
    height: 68,
    borderRadius: 10,
    overflow: 'hidden',
    position: 'relative',
    marginRight: 10,
  },
  evidenceThumb: {
    width: '100%',
    height: '100%',
  },
  removeEvidenceBtn: {
    position: 'absolute',
    top: 3,
    right: 3,
    width: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: THEME.colors.alertRed,
    justifyContent: 'center',
    alignItems: 'center',
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 12,
  },
  title: {
    fontSize: 18,
    fontWeight: '800',
    color: THEME.colors.alertRed,
  },
  subtitle: {
    fontSize: 12,
    color: THEME.colors.textSecondary,
    marginTop: 2,
  },
  closeBtn: {
    padding: 4,
  },
  body: {
    marginBottom: 14,
  },
  sectionLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: THEME.colors.textSecondary,
    marginTop: 10,
    marginBottom: 6,
  },
  reasonOption: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 10,
    borderRadius: THEME.borderRadius.sm,
    backgroundColor: THEME.colors.canvasBg,
    marginBottom: 6,
  },
  reasonOptionActive: {
    backgroundColor: THEME.colors.alertRedLight,
    borderWidth: 1,
    borderColor: THEME.colors.alertRed,
  },
  reasonText: {
    fontSize: 12,
    color: THEME.colors.textPrimary,
    flex: 1,
  },
  reasonTextActive: {
    color: THEME.colors.alertRed,
    fontWeight: '700',
  },
  textArea: {
    borderWidth: 1,
    borderColor: THEME.colors.borderMedium,
    borderRadius: THEME.borderRadius.sm,
    padding: 10,
    fontSize: 13,
    height: 80,
    textAlignVertical: 'top',
    backgroundColor: '#FFF',
  },
  input: {
    borderWidth: 1,
    borderColor: THEME.colors.borderMedium,
    borderRadius: THEME.borderRadius.sm,
    paddingHorizontal: 10,
    paddingVertical: 8,
    fontSize: 13,
    backgroundColor: '#FFF',
  },
  warningBox: {
    flexDirection: 'row',
    backgroundColor: THEME.colors.alertRedLight,
    padding: 12,
    borderRadius: THEME.borderRadius.sm,
    marginTop: 14,
    gap: 8,
    alignItems: 'center',
  },
  warningText: {
    flex: 1,
    fontSize: 11,
    color: THEME.colors.alertRed,
    lineHeight: 15,
  },
  submitBtn: {
    backgroundColor: THEME.colors.alertRed,
    height: 46,
    borderRadius: THEME.borderRadius.pill,
    justifyContent: 'center',
    alignItems: 'center',
  },
  submitBtnText: {
    color: '#FFF',
    fontSize: 14,
    fontWeight: '800',
  },
});

