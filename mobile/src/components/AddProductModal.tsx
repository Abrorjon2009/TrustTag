// Sell flow (phase 5.9). Photo-first: the screen opens on one big photo tap area,
// then a single scrolling form. No numbered steps; the saffron button label carries
// the progress ("Add photos" -> "Publish"). A live feed-card preview sits in a side
// column on wide web windows and behind a "Preview" toggle everywhere else.
import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  View,
  useWindowDimensions,
} from 'react-native';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Product } from '../types';
import { api } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useLocation } from '../context/LocationContext';
import { useTranslation } from '../locales/i18n';
import { Icon, IconName, motion, useTheme } from '../design';
import { Button, Chip, IconButton, Input, ListRow, Sheet, Text, useToast } from './ui';
import { ProductCard } from './ProductCard';
import { WebModalFrame } from './WebModalFrame';

interface AddProductModalProps {
  visible: boolean;
  editingProduct?: Product | null;
  onClose: () => void;
  onProductCreated: () => void;
}

type ProductType = 'PHYSICAL' | 'ONLINE';
type Condition = 'BRAND_NEW' | 'LIKE_NEW' | 'USED_GOOD' | 'USED_FAIR';
type PricingType = 'FIXED' | 'NEGOTIABLE' | 'TRADE_SWAP';
type DeliveryPayer = 'FREE_DELIVERY' | 'BUYER_PAYS' | 'NEGOTIABLE';
type PickerKind = 'region' | 'district' | 'city';

// Category ids are stored as-is on the product; labels come from i18n.
const CATEGORIES = [
  { id: 'Electronics', key: 'catElectronics' },
  { id: 'Phones & Tablets', key: 'catPhones' },
  { id: 'Computers', key: 'catLaptops' },
  { id: 'Gaming & Digital Accounts', key: 'catGaming' },
  { id: 'Online Only', key: 'catDigital' },
  { id: 'Home & Appliances', key: 'catHome' },
  { id: 'Clothing & Accessories', key: 'catFashion' },
  { id: 'Vehicles & Parts', key: 'catMotors' },
] as const;

const CONDITIONS: { id: Condition; key: string }[] = [
  { id: 'BRAND_NEW', key: 'condNew' },
  { id: 'LIKE_NEW', key: 'condLikeNew' },
  { id: 'USED_GOOD', key: 'condGood' },
  { id: 'USED_FAIR', key: 'condFair' },
];

const PRICING: { id: PricingType; key: string }[] = [
  { id: 'FIXED', key: 'fixedPrice' },
  { id: 'NEGOTIABLE', key: 'negotiable' },
  { id: 'TRADE_SWAP', key: 'tradeSwap' },
];

const METHODS: { id: string; key: string; icon: IconName }[] = [
  { id: 'IN_PERSON_MEETUP', key: 'pdMethodMeetup', icon: 'user' },
  { id: 'COURIER', key: 'pdMethodCourier', icon: 'truck' },
  { id: 'POST_MAIL', key: 'pdMethodPost', icon: 'package' },
];

const PAYERS: { id: DeliveryPayer; key: string }[] = [
  { id: 'FREE_DELIVERY', key: 'pdPayerFree' },
  { id: 'BUYER_PAYS', key: 'pdPayerBuyer' },
  { id: 'NEGOTIABLE', key: 'pdPayerNegotiable' },
];

/** Wide web windows get the two-column layout with a sticky preview. */
const WIDE_BREAKPOINT = 960;
const MAX_PHOTOS = 8;

const groupDigits = (digits: string) => digits.replace(/\B(?=(\d{3})+(?!\d))/g, ' ');

const Field: React.FC<{ label: string; gap: number; children: React.ReactNode }> = ({ label, gap, children }) => (
  <View style={{ gap }}>
    <Text variant="label" tone="muted">
      {label}
    </Text>
    {children}
  </View>
);

