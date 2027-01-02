import * as DocumentPicker from 'expo-document-picker';
import * as ImagePicker from 'expo-image-picker';
import { router, useLocalSearchParams } from 'expo-router';
import {
  ArrowRight,
  Camera,
  FileText,
  ImagePlus,
  IndianRupee,
  Plus,
  RotateCcw,
  ShoppingCart,
  Truck,
  Upload,
} from 'lucide-react-native';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { KeyboardAwareScrollView } from 'react-native-keyboard-controller';
import Animated, {
  FadeIn,
  FadeInDown,
  LinearTransition,
} from 'react-native-reanimated';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { AddressPickerSheet } from '@/components/delivery/AddressPickerSheet';
import { DeliveryAlert } from '@/components/delivery/DeliveryBits';
import { CartButton } from '@/components/cart/CartBits';
import { AnimatedPrice } from '@/components/ui/AnimatedPrice';
import { BottomSheet } from '@/components/ui/BottomSheet';
import { Button } from '@/components/ui/Button';
import { Card, CardLabel, ErrorState, ScreenHeader, StickyBar } from '@/components/ui/Common';
import { PillGroup } from '@/components/ui/PillGroup';
import { PressableScale } from '@/components/ui/PressableScale';
import { Skeleton } from '@/components/ui/Skeleton';
import { Stepper } from '@/components/ui/Stepper';
import { TextField } from '@/components/ui/TextField';
import { FilePreviewModal } from '@/components/upload/FilePreviewModal';
import { UploadedFiles } from '@/components/upload/UploadedFiles';
import { Fonts, Layout, Motion, Radii, Space, Typography } from '@/constants/designTokens';
import { visualFor } from '@/constants/services';
import { MAX_CART_ITEMS, useCart, type DraftFile } from '@/context/CartContext';
import { useDelivery } from '@/context/DeliveryContext';
import { createStyles, useTheme } from '@/context/ThemeContext';
import { useToast } from '@/context/ToastContext';
import { rupees } from '@/lib/format';
import { fileType, isImage, PDF_TYPE, WORD_TYPES } from '@/lib/files';
import { haptic } from '@/lib/haptics';
import { api, isOptionVisible, uploadFile, type Quote, type Service } from '@/services/api';

const MAX_MB = 50;

type PickedFile = Pick<DraftFile, 'uri' | 'name' | 'mimeType' | 'size'>;

/**
 * Starting options: the service defaults, overlaid with a previous order's choices when the
 * customer taps "Print it again" (only values that are still valid for the service today).
 */
function startingPrefs(service: Service, preset?: string): Record<string, string | number> {
  const prefs: Record<string, string | number> = Object.fromEntries(service.options.map((o) => [o.key, o.default]));
  if (!preset) return prefs;
  let saved: Record<string, unknown>;
  try {
    saved = JSON.parse(preset) as Record<string, unknown>;
  } catch {
    return prefs;
  }
  for (const o of service.options) {
    const value = saved[o.key];
    if (value === undefined || value === null) continue;
    if (o.type === 'choice' && o.choices?.some((c) => c.value === String(value))) prefs[o.key] = String(value);
    if (o.type === 'stepper') {
      const n = Number(value);
      if (Number.isInteger(n) && n >= (o.min ?? 1) && n <= (o.max ?? n)) prefs[o.key] = n;
    }
  }
  return prefs;
}

