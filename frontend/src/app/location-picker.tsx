/**
 * Step 1 of adding (or re-pinning) an address, Swiggy-style: drag the map until the fixed pin
 * sits on your building, see live whether we deliver there, then fill in the details by hand.
 */
import * as Location from 'expo-location';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { ArrowLeft, LocateFixed, MapPin, Navigation } from 'lucide-react-native';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Platform, StyleSheet, Text, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { DeliveryPill } from '@/components/delivery/DeliveryBits';
import { MapPicker, type LatLng, type MapPickerHandle, type MapZoom } from '@/components/location/MapPicker';
import { AddressFormSheet } from '@/components/order/AddressFormSheet';
import { Button } from '@/components/ui/Button';
import { PressableScale } from '@/components/ui/PressableScale';
import { Skeleton } from '@/components/ui/Skeleton';
import { Fonts, Layout, Motion, Radii, Space, Typography } from '@/constants/designTokens';
import { useAuth } from '@/context/AuthContext';
import { useDelivery } from '@/context/DeliveryContext';
import { createStyles, useTheme } from '@/context/ThemeContext';
import { useToast } from '@/context/ToastContext';
import { haptic } from '@/lib/haptics';
import { api, type AddressInput, type DeliveryCheck } from '@/services/api';

const INDIA: LatLng = { latitude: 22.5, longitude: 79 };
const PIN_SIZE = 46;

interface Place {
  title: string;
  subtitle: string;
  prefill: Partial<AddressInput>;
}

const keyOf = (c: LatLng) => `${c.latitude.toFixed(5)},${c.longitude.toFixed(5)}`;

/** Where the map opens: the saved pin, the phone's location, the shop, or all of India. */
async function startingPoint(saved: LatLng | null): Promise<{ center: LatLng; zoom: MapZoom; denied: boolean }> {
  if (saved) return { center: saved, zoom: 'street', denied: false };
  const permission = await Location.requestForegroundPermissionsAsync().catch(() => null);
  if (permission?.granted) {
    const last = await Location.getLastKnownPositionAsync({ maxAge: 120_000, requiredAccuracy: 150 }).catch(() => null);
    const position = last ?? (await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }).catch(() => null));
    if (position) return { center: { latitude: position.coords.latitude, longitude: position.coords.longitude }, zoom: 'street', denied: false };
  }
  const config = await api.appConfig().catch(() => null);
  if (config?.map_center) return { center: config.map_center, zoom: 'area', denied: !permission?.granted };
  return { center: INDIA, zoom: 'country', denied: !permission?.granted };
}

/** The phone's free built-in lookup (not available on web). */
async function lookUp(c: LatLng): Promise<Place | null> {
  if (Platform.OS === 'web') return null;
  const [r] = await Location.reverseGeocodeAsync(c);
  if (!r) return null;
  const named = r.name && !/^\d+$/.test(r.name) && r.name !== r.postalCode ? r.name : null;
  const title = named ?? r.street ?? r.district ?? r.city ?? 'Pinned location';
  const parts = [r.street !== title ? r.street : null, r.district !== title ? r.district : null, r.city, r.region, r.postalCode];
  const area = [r.street, r.district].filter(Boolean).join(', ');
  return {
    title,
    subtitle: [...new Set(parts.filter(Boolean))].join(', '),
    prefill: {
      line2: area || undefined,
      city: r.city ?? r.subregion ?? undefined,
      state: r.region ?? undefined,
      pin_code: r.postalCode && /^[1-9][0-9]{5}$/.test(r.postalCode) ? r.postalCode : undefined,
    },
  };
}

