import * as DocumentPicker from 'expo-document-picker';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { router, useLocalSearchParams } from 'expo-router';
import {
  AlertCircle,
  ArrowRight,
  Camera,
  CircleCheck,
  FileText,
  Image as ImageIcon,
  ImagePlus,
  IndianRupee,
  Plus,
  RotateCcw,
  RotateCw,
  Truck,
  Upload,
  X,
} from 'lucide-react-native';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { KeyboardAwareScrollView } from 'react-native-keyboard-controller';
import Animated, {
  FadeIn,
  FadeInDown,
  FadeOut,
  LinearTransition,
  useAnimatedStyle,
  withTiming,
} from 'react-native-reanimated';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { AddressPickerSheet } from '@/components/delivery/AddressPickerSheet';
import { DeliveryAlert } from '@/components/delivery/DeliveryBits';
import { AnimatedPrice } from '@/components/ui/AnimatedPrice';
import { Button } from '@/components/ui/Button';
import { Card, ScreenHeader } from '@/components/ui/Common';
import { PillGroup } from '@/components/ui/PillGroup';
import { PressableScale } from '@/components/ui/PressableScale';
import { Skeleton } from '@/components/ui/Skeleton';
import { Stepper } from '@/components/ui/Stepper';
import { TextField } from '@/components/ui/TextField';
import { Elevation, Fonts, Layout, Motion, Palette, Radii, Space, Typography } from '@/constants/designTokens';
import { visualFor } from '@/constants/services';
import { useDelivery } from '@/context/DeliveryContext';
import { useOrderDraft, type DraftFile } from '@/context/OrderDraftContext';
import { useToast } from '@/context/ToastContext';
import { rupees } from '@/lib/format';
import { haptic } from '@/lib/haptics';
import { api, isOptionVisible, uploadFile, type Quote, type Service } from '@/services/api';

const MAX_MB = 50;

function guessImageType(name: string, given?: string | null): string {
  if (given && given.startsWith('image/')) return given === 'image/jpg' ? 'image/jpeg' : given;
  const ext = name.split('.').pop()?.toLowerCase();
  return ext === 'png' ? 'image/png' : ext === 'webp' ? 'image/webp' : ext === 'heic' ? 'image/heic' : 'image/jpeg';
}

