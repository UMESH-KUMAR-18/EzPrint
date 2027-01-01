import { Briefcase, Home, MapPin, MapPinned } from 'lucide-react-native';
import { useRef, useState } from 'react';
import { StyleSheet, Switch, Text, View, type TextInputInstance } from 'react-native';

import { DeliveryPill } from '@/components/delivery/DeliveryBits';
import { BottomSheet } from '@/components/ui/BottomSheet';
import { Button } from '@/components/ui/Button';
import { PressableScale } from '@/components/ui/PressableScale';
import { TextField } from '@/components/ui/TextField';
import { Fonts, Layout, Radii, Space, Typography } from '@/constants/designTokens';
import { useAuth } from '@/context/AuthContext';
import { createStyles, useTheme } from '@/context/ThemeContext';
import { useToast } from '@/context/ToastContext';
import { haptic } from '@/lib/haptics';
import { api, type Address, type AddressInput, type DeliveryCheck } from '@/services/api';

/** Quick choices; "Other" lets the customer type their own name ("Mom’s place", "Library"…). */
export const ADDRESS_LABELS = [
  { value: 'Home', icon: Home },
  { value: 'Work', icon: Briefcase },
  { value: 'Other', icon: MapPin },
] as const;
export const ADDRESS_NAME_MAX = 20;

type LabelKind = (typeof ADDRESS_LABELS)[number]['value'];

/** Which chip a saved label belongs to: Home, Work, or a custom name (Other). */
function kindOf(label: string): LabelKind {
  const l = label.trim().toLowerCase();
  if (l === 'home') return 'Home';
  if (l === 'work' || l === 'office') return 'Work';
  return 'Other';
}

export function labelIcon(label: string) {
  return ADDRESS_LABELS.find((l) => l.value === kindOf(label))?.icon ?? MapPin;
}

/** The icon for an address label as a stable component (custom names get the pin). */
export function LabelIcon({ label, size, color, strokeWidth }: { label: string; size: number; color: string; strokeWidth?: number }) {
  const kind = kindOf(label);
  if (kind === 'Home') return <Home size={size} color={color} strokeWidth={strokeWidth} />;
  if (kind === 'Work') return <Briefcase size={size} color={color} strokeWidth={strokeWidth} />;
  return <MapPin size={size} color={color} strokeWidth={strokeWidth} />;
}

const EMPTY: AddressInput = {
  label: 'Home',
  full_name: '',
  phone: '',
  line1: '',
  line2: '',
  landmark: '',
  city: '',
  state: '',
  pin_code: '',
  is_default: false,
};

type Errors = Partial<Record<keyof AddressInput, string>>;
type Coords = { latitude: number; longitude: number };

/** Only fill a field from the map when the customer hasn't typed anything there. */
const fill = (current: string | null | undefined, suggestion: string | null | undefined) =>
  current?.trim() ? current : (suggestion ?? current ?? '');

/**
 * Step 2 of adding an address (step 1 is pinning it on the map). Details are typed by hand;
 * city, state and pin code are pre-filled from the pin when the phone can look them up.
 * The contact phone number is collected here (no SMS OTP at signup).
 */