export const AddProductModal: React.FC<AddProductModalProps> = ({
  visible,
  editingProduct,
  onClose,
  onProductCreated,
}) => {
  const { t } = useTranslation();
  const tr = t as unknown as Record<string, string>;
  const { colors, fonts, radii, space } = useTheme();
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const { width } = useWindowDimensions();
  const wide = Platform.OS === 'web' && width >= WIDE_BREAKPOINT;
  const { currentUser } = useAuth();
  const { regions } = useLocation();

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState('Electronics');
  const [subcategory, setSubcategory] = useState('Phones & Tablets');
  const [price, setPrice] = useState(''); // digits only
  const [pricingType, setPricingType] = useState<PricingType>('FIXED');
  const [showPhone, setShowPhone] = useState(true);
  const [showEmail, setShowEmail] = useState(false);
  const [images, setImages] = useState<string[]>([]);
  const [productType, setProductType] = useState<ProductType>('PHYSICAL');
  const [condition, setCondition] = useState<Condition>('LIKE_NEW');
  // null = "first available" so the form never resets when regions finish loading.
  const [itemRegionId, setItemRegionId] = useState<number | null>(null);
  const [itemDistrictId, setItemDistrictId] = useState<number | null>(null);
  const [itemCityId, setItemCityId] = useState<number | null>(null);
  const [isWholeCountry, setIsWholeCountry] = useState(true);
  const [reachRegionIds, setReachRegionIds] = useState<number[]>([]);
  const [deliveryPayer, setDeliveryPayer] = useState<DeliveryPayer>('BUYER_PAYS');
  const [deliveryMethods, setDeliveryMethods] = useState<string[]>(['IN_PERSON_MEETUP', 'COURIER']);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [attempted, setAttempted] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [previewOpen, setPreviewOpen] = useState(false);
  const [picker, setPicker] = useState<PickerKind | null>(null);

  const resetForm = () => {
    setTitle('');
    setDescription('');
    setCategory('Electronics');
    setSubcategory('Phones & Tablets');
    setPrice('');
    setPricingType('FIXED');
    setShowPhone(true);
    setShowEmail(false);
    setImages([]);
    setProductType('PHYSICAL');
    setCondition('LIKE_NEW');
    setItemRegionId(null);
    setItemDistrictId(null);
    setItemCityId(null);
    setIsWholeCountry(true);
    setReachRegionIds([]);
    setDeliveryPayer('BUYER_PAYS');
    setDeliveryMethods(['IN_PERSON_MEETUP', 'COURIER']);
  };

  useEffect(() => {
    if (!visible) return;
    setAttempted(false);
    setSubmitError('');
    setPreviewOpen(false);
    setPicker(null);
    if (!editingProduct) {
      resetForm();
      return;
    }
    const p = editingProduct;
    setTitle(p.title || '');
    setDescription(p.description || '');
    setCategory(p.category || 'Electronics');
    setSubcategory(p.subcategory || 'General');
    setPrice(p.price ? String(Math.round(p.price)) : '');
    setPricingType((p.pricingType as PricingType) || 'FIXED');
    setShowPhone(p.showPhone ?? true);
    setShowEmail(p.showEmail ?? false);
    setImages(Array.isArray(p.images) ? p.images : []);
    setProductType((p.productType as ProductType) || 'PHYSICAL');
    setCondition(p.condition && p.condition !== 'FOR_PARTS' ? p.condition : 'LIKE_NEW');
    setItemRegionId(p.itemRegionId ?? null);
    setItemDistrictId(p.itemDistrictId ?? null);
    setItemCityId(p.itemCityId ?? null);
    setIsWholeCountry(p.deliveryScope !== 'CUSTOM');
    setReachRegionIds((p.deliveryReach ?? []).map((r) => r.regionId).filter(Boolean) as number[]);
    setDeliveryPayer((p.deliveryPayer as DeliveryPayer) || 'BUYER_PAYS');
    setDeliveryMethods(
      p.deliveryMethods?.length
        ? p.deliveryMethods.filter((m) => m !== 'ONLINE_DELIVERY')
        : ['IN_PERSON_MEETUP']
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, editingProduct]);

  // Effective location: the chosen ids, falling back to the first option at each level.
  const region = regions.find((r) => r.id === itemRegionId) ?? regions[0];
  const district = region?.districts?.find((d) => d.id === itemDistrictId) ?? region?.districts?.[0];
  const city = district?.cities?.find((c) => c.id === itemCityId) ?? district?.cities?.[0];

  const isPhysical = productType === 'PHYSICAL';
  const cleanedPrice = parseFloat(price.replace(/[^\d.]/g, ''));

  const errors = {
    photos: images.length === 0 ? t.spErrPhotos : '',
    title: !title.trim() ? t.spErrTitle : '',
    price: isNaN(cleanedPrice) || cleanedPrice <= 0 ? t.spErrPrice : '',
    description: !description.trim() ? t.spErrDesc : '',
  };
  const firstError = errors.photos || errors.title || errors.price || errors.description;
  const shownError = (key: keyof typeof errors) => (attempted ? errors[key] : '');

  const pickImages = async () => {
    if (isUploading || images.length >= MAX_PHOTOS) return;
    try {
      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) {
        toast.show(t.spPhotoPermission, { tone: 'danger' });
        return;
      }
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsMultipleSelection: true,
        selectionLimit: MAX_PHOTOS - images.length,
        quality: 0.8,
      });
      if (result.canceled || !result.assets?.length) return;

      setIsUploading(true);
      let failed = 0;
      for (const asset of result.assets.slice(0, MAX_PHOTOS - images.length)) {
        try {
          const uploaded = await api.uploadImage(asset.uri, asset.fileName || 'product.jpg');
          if (uploaded?.url) setImages((prev) => [...prev, uploaded.url]);
          else failed += 1;
        } catch {
          failed += 1;
        }
      }
      if (failed > 0) toast.show(t.spUploadError, { tone: 'danger' });
    } catch {
      toast.show(t.spUploadError, { tone: 'danger' });
    } finally {
      setIsUploading(false);
    }
  };

  const makeCover = (index: number) => {
    if (index === 0) return;
    setImages((prev) => [prev[index], ...prev.filter((_, i) => i !== index)]);
  };

  const removeImage = (index: number) => {
    setImages((prev) => prev.filter((_, i) => i !== index));
  };

  const toggleMethod = (id: string) => {
    setDeliveryMethods((prev) => (prev.includes(id) ? prev.filter((m) => m !== id) : [...prev, id]));
  };

  const toggleReachRegion = (id: number) => {
    setReachRegionIds((prev) => (prev.includes(id) ? prev.filter((r) => r !== id) : [...prev, id]));
  };

  const handleSubmit = async () => {
    if (images.length === 0) {
      pickImages();
      return;
    }
    setAttempted(true);
    setSubmitError('');
    if (firstError) {
      setPreviewOpen(false);
      toast.show(firstError, { tone: 'danger' });
      return;
    }
    if (!currentUser) {
      setSubmitError(t.spErrAuth);
      return;
    }

    setIsSubmitting(true);
    try {
      const payload: any = {
        sellerId: currentUser.id,
        title: title.trim(),
        description: description.trim(),
        category,
        subcategory,
        productType,
        condition: isPhysical ? condition : null,
        price: cleanedPrice,
        pricingType,
        showPhone,
        showEmail,
        images,
        deliveryPayer,
        deliveryMethods: isPhysical ? deliveryMethods : ['ONLINE_DELIVERY'],
      };

      if (!isPhysical) {
        payload.deliveryScope = 'ONLINE_ONLY';
      } else {
        const custom = !isWholeCountry && reachRegionIds.length > 0;
        payload.deliveryScope = custom ? 'CUSTOM' : 'WHOLE_COUNTRY';
        if (custom) {
          payload.customReach = reachRegionIds.map((regionId) => ({ regionId, isEntireRegion: true }));
        }
        payload.itemRegionId = region?.id ?? null;
        payload.itemDistrictId = district?.id ?? null;
        payload.itemCityId = city?.id ?? null;
      }

      if (editingProduct) {
        await api.updateProduct(editingProduct.id, payload);
        toast.show(t.spUpdated, { tone: 'success' });
      } else {
        await api.createProduct(payload);
        toast.show(t.spCreated, { tone: 'success' });
        resetForm();
      }
      onProductCreated();
      onClose();
    } catch (err: any) {
      const msg = err?.message || t.spSaveError;
      setSubmitError(msg);
      toast.show(msg, { tone: 'danger' });
    } finally {
      setIsSubmitting(false);
    }
  };

  // ---- Preview -----------------------------------------------------------------

  const draft = useMemo(
    () =>
      ({
        id: editingProduct?.id ?? 'draft',
        sellerId: currentUser?.id ?? '',
        title: title.trim() || t.spPreviewUntitled,
        description,
        category,
        subcategory,
        productType,
        condition: isPhysical ? condition : null,
        price: isNaN(cleanedPrice) ? 0 : cleanedPrice,
        pricingType,
        showPhone,
        showEmail,
        deliveryScope: isPhysical ? (isWholeCountry ? 'WHOLE_COUNTRY' : 'CUSTOM') : 'ONLINE_ONLY',
        deliveryPayer,
        deliveryMethods,
        status: 'AVAILABLE',
        images,
        createdAt: editingProduct?.createdAt ?? new Date().toISOString(),
        seller: {
          id: currentUser?.id ?? '',
          fullName: currentUser?.fullName ?? '',
          isPhoneVerified: false,
          successfulSalesCount: 0,
        },
      }) as unknown as Product,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [title, description, category, productType, condition, cleanedPrice, pricingType, images, currentUser, isWholeCountry, t]
  );

  const previewMeta = [
    isPhysical ? tr[CONDITIONS.find((c) => c.id === condition)?.key ?? ''] : t.pdMethodOnline,
    isPhysical ? city?.name || district?.name || region?.name : null,
    tr[PRICING.find((p) => p.id === pricingType)?.key ?? ''],
  ]
    .filter(Boolean)
    .join(' · ');

  const renderPreview = () => (
    <View style={{ gap: space.md }}>
      <Text variant="label" tone="muted">
        {t.spPreviewNote}
      </Text>
      <View style={{ width: 220, maxWidth: '100%' }}>
        <ProductCard product={draft} onPress={() => {}} />
      </View>
      <Text variant="small" tone="muted">
        {previewMeta}
      </Text>
    </View>
  );

  // ---- Photos ------------------------------------------------------------------

  const renderPhotos = () => {
    if (images.length === 0) {
      return (
        <View style={{ gap: space.xs }}>
          <Pressable
            onPress={pickImages}
            disabled={isUploading}
            accessibilityRole="button"
            accessibilityLabel={t.spAddPhotos}
            style={({ pressed }) => [
              styles.dropZone,
              {
                borderColor: shownError('photos') ? colors.danger : colors.lineStrong,
                borderRadius: radii.lg,
                backgroundColor: pressed ? colors.line : colors.surface,
                gap: space.sm,
                padding: space.xl,
              },
            ]}
          >
            {isUploading ? (
              <>
                <ActivityIndicator color={colors.ink} />
                <Text variant="small" tone="muted" align="center">
                  {t.spUploading}
                </Text>
              </>
            ) : (
              <>
                <Icon name="camera" size={36} color={colors.ink} />
                <Text variant="heading" align="center">
                  {t.spAddPhotos}
                </Text>
                <Text variant="small" tone="muted" align="center">
                  {t.spPhotosHint}
                </Text>
              </>
            )}
          </Pressable>
          {shownError('photos') ? (
            <Text variant="small" tone="danger">
              {shownError('photos')}
            </Text>
          ) : null}
        </View>
      );
    }

    return (
      <View style={{ gap: space.sm }}>
        <View style={[styles.cover, { borderRadius: radii.lg, backgroundColor: colors.line }]}>
          <Image
            source={{ uri: images[0] }}
            style={StyleSheet.absoluteFill}
            contentFit="cover"
            transition={motion.imageFade}
            accessibilityIgnoresInvertColors
          />
          <View
            style={[
              styles.coverTag,
              { backgroundColor: colors.ink, borderRadius: radii.pill, top: space.md, left: space.md },
            ]}
          >
            <Text variant="small" tone="onInk">
              {t.spCover}
            </Text>
          </View>
        </View>

        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space.sm }}>
          {images.map((uri, index) => (
            <View key={`${uri}-${index}`} style={styles.thumbWrap}>
              <Pressable
                onPress={() => makeCover(index)}
                accessibilityRole="button"
                accessibilityLabel={index === 0 ? t.spCover : t.spMakeCover}
                accessibilityState={{ selected: index === 0 }}
                style={[
                  styles.thumb,
                  {
                    borderRadius: radii.md,
                    backgroundColor: colors.line,
                    borderColor: index === 0 ? colors.ink : 'transparent',
                  },
                ]}
              >
                <Image source={{ uri }} style={StyleSheet.absoluteFill} contentFit="cover" />
              </Pressable>
              <Pressable
                onPress={() => removeImage(index)}
                hitSlop={12}
                accessibilityRole="button"
                accessibilityLabel={t.spRemovePhoto}
                style={[styles.thumbRemove, { backgroundColor: colors.ink }]}
              >
                <Icon name="close" size={14} color={colors.onInk} />
              </Pressable>
            </View>
          ))}
          {images.length < MAX_PHOTOS && (
          <Pressable
            onPress={pickImages}
            disabled={isUploading}
            accessibilityRole="button"
            accessibilityLabel={t.spAddMore}
            style={({ pressed }) => [
              styles.thumb,
              styles.addTile,
              {
                borderRadius: radii.md,
                borderColor: colors.lineStrong,
                backgroundColor: pressed ? colors.line : colors.surface,
              },
            ]}
          >
            {isUploading ? (
              <ActivityIndicator color={colors.ink} />
            ) : (
              <Icon name="plus" size={24} color={colors.ink} />
            )}
          </Pressable>
          )}
        </ScrollView>
        {images.length > 1 ? (
          <Text variant="small" tone="muted">
            {t.spReorderHint}
          </Text>
        ) : null}
      </View>
    );
  };

  // ---- Form --------------------------------------------------------------------

  const chipRow = { flexDirection: 'row' as const, flexWrap: 'wrap' as const, gap: space.sm };

  const renderForm = () => (
    <View style={{ gap: space.xxl }}>
      {renderPhotos()}

      <View style={chipRow}>
        <Chip label={t.spKindPhysical} icon="package" selected={isPhysical} onPress={() => setProductType('PHYSICAL')} />
        <Chip label={t.spKindOnline} icon="globe" selected={!isPhysical} onPress={() => setProductType('ONLINE')} />
      </View>

      <Input
        label={t.spTitleLabel}
        placeholder={t.spTitlePlaceholder}
        value={title}
        onChangeText={setTitle}
        maxLength={80}
        error={shownError('title') || undefined}
      />

      <View style={{ gap: space.sm }}>
        <Input
          label={t.spPriceLabel}
          placeholder="1 200 000"
          value={groupDigits(price)}
          onChangeText={(v) => setPrice(v.replace(/\D/g, '').slice(0, 12))}
          keyboardType="number-pad"
          inputMode="numeric"
          error={shownError('price') || undefined}
          style={{ fontFamily: fonts.bodyMedium, fontVariant: ['tabular-nums'] }}
          trailing={
            <Text variant="body" tone="muted">
              {t.uiCurrency}
            </Text>
          }
        />
        <View style={chipRow}>
          {PRICING.map((p) => (
            <Chip key={p.id} label={tr[p.key]} selected={pricingType === p.id} onPress={() => setPricingType(p.id)} />
          ))}
        </View>
      </View>

      <Field label={t.spCategory} gap={space.sm}>
        <View style={chipRow}>
          {CATEGORIES.map((c) => (
            <Chip key={c.id} label={tr[c.key]} selected={category === c.id} onPress={() => setCategory(c.id)} />
          ))}
        </View>
      </Field>

      {isPhysical ? (
        <Field label={t.spCondition} gap={space.sm}>
          <View style={chipRow}>
            {CONDITIONS.map((c) => (
              <Chip key={c.id} label={tr[c.key]} selected={condition === c.id} onPress={() => setCondition(c.id)} />
            ))}
          </View>
        </Field>
      ) : null}

      <Input
        label={t.spDescription}
        placeholder={t.spDescPlaceholder}
        value={description}
        onChangeText={setDescription}
        multiline
        maxLength={2000}
        error={shownError('description') || undefined}
        style={{ minHeight: 120, paddingVertical: space.md, textAlignVertical: 'top' }}
      />

      {isPhysical ? (
        <>
          <Field label={t.spLocation} gap={space.xs}>
            <View>
              <ListRow
                icon="pin"
                title={region?.name ?? '—'}
                subtitle={t.spRegion}
                chevron
                onPress={() => setPicker('region')}
              />
              <ListRow
                icon="pin"
                title={district?.name ?? '—'}
                subtitle={t.spDistrict}
                chevron
                onPress={() => setPicker('district')}
              />
              {district?.cities?.length ? (
                <ListRow
                  icon="pin"
                  title={city?.name ?? '—'}
                  subtitle={t.spCity}
                  chevron
                  onPress={() => setPicker('city')}
                />
              ) : null}
            </View>
          </Field>

          <Field label={t.spMethods} gap={space.sm}>
            <View style={chipRow}>
              {METHODS.map((m) => (
                <Chip
                  key={m.id}
                  label={tr[m.key]}
                  icon={deliveryMethods.includes(m.id) ? 'check' : m.icon}
                  selected={deliveryMethods.includes(m.id)}
                  onPress={() => toggleMethod(m.id)}
                />
              ))}
            </View>
          </Field>

          <Field label={t.spReach} gap={space.sm}>
            <View style={chipRow}>
              <Chip label={t.wholeCountry} selected={isWholeCountry} onPress={() => setIsWholeCountry(true)} />
              <Chip label={t.spReachCustom} selected={!isWholeCountry} onPress={() => setIsWholeCountry(false)} />
            </View>
            {!isWholeCountry ? (
              <View style={chipRow}>
                {regions.map((r) => (
                  <Chip
                    key={r.id}
                    label={r.name}
                    selected={reachRegionIds.includes(r.id)}
                    onPress={() => toggleReachRegion(r.id)}
                  />
                ))}
              </View>
            ) : null}
          </Field>

          <Field label={t.spPayer} gap={space.sm}>
            <View style={chipRow}>
              {PAYERS.map((p) => (
                <Chip
                  key={p.id}
                  label={tr[p.key]}
                  selected={deliveryPayer === p.id}
                  onPress={() => setDeliveryPayer(p.id)}
                />
              ))}
            </View>
          </Field>
        </>
      ) : (
        <View style={[styles.noteRow, { gap: space.sm }]}>
          <Icon name="info" size={18} color={colors.muted} />
          <Text variant="small" tone="muted" style={{ flex: 1 }}>
            {t.spOnlineNote}
          </Text>
        </View>
      )}

      <Field label={t.spContact} gap={space.xs}>
        <View>
          <ListRow
            icon="phone"
            title={t.spShowPhone}
            subtitle={t.spShowPhoneHint}
            onPress={() => setShowPhone((v) => !v)}
            trailing={
              <Switch
                value={showPhone}
                onValueChange={setShowPhone}
                trackColor={{ false: colors.lineStrong, true: colors.ink }}
                thumbColor={colors.surface}
                accessibilityLabel={t.spShowPhone}
              />
            }
          />
          <ListRow
            icon="mail"
            title={t.spShowEmail}
            subtitle={t.spShowEmailHint}
            onPress={() => setShowEmail((v) => !v)}
            trailing={
              <Switch
                value={showEmail}
                onValueChange={setShowEmail}
                trackColor={{ false: colors.lineStrong, true: colors.ink }}
                thumbColor={colors.surface}
                accessibilityLabel={t.spShowEmail}
              />
            }
          />
        </View>
      </Field>
    </View>
  );

  // ---- Location picker sheet -----------------------------------------------------

  const pickerOptions: { id: number; name: string }[] =
    picker === 'region'
      ? regions
      : picker === 'district'
        ? region?.districts ?? []
        : picker === 'city'
          ? district?.cities ?? []
          : [];
  const pickerSelected = picker === 'region' ? region?.id : picker === 'district' ? district?.id : city?.id;
  const pickerTitle = picker === 'region' ? t.spRegion : picker === 'district' ? t.spDistrict : t.spCity;

  const choose = (id: number) => {
    if (picker === 'region') {
      setItemRegionId(id);
      setItemDistrictId(null);
      setItemCityId(null);
    } else if (picker === 'district') {
      setItemDistrictId(id);
      setItemCityId(null);
    } else if (picker === 'city') {
      setItemCityId(id);
    }
    setPicker(null);
  };

  // ---- Shell -------------------------------------------------------------------

  const primaryLabel = images.length === 0 ? t.spAddPhotos : editingProduct ? t.spSave : t.spPublish;
  const showingPreview = !wide && previewOpen;

  const header = (
    <View
      style={[
        styles.topBar,
        {
          paddingTop: insets.top + space.xs,
          paddingHorizontal: space.sm,
          backgroundColor: colors.paper,
          borderBottomColor: colors.line,
        },
      ]}
    >
      <IconButton icon="close" accessibilityLabel={t.uiClose} onPress={onClose} />
      <Text variant="heading" numberOfLines={1} style={{ flex: 1, marginLeft: space.xs }}>
        {editingProduct ? t.spTitleEdit : t.spTitleNew}
      </Text>
      {!wide ? (
        <Button
          label={showingPreview ? t.spBackToForm : t.spPreview}
          icon={showingPreview ? 'edit' : 'eye'}
          variant="quiet"
          size="sm"
          onPress={() => setPreviewOpen((v) => !v)}
        />
      ) : null}
    </View>
  );

  const footer = (
    <View
      style={[
        styles.footer,
        {
          backgroundColor: colors.surface,
          borderTopColor: colors.line,
          paddingHorizontal: space.lg,
          paddingTop: space.md,
          paddingBottom: Math.max(insets.bottom, space.md),
          gap: space.sm,
        },
      ]}
    >
      {submitError ? (
        <Text variant="small" tone="danger">
          {submitError}
        </Text>
      ) : null}
      <Button
        label={primaryLabel}
        icon={images.length === 0 ? 'camera' : undefined}
        variant="primary"
        fullWidth
        loading={isSubmitting || isUploading}
        disabled={isSubmitting || isUploading}
        onPress={handleSubmit}
      />
    </View>
  );

  const sheet = (
    <Sheet visible={picker !== null} onClose={() => setPicker(null)} title={pickerTitle}>
      <ScrollView style={{ maxHeight: 420 }}>
        {pickerOptions.map((o) => (
          <ListRow
            key={o.id}
            title={o.name}
            onPress={() => choose(o.id)}
            trailing={o.id === pickerSelected ? <Icon name="check" size={20} color={colors.ink} /> : undefined}
          />
        ))}
      </ScrollView>
    </Sheet>
  );

  if (wide) {
    return (
      <Modal visible={visible} animationType="fade" transparent={false} onRequestClose={onClose}>
        <View style={[styles.flex, { backgroundColor: colors.paper }]}>
          {header}
          <View style={[styles.flex, styles.wideBody, { gap: space.xxxl, paddingHorizontal: space.lg }]}>
            <View style={[styles.flex, { maxWidth: 560 }]}>
              <ScrollView
                style={styles.flex}
                contentContainerStyle={{ paddingVertical: space.xl }}
                keyboardShouldPersistTaps="handled"
              >
                {renderForm()}
              </ScrollView>
              {footer}
            </View>
            <View style={{ width: 280, paddingTop: space.xl }}>{renderPreview()}</View>
          </View>
          {sheet}
        </View>
      </Modal>
    );
  }

  return (
    <Modal visible={visible} animationType="slide" transparent={false} onRequestClose={onClose}>
      <WebModalFrame>
        <View style={[styles.flex, { backgroundColor: colors.paper }]}>
          {header}
          <ScrollView
            style={styles.flex}
            contentContainerStyle={{ padding: space.lg, paddingBottom: space.xxl }}
            keyboardShouldPersistTaps="handled"
          >
            {showingPreview ? <View style={{ alignItems: 'center' }}>{renderPreview()}</View> : renderForm()}
          </ScrollView>
          {footer}
          {sheet}
        </View>
      </WebModalFrame>
    </Modal>
  );
};

const styles = StyleSheet.create({
  flex: { flex: 1 },
  topBar: { flexDirection: 'row', alignItems: 'center', minHeight: 56, borderBottomWidth: StyleSheet.hairlineWidth },
  footer: { borderTopWidth: StyleSheet.hairlineWidth },
  dropZone: {
    width: '100%',
    aspectRatio: 4 / 3,
    maxHeight: 320,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    alignItems: 'center',
    justifyContent: 'center',
  },
  cover: { width: '100%', aspectRatio: 4 / 3, maxHeight: 360, overflow: 'hidden' },
  coverTag: { position: 'absolute', paddingHorizontal: 10, paddingVertical: 4 },
  thumbWrap: { paddingTop: 6, paddingRight: 6 },
  thumb: { width: 72, height: 72, overflow: 'hidden', borderWidth: 2 },
  thumbRemove: {
    position: 'absolute',
    top: 0,
    right: 0,
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  addTile: { marginTop: 6, borderStyle: 'dashed', borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  noteRow: { flexDirection: 'row', alignItems: 'flex-start' },
  wideBody: { flexDirection: 'row', width: '100%', maxWidth: 920, alignSelf: 'center' },
});