export default function LocationPickerScreen() {
  const { Palette } = useTheme();
  const styles = useStyles();
  const { addressId } = useLocalSearchParams<{ addressId?: string }>();
  const { status } = useAuth();
  const { addresses, refresh, select } = useDelivery();
  const toast = useToast();
  const insets = useSafeAreaInsets();
  const mapRef = useRef<MapPickerHandle>(null);

  const editing = addressId ? (addresses?.find((a) => a.id === Number(addressId)) ?? null) : null;
  const [start, setStart] = useState<{ center: LatLng; zoom: MapZoom } | null>(null);
  const [denied, setDenied] = useState(false);
  const [center, setCenter] = useState<LatLng | null>(null);
  const [moving, setMoving] = useState(false);
  const [check, setCheck] = useState<{ key: string; result: DeliveryCheck | 'error' } | null>(null);
  const [place, setPlace] = useState<{ key: string; info: Place | null } | null>(null);
  const [locating, setLocating] = useState(false);
  const [formOpen, setFormOpen] = useState(false);
  const lift = useSharedValue(0);

  useFocusEffect(
    useCallback(() => {
      if (status === 'guest') router.replace({ pathname: '/auth', params: { next: 'back' } });
    }, [status])
  );

  // Decide where the map opens (once; waits for the address being re-pinned to load).
  const waitingForAddress = Boolean(addressId) && addresses === null;
  useEffect(() => {
    if (start || waitingForAddress) return;
    let active = true;
    const saved = editing?.latitude != null && editing.longitude != null ? { latitude: editing.latitude, longitude: editing.longitude } : null;
    startingPoint(saved).then((s) => {
      if (!active) return;
      setDenied(s.denied);
      setStart({ center: s.center, zoom: s.zoom });
    });
    return () => {
      active = false;
    };
  }, [start, waitingForAddress, editing]);

  // Live delivery check + area name, a moment after the map stops moving.
  useEffect(() => {
    if (!center) return;
    const key = keyOf(center);
    let active = true;
    const t = setTimeout(() => {
      api
        .checkLocation(center.latitude, center.longitude)
        .then((result) => active && setCheck({ key, result }))
        .catch(() => active && setCheck({ key, result: 'error' }));
      lookUp(center)
        .then((info) => active && setPlace({ key, info }))
        .catch(() => active && setPlace({ key, info: null }));
    }, 350);
    return () => {
      active = false;
      clearTimeout(t);
    };
  }, [center]);

  const key = center ? keyOf(center) : '';
  const result = check?.key === key ? check.result : null;
  const info = place?.key === key ? place.info : undefined;
  const settled = Boolean(center) && !moving;

  const onMoveStart = useCallback(() => {
    setMoving(true);
    lift.set(withSpring(-12, Motion.snappySpring));
  }, [lift]);

  const onSettle = useCallback(
    (c: LatLng) => {
      setMoving(false);
      setCenter(c);
      lift.set(withSpring(0, Motion.snappySpring));
    },
    [lift]
  );

  async function goToCurrentLocation() {
    setLocating(true);
    try {
      const permission = await Location.requestForegroundPermissionsAsync();
      if (!permission.granted) {
        toast.show('Allow location access in Settings, or drag the map to your building.', 'info');
        return;
      }
      const position = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
      setDenied(false);
      haptic.pill();
      mapRef.current?.animateTo({ latitude: position.coords.latitude, longitude: position.coords.longitude });
    } catch {
      toast.show('Couldn’t get your location. Check that location is turned on.', 'error');
    } finally {
      setLocating(false);
    }
  }

  const pinStyle = useAnimatedStyle(() => ({ transform: [{ translateY: lift.get() }] }));
  const bubbleStyle = useAnimatedStyle(() => ({ opacity: withTiming(lift.get() < -2 ? 0 : 1, { duration: 150 }) }));

  return (
    <View style={styles.root}>
      <View style={styles.mapArea}>
        {start ? (
          <MapPicker ref={mapRef} initial={start.center} zoom={start.zoom} onMoveStart={onMoveStart} onSettle={onSettle} />
        ) : (
          <View style={[StyleSheet.absoluteFill, styles.mapLoading]}>
            <LocateFixed size={28} color={Palette.primaryBright} />
            <Text style={styles.mapLoadingText}>Finding your location…</Text>
          </View>
        )}

        {/* fixed centre pin: its tip marks the exact doorstep */}
        {start ? (
          <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.pinLayer]}>
            <View style={styles.pinAnchor}>
              <Animated.View style={[styles.bubble, bubbleStyle]}>
                <Text style={styles.bubbleTitle}>Your order will be delivered here</Text>
                <Text style={styles.bubbleText}>Move the map to place the pin on your building</Text>
                <View style={styles.bubbleTail} />
              </Animated.View>
              <Animated.View style={pinStyle}>
                <MapPin size={PIN_SIZE} color={Palette.textInverse} fill={Palette.primary} strokeWidth={1.6} />
              </Animated.View>
              <View style={styles.pinShadow} />
            </View>
          </View>
        ) : null}

        <PressableScale
          accessibilityLabel="Go back"
          onPress={() => router.back()}
          style={[styles.back, { top: insets.top + Space.sm }]}
          scaleTo={0.9}>
          <ArrowLeft size={20} color={Palette.textPrimary} strokeWidth={2.4} />
        </PressableScale>

        {denied ? (
          <View style={[styles.denied, { top: insets.top + Space.sm }]}>
            <Text style={styles.deniedText}>Location is off. Drag the map to your building.</Text>
          </View>
        ) : null}

        <PressableScale accessibilityRole="button" onPress={() => void goToCurrentLocation()} style={styles.locate} disabled={locating || !start}>
          {locating ? <ActivityIndicator size="small" color={Palette.primaryInk} /> : <LocateFixed size={18} color={Palette.primaryInk} strokeWidth={2.4} />}
          <Text style={styles.locateText}>Use current location</Text>
        </PressableScale>
      </View>

      <View style={[styles.panel, { paddingBottom: Math.max(insets.bottom, Space.lg) }]}>
        <Text style={styles.kicker}>{editing ? 'Move the pin' : 'Select delivery location'}</Text>
        <View style={styles.placeRow}>
          <View style={styles.placeIcon}>
            <Navigation size={18} color={Palette.primaryBright} strokeWidth={2.4} />
          </View>
          <View style={styles.flex}>
            {!settled || info === undefined ? (
              <>
                <Skeleton width="55%" height={16} />
                <Skeleton width="85%" height={12} style={{ marginTop: Space.xs }} />
              </>
            ) : (
              <>
                <Text style={styles.placeTitle} numberOfLines={1}>
                  {info?.title ?? 'Pinned location'}
                </Text>
                <Text style={styles.placeSub} numberOfLines={2}>
                  {info?.subtitle || (center ? `${center.latitude.toFixed(5)}, ${center.longitude.toFixed(5)}` : '')}
                </Text>
              </>
            )}
          </View>
        </View>

        <View style={styles.statusBox}>
          {!settled || !result ? (
            <Skeleton width={150} height={24} radius={Radii.pill} />
          ) : result === 'error' ? (
            <Text style={styles.statusText}>Couldn’t check delivery. Check your connection.</Text>
          ) : (
            <>
              <DeliveryPill delivery={result} />
              {!result.serviceable ? <Text style={styles.statusText}>{result.message}</Text> : null}
            </>
          )}
        </View>

        <Button
          label="Confirm location"
          variant="brand"
          size="lg"
          disabled={!settled}
          onPress={() => {
            haptic.pill();
            setFormOpen(true);
          }}
        />
      </View>

      <AddressFormSheet
        visible={formOpen}
        onClose={() => setFormOpen(false)}
        address={editing}
        pin={center}
        prefill={info?.prefill}
        pinCheck={result && result !== 'error' ? result : null}
        onSaved={(saved) => {
          void refresh()
            .catch(() => undefined)
            .then(() => {
              select(saved.id);
              if (router.canGoBack()) router.back();
              else router.replace('/(tabs)');
            });
        }}
      />
    </View>
  );
}