export function AddressFormSheet({
  visible,
  onClose,
  address,
  onSaved,
  pin,
  prefill,
  pinCheck,
  onChangePin,
}: {
  visible: boolean;
  onClose: () => void;
  address?: Address | null;
  onSaved: (address: Address) => void;
  /** New map pin (from the location picker); falls back to the address's saved pin. */
  pin?: Coords | null;
  prefill?: Partial<AddressInput>;
  pinCheck?: DeliveryCheck | null;
  onChangePin?: () => void;
}) {
  const { Palette } = useTheme();
  const styles = useStyles();
  const { user } = useAuth();
  const toast = useToast();
  const [form, setForm] = useState<AddressInput>(EMPTY);
  const [errors, setErrors] = useState<Errors>({});
  const [saving, setSaving] = useState(false);
  const [kind, setKind] = useState<LabelKind>('Home');
  const [customName, setCustomName] = useState('');
  const nameRef = useRef<TextInputInstance>(null);

  // Prefill each time the sheet opens (state adjusted during render, not in an effect).
  const [openedFor, setOpenedFor] = useState<Address | null | undefined>(visible ? address : undefined);
  const [wasVisible, setWasVisible] = useState(false);
  if (visible !== wasVisible || (visible && address !== openedFor)) {
    setWasVisible(visible);
    setOpenedFor(address);
    if (visible) {
      setErrors({});
      const base: AddressInput = address
        ? {
            ...address,
            line2: address.line2 ?? '',
            landmark: address.landmark ?? '',
          }
        : { ...EMPTY, full_name: user?.full_name ?? '', phone: user?.phone ?? '' };
      const savedKind = kindOf(base.label);
      setKind(savedKind);
      // A legacy plain "Other" label starts empty so the customer can give it a real name.
      setCustomName(savedKind === 'Other' && base.label.trim().toLowerCase() !== 'other' ? base.label.trim() : '');
      setForm({
        ...base,
        line2: fill(base.line2, prefill?.line2),
        city: fill(base.city, prefill?.city),
        state: fill(base.state, prefill?.state),
        pin_code: fill(base.pin_code, prefill?.pin_code),
      });
    }
  }

  const coords: Coords | null =
    pin ?? (address?.latitude != null && address.longitude != null ? { latitude: address.latitude, longitude: address.longitude } : null);

  const set = (key: keyof AddressInput) => (value: string) => {
    setForm((f) => ({ ...f, [key]: value }));
    if (errors[key]) setErrors((e) => ({ ...e, [key]: undefined }));
  };

  function validate(): boolean {
    const next: Errors = {};
    if (form.line1.trim().length < 3) next.line1 = 'Add your flat, floor or house number.';
    if (form.city.trim().length < 2) next.city = 'Enter the city.';
    if (form.state.trim().length < 2) next.state = 'Enter the state.';
    if (!/^[1-9][0-9]{5}$/.test(form.pin_code)) next.pin_code = 'Enter a 6-digit pin code.';
    if (form.full_name.trim().length < 2) next.full_name = 'Enter the receiver’s name.';
    if (!/^\+?[0-9]{10,13}$/.test(form.phone.trim())) next.phone = 'Enter a 10-digit mobile number.';
    if (kind === 'Other' && !customName.trim()) next.label = 'Name this address, like “Mom’s place”.';
    setErrors(next);
    if (Object.keys(next).length) haptic.error();
    return Object.keys(next).length === 0;
  }

  async function save() {
    if (!validate()) return;
    setSaving(true);
    try {
      const body: AddressInput = {
        ...form,
        label: kind === 'Other' ? customName.trim().slice(0, ADDRESS_NAME_MAX) : kind,
        phone: form.phone.trim(),
        line2: form.line2?.trim() || null,
        landmark: form.landmark?.trim() || null,
        latitude: coords?.latitude ?? null,
        longitude: coords?.longitude ?? null,
      };
      const saved = address ? await api.updateAddress(address.id, body) : await api.createAddress(body);
      haptic.success();
      if (saved.delivery?.reason === 'outside') toast.show('Saved. We don’t deliver to this spot yet.', 'info');
      else toast.show(address ? 'Address updated' : 'Address saved');
      onSaved(saved);
      onClose();
    } catch (e) {
      toast.show(e instanceof Error ? e.message : 'Could not save this address.', 'error');
    } finally {
      setSaving(false);
    }
  }

  return (
    <BottomSheet
      visible={visible}
      onClose={onClose}
      title={address ? 'Edit address' : 'Add address details'}
      subtitle="Our rider uses these to find your door."
      maxHeightRatio={0.94}
      footer={<Button label={address ? 'Save changes' : 'Save address'} onPress={() => void save()} loading={saving} variant="brand" />}>
      <View style={styles.pinRow}>
        <View style={styles.pinIcon}>
          <MapPinned size={18} color={Palette.primaryBright} />
        </View>
        <View style={styles.flex}>
          <Text style={styles.pinTitle}>{coords ? 'Pinned on the map' : 'No map pin yet'}</Text>
          {coords ? (
            <DeliveryPill delivery={pinCheck ?? address?.delivery ?? null} />
          ) : (
            <Text style={styles.pinHint}>We need the exact spot to check delivery.</Text>
          )}
        </View>
        {onChangePin ? (
          <PressableScale accessibilityRole="button" onPress={onChangePin} style={styles.pinChange}>
            <Text style={styles.pinChangeText}>{coords ? 'Change' : 'Pin on map'}</Text>
          </PressableScale>
        ) : null}
      </View>

      <TextField label="House / flat / floor no." value={form.line1} onChangeText={set('line1')} error={errors.line1} placeholder="Flat 302, 3rd floor" />
      <TextField label="Building, street or area (optional)" value={form.line2 ?? ''} onChangeText={set('line2')} placeholder="Green View Apartments, Sector 21" />
      <TextField label="Landmark (optional)" value={form.landmark ?? ''} onChangeText={set('landmark')} placeholder="Near the metro gate" />
      <View style={styles.row}>
        <View style={styles.flex}>
          <TextField label="City" value={form.city} onChangeText={set('city')} error={errors.city} placeholder="City" />
        </View>
        <View style={styles.flex}>
          <TextField label="State" value={form.state} onChangeText={set('state')} error={errors.state} placeholder="State" />
        </View>
      </View>
      <TextField
        label="PIN code"
        value={form.pin_code}
        onChangeText={(t) => set('pin_code')(t.replace(/\D/g, ''))}
        error={errors.pin_code}
        keyboardType="number-pad"
        maxLength={6}
        placeholder="6-digit pin code"
        style={Typography.tabularNums}
      />

      <Text style={styles.section}>Receiver details</Text>
      <TextField label="Receiver’s name" value={form.full_name} onChangeText={set('full_name')} error={errors.full_name} autoComplete="name" placeholder="Full name" />
      <TextField
        label="Mobile number"
        value={form.phone}
        onChangeText={(t) => set('phone')(t.replace(/[^\d+]/g, ''))}
        error={errors.phone}
        keyboardType="phone-pad"
        autoComplete="tel"
        maxLength={13}
        placeholder="10-digit mobile number"
        style={Typography.tabularNums}
      />

      <Text style={styles.section}>Save address as</Text>
      <View style={styles.labels}>
        {ADDRESS_LABELS.map(({ value, icon: Icon }) => {
          const selected = kind === value;
          return (
            <PressableScale
              key={value}
              accessibilityRole="radio"
              accessibilityState={{ selected }}
              onPress={() => {
                haptic.pill();
                setKind(value);
                if (errors.label) setErrors((e) => ({ ...e, label: undefined }));
                if (value === 'Other') setTimeout(() => nameRef.current?.focus(), 120);
              }}
              style={[styles.label, selected && styles.labelSelected]}>
              <Icon size={16} color={selected ? Palette.primaryInk : Palette.textSecondary} />
              <Text style={[styles.labelText, selected && styles.labelTextSelected]}>{value}</Text>
            </PressableScale>
          );
        })}
      </View>
      {kind === 'Other' ? (
        <TextField
          ref={nameRef}
          label="Address name"
          value={customName}
          onChangeText={(t) => {
            setCustomName(t);
            if (errors.label) setErrors((e) => ({ ...e, label: undefined }));
          }}
          error={errors.label}
          hint={errors.label ? null : `Shown at the top of the app and at checkout · ${customName.length}/${ADDRESS_NAME_MAX}`}
          maxLength={ADDRESS_NAME_MAX}
          autoCapitalize="words"
          placeholder="e.g. Mom’s place, Library, Friend’s flat"
          returnKeyType="done"
        />
      ) : null}
      <View style={styles.defaultRow}>
        <Text style={styles.defaultText}>Make this my default address</Text>
        <Switch
          value={Boolean(form.is_default)}
          onValueChange={(v) => {
            haptic.pill();
            setForm((f) => ({ ...f, is_default: v }));
          }}
          trackColor={{ true: Palette.primaryBright, false: Palette.border }}
          thumbColor={Palette.surface}
        />
      </View>
    </BottomSheet>
  );
}