function ProgressBar({ progress }: { progress: number }) {
  const style = useAnimatedStyle(() => ({ width: withTiming(`${Math.round(progress * 100)}%`, { duration: 200 }) }));
  return (
    <View style={styles.progressTrack}>
      <Animated.View style={[styles.progressFill, style]} />
    </View>
  );
}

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
  // `prefs` + `from`: "Print it again" from a delivered order (files are deleted after delivery).
  const { slug, prefs: presetParam, from } = useLocalSearchParams<{ slug: string; prefs?: string; from?: string }>();
  const toast = useToast();
  const insets = useSafeAreaInsets();
  const { setDraft } = useOrderDraft();
  // Browsing and live pricing always work; only checkout is blocked when we can't deliver.
  const { selected, delivery, blocked } = useDelivery();
  const [addressSheet, setAddressSheet] = useState(false);
  const [service, setService] = useState<Service | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [prefs, setPrefs] = useState<Record<string, string | number>>({});
  const [files, setFiles] = useState<DraftFile[]>([]);
  const [notes, setNotes] = useState('');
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
          setPrefs(startingPrefs(s, presetParam));
        })
        .catch((e: unknown) => setLoadError(e instanceof Error ? e.message : 'Could not load this service.')),
    [slug, presetParam]
  );

  useEffect(() => {
    void load();
  }, [load]);

  const doneFiles = useMemo(() => files.filter((f) => f.status === 'done'), [files]);
  const uploading = files.some((f) => f.status === 'uploading');
  const needsFiles = service?.upload_kind !== 'none';
  const acceptsPdf = service?.upload_kind === 'pdf' || service?.upload_kind === 'any';
  const acceptsImages = service?.upload_kind === 'image' || service?.upload_kind === 'any';
  // Stickers, labels and QR cards are usually images; menus and certificates are usually PDFs.
  const preferImages = service?.upload_kind === 'image' || (service?.upload_kind === 'any' && service.upload_prefers === 'image');
  const totalPages = doneFiles.reduce((sum, f) => sum + (f.pageCount ?? (f.mimeType.startsWith('image/') ? 1 : 0)), 0);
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
    (picked: { uri: string; name: string; mimeType: string; size: number }[]) => {
      if (!service) return;
      const room = service.max_files - files.length;
      if (picked.length > room) toast.show(`You can add up to ${service.max_files} file${service.max_files === 1 ? '' : 's'}`, 'info');
      const accepted = picked.slice(0, Math.max(0, room));
      const entries: DraftFile[] = accepted.map((p) => ({
        key: `f${keySeq.current++}`,
        ...p,
        progress: 0,
        status: p.size > MAX_MB * 1024 * 1024 ? 'error' : 'uploading',
        error: p.size > MAX_MB * 1024 * 1024 ? `Larger than ${MAX_MB} MB` : undefined,
      }));
      setFiles((f) => [...f, ...entries]);
      entries
        .filter((e) => e.status === 'uploading')
        .forEach((entry) => {
          const update = (patch: Partial<DraftFile>) => setFiles((list) => list.map((f) => (f.key === entry.key ? { ...f, ...patch } : f)));
          uploadFile(entry, entry.mimeType === 'application/pdf' ? 'document' : 'image', (p) => update({ progress: p }))
            .then((rec) => {
              update({ status: 'done', progress: 1, uploadId: rec.id, pageCount: rec.page_count });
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

  async function pickDocuments() {
    const res = await DocumentPicker.getDocumentAsync({ type: 'application/pdf', multiple: true, copyToCacheDirectory: true });
    if (res.canceled) return;
    startUpload(res.assets.map((a) => ({ uri: a.uri, name: a.name, mimeType: a.mimeType ?? 'application/pdf', size: a.size ?? 0 })));
  }

  async function pickImages(fromCamera = false) {
    if (!service) return;
    const room = service.max_files - files.length;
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
        return { uri: a.uri, name, mimeType: guessImageType(name, a.mimeType), size: a.fileSize ?? 1 };
      })
    );
  }

  function retry(file: DraftFile) {
    setFiles((list) => list.filter((f) => f.key !== file.key));
    startUpload([{ uri: file.uri, name: file.name, mimeType: file.mimeType, size: file.size }]);
  }

  function proceed() {
    if (!service || !quote) return;
    setDraft({ service, files: doneFiles, preferences: quote.preferences, quote, notes: notes.trim() });
    router.push('/checkout');
  }

  const v = visualFor(String(slug));
  const HeroIcon = v.icon;
  const canContinue = !blocked && Boolean(quote) && !uploading && !quoting && !quoteError && (!needsFiles || doneFiles.length > 0);

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <ScreenHeader title={service?.name ?? 'Loading…'} subtitle={service?.tagline} />
      {loadError ? (
        <View style={styles.center}>
          <AlertCircle size={32} color={Palette.error} />
          <Text style={styles.errorTitle}>{loadError}</Text>
          <Button label="Try again" variant="ghost" size="md" onPress={() => void load()} />
        </View>
      ) : !service ? (
        <View style={styles.content}>
          <Skeleton height={150} radius={Radii.xl} />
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
                    ? 'Upload your PDF'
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
                  <Text style={styles.dropCtaText}>{preferImages ? 'Choose from gallery' : 'Upload PDF'}</Text>
                </View>
                </PressableScale>
                {acceptsImages ? (
                  <View style={styles.dropLinks}>
                    {service.upload_kind === 'any' ? (
                      preferImages ? (
                        <PressableScale onPress={() => void pickDocuments()} style={styles.cameraLink}>
                          <FileText size={15} color={v.ink} />
                          <Text style={[styles.cameraText, { color: v.ink }]}>Upload PDF</Text>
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
                <View style={styles.filesHead}>
                  <Text style={styles.sectionLabel}>
                    {service.upload_kind === 'pdf' ? 'YOUR DOCUMENTS' : service.upload_kind === 'any' ? 'YOUR FILES' : 'YOUR PHOTOS'} · {files.length}/{service.max_files}
                  </Text>
                  {totalPages > 0 ? <Text style={[styles.pagesChip, Typography.tabularNums]}>{totalPages} pages</Text> : null}
                </View>
                {service.upload_kind !== 'image' ? (
                  files.map((f) => (
                    <Animated.View key={f.key} entering={FadeInDown.springify()} exiting={FadeOut} layout={LinearTransition.springify()} style={styles.fileRow}>
                      <View style={[styles.fileIcon, f.status === 'error' && { backgroundColor: Palette.errorSoft }]}>
                        {f.mimeType.startsWith('image/') && f.status !== 'error' ? (
                          // A thumbnail tells designs apart far better than a filename.
                          <Image source={{ uri: f.uri }} style={styles.fileThumb} contentFit="cover" accessibilityIgnoresInvertColors />
                        ) : f.mimeType.startsWith('image/') ? (
                          <ImageIcon size={20} color={Palette.error} />
                        ) : (
                          <FileText size={20} color={f.status === 'error' ? Palette.error : Palette.primary} />
                        )}
                      </View>
                      <View style={styles.flex}>
                        <Text style={styles.fileName} numberOfLines={1}>{f.name}</Text>
                        {f.status === 'uploading' ? (
                          <ProgressBar progress={f.progress} />
                        ) : f.status === 'error' ? (
                          <Text style={styles.fileError}>{f.error}</Text>
                        ) : (
                          <Text style={[styles.fileMeta, Typography.tabularNums]}>
                            {f.pageCount ? `${f.pageCount} page${f.pageCount === 1 ? '' : 's'} · ` : ''}
                            {(f.size / 1048576).toFixed(1)} MB
                          </Text>
                        )}
                      </View>
                      {f.status === 'uploading' ? (
                        <Text style={[styles.pct, Typography.tabularNums]}>{Math.round(f.progress * 100)}%</Text>
                      ) : f.status === 'done' ? (
                        <Animated.View entering={FadeIn}><CircleCheck size={20} color={Palette.slaSuccess} /></Animated.View>
                      ) : (
                        <PressableScale accessibilityLabel={`Retry ${f.name}`} onPress={() => retry(f)} style={styles.iconBtn}>
                          <RotateCw size={16} color={Palette.primary} />
                        </PressableScale>
                      )}
                      <PressableScale accessibilityLabel={`Remove ${f.name}`} onPress={() => setFiles((l) => l.filter((x) => x.key !== f.key))} style={styles.iconBtn}>
                        <X size={16} color={Palette.textMuted} />
                      </PressableScale>
                    </Animated.View>
                  ))
                ) : (
                  <View style={styles.thumbs}>
                    {files.map((f) => (
                      <Animated.View key={f.key} entering={FadeIn.springify()} exiting={FadeOut} layout={LinearTransition.springify()} style={styles.thumb}>
                        <Image source={{ uri: f.uri }} style={styles.thumbImg} contentFit="cover" />
                        {f.status !== 'done' ? (
                          <View style={[styles.thumbOverlay, f.status === 'error' && { backgroundColor: Palette.errorSoft }]}>
                            {f.status === 'uploading' ? (
                              <Text style={[styles.thumbPct, Typography.tabularNums]}>{Math.round(f.progress * 100)}%</Text>
                            ) : (
                              <PressableScale onPress={() => retry(f)} accessibilityLabel="Retry upload">
                                <RotateCw size={20} color={Palette.error} />
                              </PressableScale>
                            )}
                          </View>
                        ) : null}
                        <PressableScale accessibilityLabel="Remove photo" onPress={() => setFiles((l) => l.filter((x) => x.key !== f.key))} style={styles.thumbRemove}>
                          <X size={12} color={Palette.textInverse} strokeWidth={3} />
                        </PressableScale>
                      </Animated.View>
                    ))}
                  </View>
                )}
                {files.length < service.max_files ? (
                  <View style={styles.addRow}>
                    {acceptsPdf ? (
                      <PressableScale onPress={() => void pickDocuments()} style={styles.addMore}>
                        <Plus size={16} color={Palette.primary} strokeWidth={2.6} />
                        <Text style={styles.addMoreText}>{service.upload_kind === 'any' ? 'PDF' : 'Add another PDF'}</Text>
                      </PressableScale>
                    ) : null}
                    {acceptsImages ? (
                      <PressableScale onPress={() => void pickImages()} style={styles.addMore}>
                        <ImagePlus size={16} color={Palette.primary} />
                        <Text style={styles.addMoreText}>{service.upload_kind === 'any' ? 'Photos' : 'Add photos'}</Text>
                      </PressableScale>
                    ) : null}
                    {acceptsImages ? (
                      <PressableScale onPress={() => void pickImages(true)} style={styles.addMore}>
                        <Camera size={16} color={Palette.primary} />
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
                  <IndianRupee size={14} color={Palette.primary} strokeWidth={2.6} />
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

          {quote && quote.free_delivery_above && quote.delivery_fee > 0 ? (
            <Animated.View entering={FadeIn} style={styles.freeHint}>
              <Truck size={16} color={Palette.primary} />
              <Text style={styles.freeHintText}>
                Add <Text style={[styles.strong, Typography.tabularNums]}>{rupees(quote.free_delivery_above - quote.subtotal)}</Text> more for FREE delivery
              </Text>
            </Animated.View>
          ) : null}
        </KeyboardAwareScrollView>
      )}

      {/* ------------- sticky price bar ------------- */}
      {service ? (
        <View style={[styles.bar, { paddingBottom: Math.max(insets.bottom, Space.md) }]}>
          <View style={styles.barPrice}>
            {quote ? (
              <>
                <AnimatedPrice paise={quote.total} dimmed={quoting} style={styles.barTotal} />
                <Text style={styles.barSummary} numberOfLines={1}>
                  {quote.summary}
                  {quote.delivery_fee === 0 && service.upload_kind !== 'none' ? ' · Free delivery' : ''}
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
            label={blocked ? 'Can’t deliver here' : uploading ? 'Uploading' : 'Checkout'}
            onPress={proceed}
            disabled={!canContinue}
            icon={uploading ? <ActivityIndicator size="small" color={Palette.ctaText} /> : undefined}
            trailing={!uploading && !blocked ? <ArrowRight size={18} color={Palette.ctaText} strokeWidth={2.6} /> : undefined}
            style={styles.barBtn}
          />
        </View>
      ) : null}
      <AddressPickerSheet visible={addressSheet} onClose={() => setAddressSheet(false)} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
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
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: Space.md, padding: Space.xxl },
  errorTitle: { ...Typography.cardTitle, color: Palette.textPrimary, textAlign: 'center' },
  content: { padding: Layout.screenPadding, gap: Space.md },
  drop: { borderRadius: Radii.xl, padding: Space.xxl, alignItems: 'center', gap: Space.sm, borderWidth: 1.5, borderStyle: 'dashed', borderColor: Palette.borderStrong },
  dropMain: { alignSelf: 'stretch', alignItems: 'center', gap: Space.sm },
  dropIcon: { width: 72, height: 72, borderRadius: Radii.xl, backgroundColor: Palette.surface, alignItems: 'center', justifyContent: 'center', marginBottom: Space.xs },
  dropTitle: { ...Typography.sectionTitle },
  dropText: { ...Typography.caption, color: Palette.textSecondary, textAlign: 'center', fontFamily: Fonts.medium },
  dropCta: { flexDirection: 'row', alignItems: 'center', gap: Space.sm, backgroundColor: Palette.cta, paddingHorizontal: Space.xl, minHeight: Layout.minTouchTarget, borderRadius: Radii.md, marginTop: Space.sm, ...Elevation.ctaGlow },
  dropCtaText: { ...Typography.body, fontFamily: Fonts.extrabold, color: Palette.ctaText },
  cameraLink: { flexDirection: 'row', alignItems: 'center', gap: Space.xs, minHeight: Layout.minTouchTarget },
  dropLinks: { flexDirection: 'row', gap: Space.xl, justifyContent: 'center' },
  cameraText: { ...Typography.caption, fontFamily: Fonts.bold },
  pickupCard: { flexDirection: 'row', gap: Space.md, padding: Space.xl, borderRadius: Radii.xl, alignItems: 'center' },
  pickupIcon: { width: 56, height: 56, borderRadius: Radii.lg, backgroundColor: Palette.surface, alignItems: 'center', justifyContent: 'center' },
  pickupTitle: { ...Typography.cardTitle, fontSize: 16 },
  pickupText: { ...Typography.caption, color: Palette.textSecondary, fontFamily: Fonts.medium, marginTop: Space.xxs },
  filesCard: { gap: Space.md },
  filesHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  sectionLabel: { ...Typography.micro, color: Palette.textMuted, letterSpacing: 0.8 },
  pagesChip: { ...Typography.micro, color: Palette.primary, backgroundColor: Palette.primarySoft, paddingHorizontal: Space.sm, paddingVertical: Space.xxs, borderRadius: Radii.pill, overflow: 'hidden' },
  fileRow: { flexDirection: 'row', alignItems: 'center', gap: Space.md },
  fileIcon: { width: 42, height: 42, borderRadius: Radii.sm, backgroundColor: Palette.primarySoft, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  fileThumb: { width: '100%', height: '100%' },
  fileName: { ...Typography.body, fontFamily: Fonts.bold, color: Palette.textPrimary },
  fileMeta: { ...Typography.caption, color: Palette.textMuted, fontFamily: Fonts.medium, marginTop: Space.xxs },
  fileError: { ...Typography.caption, color: Palette.error, marginTop: Space.xxs },
  pct: { ...Typography.micro, color: Palette.primaryBright, minWidth: 34, textAlign: 'right' },
  iconBtn: { width: 34, height: 34, borderRadius: Radii.sm, alignItems: 'center', justifyContent: 'center', backgroundColor: Palette.canvas },
  progressTrack: { height: 5, borderRadius: Radii.pill, backgroundColor: Palette.surfaceSubtle, marginTop: Space.xs + 2, overflow: 'hidden' },
  progressFill: { height: 5, borderRadius: Radii.pill, backgroundColor: Palette.primaryBright },
  thumbs: { flexDirection: 'row', flexWrap: 'wrap', gap: Space.sm },
  thumb: { width: 84, height: 84, borderRadius: Radii.md, overflow: 'hidden', backgroundColor: Palette.surfaceSubtle },
  thumbImg: { width: '100%', height: '100%' },
  thumbOverlay: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: Palette.scrim, alignItems: 'center', justifyContent: 'center' },
  thumbPct: { ...Typography.cardTitle, color: Palette.textInverse },
  thumbRemove: { position: 'absolute', top: Space.xs, right: Space.xs, width: 22, height: 22, borderRadius: Radii.pill, backgroundColor: Palette.scrim, alignItems: 'center', justifyContent: 'center' },
  addRow: { flexDirection: 'row', gap: Space.sm },
  addMore: { flexDirection: 'row', alignItems: 'center', gap: Space.xs, minHeight: 40, paddingHorizontal: Space.md, borderRadius: Radii.sm, backgroundColor: Palette.primarySoft, alignSelf: 'flex-start' },
  addMoreText: { ...Typography.caption, color: Palette.primary, fontFamily: Fonts.extrabold },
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
  freeHintText: { ...Typography.caption, color: Palette.primary, fontFamily: Fonts.semibold, flex: 1 },
  strong: { fontFamily: Fonts.extrabold },
  bar: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    minHeight: Layout.stickyCheckoutBarHeight,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.md,
    paddingHorizontal: Layout.screenPadding,
    paddingTop: Space.md,
    backgroundColor: Palette.surface,
    ...Elevation.stickyBar,
  },
  barPrice: { flex: 1 },
  barTotal: { color: Palette.textPrimary, fontSize: 22 },
  barSummary: { ...Typography.caption, color: Palette.textMuted, fontFamily: Fonts.medium },
  barEmpty: { ...Typography.cardTitle, color: Palette.textPrimary },
  barBtn: { minWidth: 150 },
});