const useStyles = createStyles(({ Palette, Elevation }) => StyleSheet.create({
  root: { flex: 1, backgroundColor: Palette.canvas },
  flex: { flex: 1 },
  mapArea: { flex: 1, overflow: 'hidden' },
  mapLoading: { alignItems: 'center', justifyContent: 'center', gap: Space.sm, backgroundColor: Palette.surfaceSubtle },
  mapLoadingText: { ...Typography.caption, fontFamily: Fonts.medium, color: Palette.textMuted },
  pinLayer: { alignItems: 'center', justifyContent: 'center' },
  // Shift up by ~the pin's height so its tip (not its middle) sits on the map centre.
  pinAnchor: { alignItems: 'center', transform: [{ translateY: -PIN_SIZE / 2 + 2 }] },
  bubble: {
    position: 'absolute',
    bottom: PIN_SIZE + Space.sm,
    width: 250,
    alignItems: 'center',
    paddingVertical: Space.sm,
    paddingHorizontal: Space.md,
    borderRadius: Radii.md,
    backgroundColor: Palette.inverseSurface,
  },
  bubbleTitle: { ...Typography.label, color: Palette.textInverse, textAlign: 'center' },
  bubbleText: { ...Typography.caption, fontFamily: Fonts.medium, color: Palette.inverseMuted, textAlign: 'center' },
  bubbleTail: { position: 'absolute', bottom: -6, width: 12, height: 12, backgroundColor: Palette.inverseSurface, transform: [{ rotate: '45deg' }] },
  pinShadow: { width: 14, height: 5, borderRadius: Radii.pill, backgroundColor: Palette.scrim, marginTop: -3 },
  back: {
    position: 'absolute',
    left: Layout.screenPadding,
    width: Layout.minTouchTarget,
    height: Layout.minTouchTarget,
    borderRadius: Radii.pill,
    backgroundColor: Palette.surface,
    alignItems: 'center',
    justifyContent: 'center',
    ...Elevation.card,
  },
  denied: {
    position: 'absolute',
    left: Layout.screenPadding + Layout.minTouchTarget + Space.sm,
    right: Layout.screenPadding,
    minHeight: Layout.minTouchTarget,
    justifyContent: 'center',
    paddingHorizontal: Space.md,
    borderRadius: Radii.md,
    backgroundColor: Palette.surface,
    ...Elevation.card,
  },
  deniedText: { ...Typography.caption, color: Palette.textPrimary },
  locate: {
    position: 'absolute',
    right: Layout.screenPadding,
    bottom: Space.lg,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.xs,
    minHeight: Layout.minTouchTarget,
    paddingHorizontal: Space.md,
    borderRadius: Radii.pill,
    backgroundColor: Palette.surface,
    borderWidth: 1,
    borderColor: Palette.borderStrong,
    ...Elevation.card,
  },
  locateText: { ...Typography.label, color: Palette.primaryInk },
  panel: {
    backgroundColor: Palette.surface,
    borderTopLeftRadius: Radii.sheet,
    borderTopRightRadius: Radii.sheet,
    marginTop: -Radii.sheet,
    paddingHorizontal: Layout.screenPadding,
    paddingTop: Space.xl,
    gap: Space.md,
    ...Elevation.stickyBar,
  },
  kicker: { ...Typography.label, color: Palette.textMuted },
  placeRow: { flexDirection: 'row', gap: Space.md, alignItems: 'center' },
  placeIcon: { width: 40, height: 40, borderRadius: Radii.md, backgroundColor: Palette.primarySoft, alignItems: 'center', justifyContent: 'center' },
  placeTitle: { ...Typography.sectionTitle, color: Palette.textPrimary },
  placeSub: { ...Typography.caption, fontFamily: Fonts.medium, color: Palette.textMuted, marginTop: Space.xxs },
  statusBox: { gap: Space.xs, minHeight: 28 },
  statusText: { ...Typography.caption, fontFamily: Fonts.medium, color: Palette.textSecondary },
}));