const useStyles = createStyles(({ Palette }) => StyleSheet.create({
  pinRow: { flexDirection: 'row', alignItems: 'center', gap: Space.md, padding: Space.md, borderRadius: Radii.lg, backgroundColor: Palette.canvas, borderWidth: 1, borderColor: Palette.border },
  pinIcon: { width: 36, height: 36, borderRadius: Radii.sm, backgroundColor: Palette.primarySoft, alignItems: 'center', justifyContent: 'center' },
  pinTitle: { ...Typography.label, color: Palette.textPrimary },
  pinHint: { ...Typography.caption, fontFamily: Fonts.medium, color: Palette.textMuted },
  pinChange: { minHeight: Layout.minTouchTarget, justifyContent: 'center', paddingHorizontal: Space.sm },
  pinChangeText: { ...Typography.label, color: Palette.primaryBright },
  section: { ...Typography.label, color: Palette.textMuted, marginTop: Space.xs },
  labels: { flexDirection: 'row', gap: Space.sm, flexWrap: 'wrap' },
  label: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.xs,
    paddingHorizontal: Space.md,
    minHeight: Layout.minTouchTarget,
    borderRadius: Radii.pill,
    borderWidth: 1.5,
    borderColor: Palette.border,
  },
  labelSelected: { borderColor: Palette.primaryBright, backgroundColor: Palette.primarySoft },
  labelText: { ...Typography.caption, color: Palette.textSecondary },
  labelTextSelected: { color: Palette.primaryInk },
  row: { flexDirection: 'row', gap: Space.md },
  flex: { flex: 1, gap: Space.xs },
  defaultRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: Layout.minTouchTarget,
  },
  defaultText: { ...Typography.body, color: Palette.textPrimary },
}));