export default function ServiceScreen() {
  const { Palette } = useTheme();
  const styles = useStyles();
  // `prefs` + `from`: "Print it again" from a delivered order (files are deleted after delivery).
  // `item`: changing something that is already in the cart.
  const { slug, prefs: presetParam, from, item: itemId } = useLocalSearchParams<{ slug: string; prefs?: string; from?: string; item?: string }>();
  const toast = useToast();
  const insets = useSafeAreaInsets();
  const cart = useCart();
  const editing = cart.items.find((i) => i.id === itemId);
  const startingOptions = editing ? JSON.stringify(editing.preferences) : presetParam;
  // Browsing and live pricing always work; only checkout is blocked when we can't deliver.
  const { selected, delivery, blocked } = useDelivery();
  const [addressSheet, setAddressSheet] = useState(false);
  const [service, setService] = useState<Service | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [prefs, setPrefs] = useState<Record<string, string | number>>({});
  const [files, setFiles] = useState<DraftFile[]>(editing?.files ?? []);
  const [previewKey, setPreviewKey] = useState<string | null>(null);
  // Word files are offered only when the server can convert them to a printable PDF.
  const [acceptsWord, setAcceptsWord] = useState(false);
  const [notes, setNotes] = useState(editing?.notes ?? '');
  /** What was just put in the cart, for the "Added" sheet. */
  const [added, setAdded] = useState<string | null>(null);
  const [rawQuote, setQuote] = useState<Quote | null>(null);
  const [rawQuoteError, setQuoteError] = useState<string | null>(null);
  const [pricedKey, setPricedKey] = useState('');
  const keySeq = useRef(0);

  const load = useCallback(
    () =>
      api
        .service(String(slug))
        .then((s) => {
          setService(s);
          setLoadError(null);
          setPrefs(startingPrefs(s, startingOptions));
        })
        .catch((e: unknown) => setLoadError(e instanceof Error ? e.message : 'Could not load this service.')),
    [slug, startingOptions]
  );

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    api
      .appConfig()
      .then((c) => setAcceptsWord(Boolean(c.accepts_word)))
      .catch(() => undefined);
  }, []);

  const doneFiles = useMemo(() => files.filter((f) => f.status === 'done'), [files]);
  const uploading = files.some((f) => f.status === 'uploading');
  const needsFiles = service?.upload_kind !== 'none';
  const acceptsPdf = service?.upload_kind === 'pdf' || service?.upload_kind === 'any';
  const acceptsImages = service?.upload_kind === 'image' || service?.upload_kind === 'any';
  // Stickers, labels and QR cards are usually images; menus and certificates are usually PDFs.
  const preferImages = service?.upload_kind === 'image' || (service?.upload_kind === 'any' && service.upload_prefers === 'image');
  const totalPages = doneFiles.reduce((sum, f) => sum + (f.pageCount ?? (isImage(f.mimeType) ? 1 : 0)), 0);
  // Steppers marked cap_to_pages (e.g. colour pages) can never exceed what was uploaded.
  const effectivePrefs = useMemo(() => {
    if (!service) return prefs;
    const next = { ...prefs };
    for (const o of service.options) {
      if (o.type === 'stepper' && o.cap_to_pages && totalPages > 0 && Number(next[o.key]) > totalPages) next[o.key] = totalPages;
    }
    return next;
  }, [prefs, service, totalPages]);
  const canPrice = Boolean(service) && (!needsFiles || doneFiles.length > 0);
  const quoteKey = canPrice
    ? JSON.stringify([service?.slug, effectivePrefs, doneFiles.map((f) => [f.uploadId, f.pageCount ?? null])])
    : '';
  // Derived so nothing stale shows once files are removed, and the price dims instantly on change.
  const quote = canPrice ? rawQuote : null;
  const quoteError = canPrice ? rawQuoteError : null;
  const quoting = canPrice && quoteKey !== pricedKey;

  // Live, server-computed quote (debounced).
  useEffect(() => {
    if (!service || !canPrice) return;
    let active = true;
    const t = setTimeout(async () => {
      try {
        const q = await api.quote({
          service_slug: service.slug,
          preferences: effectivePrefs,
          files: doneFiles.map((f) => ({ upload_id: f.uploadId, page_count: f.pageCount ?? null })),
        });
        if (active) {
          setQuote(q);
          setQuoteError(null);
        }
      } catch (e) {
        if (active) setQuoteError(e instanceof Error ? e.message : 'Could not price this order.');
      } finally {
        if (active) setPricedKey(quoteKey);
      }
    }, Motion.quoteDebounceMs);
    return () => {
      active = false;
      clearTimeout(t);
    };
  }, [service, effectivePrefs, doneFiles, canPrice, quoteKey]);

  const startUpload = useCallback(
    (picked: PickedFile[], replaceKey?: string) => {
      if (!service) return;
      // A replacement takes the old file's place, so it never counts as an extra one.
      const room = replaceKey ? 1 : service.max_files - files.length;
      if (picked.length > room) toast.show(`You can add up to ${service.max_files} file${service.max_files === 1 ? '' : 's'}`, 'info');
      const accepted = picked.slice(0, Math.max(0, room));
      const entries: DraftFile[] = accepted.map((p) => ({
        // Unique across visits too: an edited cart item brings back files from an earlier one.
        key: `${Date.now().toString(36)}-${keySeq.current++}`,
        ...p,
        progress: 0,
        status: p.size > MAX_MB * 1024 * 1024 ? 'error' : 'uploading',
        error: p.size > MAX_MB * 1024 * 1024 ? `Larger than ${MAX_MB} MB` : undefined,
      }));
      setFiles((f) => (replaceKey ? f.flatMap((x) => (x.key === replaceKey ? entries : [x])) : [...f, ...entries]));
      entries
        .filter((e) => e.status === 'uploading')
        .forEach((entry) => {
          const update = (patch: Partial<DraftFile>) => setFiles((list) => list.map((f) => (f.key === entry.key ? { ...f, ...patch } : f)));
          uploadFile(entry, isImage(entry.mimeType) ? 'image' : 'document', (p) => update({ progress: p }))
            .then((rec) => {
              update({
                status: 'done',
                progress: 1,
                uploadId: rec.id,
                pageCount: rec.page_count,
                previewToken: rec.preview_token,
                size: rec.size_bytes ?? entry.size,
              });
              haptic.stepper();
            })
            .catch((e: unknown) => {
              update({ status: 'error', error: e instanceof Error ? e.message : 'Upload failed' });
              haptic.error();
            });
        });
    },
    [files.length, service, toast]
  );

  async function pickDocuments(replaceKey?: string) {
    const res = await DocumentPicker.getDocumentAsync({
      type: acceptsWord ? [PDF_TYPE, ...WORD_TYPES] : PDF_TYPE,
      multiple: !replaceKey,
      copyToCacheDirectory: true,
    });
    if (res.canceled) return;
    startUpload(
      res.assets.map((a) => ({ uri: a.uri, name: a.name, mimeType: fileType(a.name, a.mimeType, PDF_TYPE), size: a.size ?? 1 })),
      replaceKey
    );
  }

  async function pickImages(fromCamera = false, replaceKey?: string) {
    if (!service) return;
    const room = replaceKey ? 1 : service.max_files - files.length;
    if (fromCamera) {
      const perm = await ImagePicker.requestCameraPermissionsAsync();
      if (!perm.granted) {
        toast.show('Allow camera access to take a photo', 'info');
        return;
      }
    }
    const options: ImagePicker.ImagePickerOptions = {
      mediaTypes: ['images'],
      quality: 0.92,
      allowsMultipleSelection: !fromCamera && room > 1,
      selectionLimit: room,
      allowsEditing: fromCamera || service.slug === 'id-photos',
      aspect: service.slug === 'id-photos' ? [7, 9] : undefined,
    };
    const res = fromCamera ? await ImagePicker.launchCameraAsync(options) : await ImagePicker.launchImageLibraryAsync(options);
    if (res.canceled) return;
    startUpload(
      res.assets.map((a, i) => {
        const name = a.fileName ?? `photo-${Date.now()}-${i}.jpg`;
        // The picker re-saves edited and compressed photos, so its own type beats the original name.
        return { uri: a.uri, name, mimeType: a.mimeType?.startsWith('image/') ? fileType('', a.mimeType, 'image/jpeg') : fileType(name, null, 'image/jpeg'), size: a.fileSize ?? 1 };
      }),
      replaceKey
    );
  }

  const removeFile = (file: DraftFile) => setFiles((list) => list.filter((f) => f.key !== file.key));
  const retry = (file: DraftFile) => startUpload([{ uri: file.uri, name: file.name, mimeType: file.mimeType, size: file.size }], file.key);
  const replaceFile = (file: DraftFile) => void (isImage(file.mimeType) ? pickImages(false, file.key) : pickDocuments(file.key));

  function saveToCart() {
    if (!service || !quote) return;
    const item = { service: { slug: service.slug, name: service.name }, files: doneFiles, preferences: quote.preferences, notes: notes.trim() };
    if (editing) {
      cart.update(editing.id, item);
      toast.show('Cart updated');
      if (router.canGoBack()) router.back();
      else router.replace('/cart');
      return;
    }
    if (cart.items.length >= MAX_CART_ITEMS) {
      toast.show(`Your cart can hold ${MAX_CART_ITEMS} items. Place this order first.`, 'info');
      return;
    }
    cart.add(item);
    setAdded(`${service.name} · ${quote.summary}`);
    // A clean start, so the same files can't be added twice by accident.
    setFiles([]);
    setNotes('');
    setPrefs(startingPrefs(service));
  }

  // Delivery is charged once per order, so what's already in the cart counts towards free delivery.
  const inCart = cart.items.reduce((sum, i) => (i.id === editing?.id ? sum : sum + (cart.priceOf(i.id)?.quote?.subtotal ?? 0)), 0);
  const toFreeDelivery = quote?.free_delivery_above ? quote.free_delivery_above - quote.subtotal - inCart : 0;

  const v = visualFor(String(slug), Palette);
  const HeroIcon = v.icon;
  const canContinue = !blocked && Boolean(quote) && !uploading && !quoting && !quoteError && (!needsFiles || doneFiles.length > 0);

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <ScreenHeader title={service?.name ?? 'Loading…'} subtitle={service?.tagline} right={editing ? undefined : <CartButton />} />
      {loadError ? (
        <View style={styles.content}>
          <ErrorState text="We couldn’t load this service. Check your connection and try again." onRetry={() => void load()} />
        </View>
      ) : !service ? (
        <View style={styles.content}>
          <Skeleton height={150} radius={Radii.lg} />
          <Skeleton height={60} radius={Radii.lg} />
          <Skeleton height={60} radius={Radii.lg} />
          <Skeleton height={60} radius={Radii.lg} />
        </View>
      ) : (
        <KeyboardAwareScrollView
          // Scrolls the instructions box above the keyboard (the sticky bar sits behind it meanwhile).
          bottomOffset={Space.xl} contentContainerStyle={[styles.content, { paddingBottom: Layout.stickyCheckoutBarHeight + insets.bottom + Space.xxxl }]} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
          {selected && blocked && delivery ? (
            <DeliveryAlert
              compact
              address={selected}
              delivery={delivery}
              onChange={() => setAddressSheet(true)}
              onPin={() => router.push({ pathname: '/location-picker', params: { addressId: String(selected.id) } })}
            />
          ) : null}

          {from && needsFiles && !files.length ? (
            <Animated.View entering={FadeIn} style={styles.againNote}>
              <RotateCcw size={18} color={Palette.primaryBright} strokeWidth={2.4} />
              <View style={styles.flex}>
                <Text style={styles.againTitle}>Same options as order #{from}</Text>
                <Text style={styles.againText}>Upload your file again. We delete files after delivery to keep them private.</Text>
              </View>
            </Animated.View>
          ) : null}

          {/* ------------- upload ------------- */}
          <Animated.View entering={FadeInDown.springify()}>
            {service.upload_kind === 'none' ? (
              <View style={[styles.pickupCard, { backgroundColor: v.tint }]}>
                <View style={styles.pickupIcon}>
                  <Truck size={26} color={v.ink} />
                </View>
                <View style={styles.flex}>
                  <Text style={[styles.pickupTitle, { color: v.ink }]}>We’ll come to you</Text>
                  <Text style={styles.pickupText}>A rider picks up your documents, we scan them, email you the PDF and return the originals — all within 24 hours.</Text>
                </View>
              </View>
            ) : files.length === 0 ? (
              <View style={[styles.drop, { backgroundColor: v.tint }]}>
                <PressableScale onPress={() => void (preferImages ? pickImages() : pickDocuments())} style={styles.dropMain} hapticKind="cta" scaleTo={0.98}>
                <View style={styles.dropIcon}>
                  <HeroIcon size={34} color={v.ink} strokeWidth={1.8} />
                </View>
                <Text style={[styles.dropTitle, { color: v.ink }]}>
                  {service.upload_kind === 'pdf'
                    ? acceptsWord
                      ? 'Upload your document'
                      : 'Upload your PDF'
                    : service.upload_kind === 'any'
                      ? preferImages
                        ? service.max_files === 1 ? 'Add your design' : 'Add your designs'
                        : 'Upload a PDF or photo'
                      : service.max_files === 1 ? 'Add your photo' : 'Add your photos'}
                </Text>
                <Text style={styles.dropText}>
                  {service.upload_hint ??
                    (service.upload_kind === 'pdf' ? 'From Files, WhatsApp or Google Drive · up to 50 MB' : service.upload_kind === 'any' ? 'PDF, JPG or PNG · scans and phone photos work great' : `Up to ${service.max_files} photos · JPG, PNG or HEIC`)}
                </Text>
                <View style={styles.dropCta}>
                  <Upload size={16} color={Palette.ctaText} strokeWidth={2.6} />
                  <Text style={styles.dropCtaText}>{preferImages ? 'Choose from gallery' : acceptsWord ? 'Upload PDF or Word' : 'Upload PDF'}</Text>
                </View>
                </PressableScale>
                {acceptsImages ? (
                  <View style={styles.dropLinks}>
                    {service.upload_kind === 'any' ? (
                      preferImages ? (
                        <PressableScale onPress={() => void pickDocuments()} style={styles.cameraLink}>
                          <FileText size={15} color={v.ink} />
                          <Text style={[styles.cameraText, { color: v.ink }]}>{acceptsWord ? 'PDF or Word' : 'Upload PDF'}</Text>
                        </PressableScale>
                      ) : (
                        <PressableScale onPress={() => void pickImages()} style={styles.cameraLink}>
                          <ImagePlus size={15} color={v.ink} />
                          <Text style={[styles.cameraText, { color: v.ink }]}>Choose photos</Text>
                        </PressableScale>
                      )
                    ) : null}
                    <PressableScale onPress={() => void pickImages(true)} style={styles.cameraLink}>
                      <Camera size={15} color={v.ink} />
                      <Text style={[styles.cameraText, { color: v.ink }]}>{service.upload_kind === 'any' ? 'Take a photo' : 'or take a photo'}</Text>
                    </PressableScale>
                  </View>
                ) : null}
              </View>
            ) : (
              <Card style={styles.filesCard}>
                <CardLabel right={totalPages > 0 ? <Text style={[styles.pagesChip, Typography.tabularNums]}>{totalPages} {totalPages === 1 ? 'page' : 'pages'}</Text> : undefined}>
                  {`${service.upload_kind === 'pdf' ? 'Your documents' : service.upload_kind === 'any' ? 'Your files' : 'Your photos'} · ${files.length} of ${service.max_files}`}
                </CardLabel>
                <UploadedFiles files={files} onPreview={(f) => setPreviewKey(f.key)} onReplace={replaceFile} onRemove={removeFile} onRetry={retry} />
                {files.length < service.max_files ? (
                  <View style={styles.addRow}>
                    {acceptsPdf ? (
                      <PressableScale onPress={() => void pickDocuments()} style={styles.addMore}>
                        <Plus size={16} color={Palette.primaryInk} strokeWidth={2.6} />
                        <Text style={styles.addMoreText}>{service.upload_kind === 'any' ? (acceptsWord ? 'PDF or Word' : 'PDF') : 'Add another file'}</Text>
                      </PressableScale>
                    ) : null}
                    {acceptsImages ? (
                      <PressableScale onPress={() => void pickImages()} style={styles.addMore}>
                        <ImagePlus size={16} color={Palette.primaryInk} />
                        <Text style={styles.addMoreText}>{service.upload_kind === 'any' ? 'Photos' : 'Add photos'}</Text>
                      </PressableScale>
                    ) : null}
                    {acceptsImages ? (
                      <PressableScale onPress={() => void pickImages(true)} style={styles.addMore}>
                        <Camera size={16} color={Palette.primaryInk} />
                        <Text style={styles.addMoreText}>Camera</Text>
                      </PressableScale>
                    ) : null}
                  </View>
                ) : null}
              </Card>
            )}
          </Animated.View>

          {/* ------------- rate card ------------- */}
          {service.rate_card?.length ? (
            <Animated.View entering={FadeInDown.delay(Motion.staggerMs / 2).springify()}>
              <Card style={styles.rateCard}>
                <View style={styles.rateHead}>
                  <IndianRupee size={14} color={Palette.primaryInk} strokeWidth={2.6} />
                  <Text style={styles.optionLabel}>Prices</Text>
                </View>
                <View style={styles.rateGrid}>
                  {service.rate_card.map((r) => (
                    <View key={r.label} style={[styles.rateItem, r.label === 'Delivery' && styles.rateItemWide]}>
                      <Text style={styles.rateLabel}>{r.label}</Text>
                      <Text style={[styles.rateValue, Typography.tabularNums]}>{r.value}</Text>
                    </View>
                  ))}
                </View>
              </Card>
            </Animated.View>
          ) : null}

          {/* ------------- options ------------- */}
          {service.options.filter((o) => isOptionVisible(o, prefs)).map((option, i) => (
            <Animated.View key={option.key} entering={FadeInDown.delay((i + 1) * Motion.staggerMs).springify()} layout={LinearTransition.springify()}>
              <Card style={styles.optionCard}>
                {option.type === 'choice' ? (
                  <>
                    <Text style={styles.optionLabel}>{option.label}</Text>
                    <PillGroup
                      accessibilityLabel={option.label}
                      value={String(prefs[option.key] ?? option.default)}
                      onChange={(value) => setPrefs((p) => ({ ...p, [option.key]: value }))}
                      options={option.choices}
                    />
                  </>
                ) : (
                  <Stepper
                    label={option.label}
                    value={Number(effectivePrefs[option.key] ?? option.default)}
                    min={option.min}
                    max={option.cap_to_pages && totalPages > 0 ? Math.max(option.min, Math.min(option.max, totalPages)) : option.max}
                    step={option.step}
                    unit={option.unit}
                    onChange={(value) => setPrefs((p) => ({ ...p, [option.key]: value }))}
                  />
                )}
                {option.type === 'stepper' && option.cap_to_pages ? (
                  <Text style={styles.optionHint}>Tell us which pages need colour in the instructions below.</Text>
                ) : null}
              </Card>
            </Animated.View>
          ))}

          <Animated.View entering={FadeInDown.delay((service.options.length + 1) * Motion.staggerMs).springify()}>
            <TextField
              label="Instructions for the printer (optional)"
              value={notes}
              onChangeText={setNotes}
              placeholder={service.notes_hint ?? (service.slug === 'document-printing' || service.slug === 'project-binding' ? 'e.g. Colour on pages 1, 5 and 9' : 'Anything we should know?')}
              multiline
              maxLength={500}
              style={styles.notes}
            />
          </Animated.View>

          {quote && toFreeDelivery > 0 ? (
            <Animated.View entering={FadeIn} style={styles.freeHint}>
              <Truck size={16} color={Palette.primaryInk} />
              <Text style={styles.freeHintText}>
                Add <Text style={[styles.strong, Typography.tabularNums]}>{rupees(toFreeDelivery)}</Text> more for free delivery
              </Text>
            </Animated.View>
          ) : null}
        </KeyboardAwareScrollView>
      )}

      {/* ------------- sticky price bar ------------- */}
      {service ? (
        <StickyBar>
          <View style={styles.barPrice}>
            {quote ? (
              <>
                <AnimatedPrice paise={quote.subtotal} dimmed={quoting} style={styles.barTotal} />
                <Text style={styles.barSummary} numberOfLines={1}>
                  {quote.summary}
                  {toFreeDelivery > 0 || (quote.delivery_fee > 0 && !quote.free_delivery_above) ? ' · plus delivery' : ' · free delivery'}
                </Text>
              </>
            ) : quoting ? (
              <>
                <Skeleton width={80} height={22} />
                <Skeleton width={110} height={11} style={{ marginTop: Space.xs }} />
              </>
            ) : (
              <>
                <Text style={styles.barEmpty}>{quoteError ? 'Check your options' : uploading ? 'Uploading…' : 'Add files'}</Text>
                <Text style={[styles.barSummary, quoteError && { color: Palette.error }]} numberOfLines={2}>
                  {quoteError ?? 'to see your live price'}
                </Text>
              </>
            )}
          </View>
          <Button
            label={blocked ? 'Can’t deliver here' : uploading ? 'Uploading' : editing ? 'Update cart' : 'Add to cart'}
            onPress={saveToCart}
            disabled={!canContinue}
            icon={uploading ? <ActivityIndicator size="small" color={Palette.ctaText} /> : blocked ? undefined : <ShoppingCart size={18} color={Palette.ctaText} strokeWidth={2.5} />}
            style={styles.barBtn}
          />
        </StickyBar>
      ) : null}
      <FilePreviewModal file={files.find((f) => f.key === previewKey) ?? null} files={files} onClose={() => setPreviewKey(null)} />
      <BottomSheet visible={added !== null} onClose={() => setAdded(null)} title="Added to your cart" subtitle={added ?? undefined} scrollable={false}>
        <Text style={styles.addedText}>Need anything else printed? Add another service and pay for everything together. Delivery is charged once.</Text>
        <Button
          label="View cart"
          trailing={<ArrowRight size={18} color={Palette.ctaText} strokeWidth={2.6} />}
          onPress={() => {
            setAdded(null);
            router.replace('/cart');
          }}
        />
        <Button
          label="Add another service"
          variant="secondary"
          icon={<Plus size={18} color={Palette.textPrimary} strokeWidth={2.5} />}
          onPress={() => {
            setAdded(null);
            router.dismissTo('/(tabs)/services');
          }}
        />
      </BottomSheet>
      <AddressPickerSheet visible={addressSheet} onClose={() => setAddressSheet(false)} />
    </SafeAreaView>
  );
}

const useStyles = createStyles(({ Palette, Elevation }) => StyleSheet.create({
  againNote: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: Space.md,
    padding: Space.lg,
    borderRadius: Radii.lg,
    backgroundColor: Palette.primarySoft,
    borderWidth: 1,
    borderColor: Palette.borderStrong,
  },
  againTitle: { ...Typography.cardTitle, color: Palette.textPrimary },
  againText: { ...Typography.caption, fontFamily: Fonts.medium, color: Palette.textSecondary, marginTop: Space.xxs },
  safe: { flex: 1, backgroundColor: Palette.canvas },
  flex: { flex: 1 },
  content: { padding: Layout.screenPadding, gap: Space.md },
  drop: { borderRadius: Radii.lg, padding: Space.xxl, alignItems: 'center', gap: Space.sm, borderWidth: 1.5, borderStyle: 'dashed', borderColor: Palette.borderStrong },
  dropMain: { alignSelf: 'stretch', alignItems: 'center', gap: Space.sm },
  dropIcon: { width: 72, height: 72, borderRadius: Radii.xl, backgroundColor: Palette.surface, alignItems: 'center', justifyContent: 'center', marginBottom: Space.xs },
  dropTitle: { ...Typography.sectionTitle },
  dropText: { ...Typography.caption, color: Palette.textSecondary, textAlign: 'center', fontFamily: Fonts.medium },
  dropCta: { flexDirection: 'row', alignItems: 'center', gap: Space.sm, backgroundColor: Palette.cta, paddingHorizontal: Space.xl, minHeight: Layout.minTouchTarget, borderRadius: Radii.md, marginTop: Space.sm, ...Elevation.ctaGlow },
  dropCtaText: { ...Typography.button, color: Palette.ctaText },
  cameraLink: { flexDirection: 'row', alignItems: 'center', gap: Space.xs, minHeight: Layout.minTouchTarget },
  dropLinks: { flexDirection: 'row', gap: Space.xl, justifyContent: 'center' },
  cameraText: { ...Typography.caption, fontFamily: Fonts.bold },
  pickupCard: { flexDirection: 'row', gap: Space.md, padding: Space.xl, borderRadius: Radii.lg, alignItems: 'center' },
  pickupIcon: { width: 56, height: 56, borderRadius: Radii.lg, backgroundColor: Palette.surface, alignItems: 'center', justifyContent: 'center' },
  pickupTitle: { ...Typography.cardTitle },
  pickupText: { ...Typography.caption, color: Palette.textSecondary, fontFamily: Fonts.medium, marginTop: Space.xxs },
  addedText: { ...Typography.body, color: Palette.textSecondary },
  filesCard: { gap: Space.md },
  pagesChip: { ...Typography.caption, color: Palette.primaryInk, backgroundColor: Palette.primarySoft, paddingHorizontal: Space.sm, paddingVertical: Space.xxs, borderRadius: Radii.pill, overflow: 'hidden' },
  addRow: { flexDirection: 'row', flexWrap: 'wrap', gap: Space.sm },
  addMore: { flexDirection: 'row', alignItems: 'center', gap: Space.xs, minHeight: Layout.minTouchTarget, paddingHorizontal: Space.md, borderRadius: Radii.sm, backgroundColor: Palette.primarySoft, alignSelf: 'flex-start' },
  addMoreText: { ...Typography.caption, color: Palette.primaryInk, fontFamily: Fonts.extrabold },
  optionCard: { gap: Space.md },
  optionLabel: { ...Typography.cardTitle, color: Palette.textPrimary },
  optionHint: { ...Typography.caption, fontFamily: Fonts.medium, color: Palette.textMuted },
  rateCard: { gap: Space.md },
  rateHead: { flexDirection: 'row', alignItems: 'center', gap: Space.xs },
  rateGrid: { flexDirection: 'row', flexWrap: 'wrap', rowGap: Space.md },
  rateItem: { width: '50%', paddingRight: Space.sm, gap: Space.xxs },
  // "₹29 · free above ₹199" reads as one line, not split across a half-width column.
  rateItemWide: { width: '100%' },
  rateLabel: { ...Typography.caption, fontFamily: Fonts.medium, color: Palette.textMuted },
  rateValue: { ...Typography.bodyStrong, color: Palette.textPrimary },
  notes: { minHeight: 72, textAlignVertical: 'top' },
  freeHint: { flexDirection: 'row', alignItems: 'center', gap: Space.sm, backgroundColor: Palette.primarySoft, padding: Space.md, borderRadius: Radii.md },
  freeHintText: { ...Typography.caption, color: Palette.primaryInk, fontFamily: Fonts.semibold, flex: 1 },
  strong: { fontFamily: Fonts.extrabold },
  barPrice: { flex: 1 },
  barTotal: { color: Palette.textPrimary },
  barSummary: { ...Typography.caption, color: Palette.textMuted, fontFamily: Fonts.medium },
  barEmpty: { ...Typography.cardTitle, color: Palette.textPrimary },
  barBtn: { minWidth: 150 },
}));
