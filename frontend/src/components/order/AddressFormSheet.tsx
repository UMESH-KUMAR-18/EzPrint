import { Briefcase, Building2, CircleCheck, Home, MapPin, Sparkles } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { StyleSheet, Switch, Text, View } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';

import { BottomSheet } from '@/components/ui/BottomSheet';
import { Button } from '@/components/ui/Button';
import { PressableScale } from '@/components/ui/PressableScale';
import { TextField } from '@/components/ui/TextField';
import { Layout, Palette, Radii, Space, Typography } from '@/constants/designTokens';
import { useAuth } from '@/context/AuthContext';
import { useToast } from '@/context/ToastContext';
import { haptic } from '@/lib/haptics';
import { api, type Address, type AddressInput, type PinCodeCheckResult } from '@/services/api';

export const ADDRESS_LABELS = [
  { value: 'Home', icon: Home },
  { value: 'Hostel', icon: Building2 },
  { value: 'Work', icon: Briefcase },
  { value: 'Other', icon: MapPin },
] as const;

export function labelIcon(label: string) {
  return ADDRESS_LABELS.find((l) => l.value === label)?.icon ?? MapPin;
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

/** Add / edit an address. The contact phone number is collected here (no SMS OTP at signup). */
export function AddressFormSheet({
  visible,
  onClose,
  address,
  onSaved,
}: {
  visible: boolean;
  onClose: () => void;
  address?: Address | null;
  onSaved: (address: Address) => void;
}) {
  const { user } = useAuth();
  const toast = useToast();
  const [form, setForm] = useState<AddressInput>(EMPTY);
  const [errors, setErrors] = useState<Errors>({});
  const [saving, setSaving] = useState(false);
  const [lastPinCheck, setPinCheck] = useState<PinCodeCheckResult | null>(null);
  const pinValid = /^[1-9][0-9]{5}$/.test(form.pin_code);
  const pinCheck = pinValid && lastPinCheck?.pin_code === form.pin_code ? lastPinCheck : null;

  // Prefill each time the sheet opens (state adjusted during render, not in an effect).
  const [openedFor, setOpenedFor] = useState<Address | null | undefined>(visible ? address : undefined);
  const [wasVisible, setWasVisible] = useState(false);
  if (visible !== wasVisible || (visible && address !== openedFor)) {
    setWasVisible(visible);
    setOpenedFor(address);
    if (visible) {
      setErrors({});
      setForm(
        address
          ? { ...address, line2: address.line2 ?? '', landmark: address.landmark ?? '' }
          : { ...EMPTY, full_name: user?.full_name ?? '', phone: user?.phone ?? '' }
      );
    }
  }

  useEffect(() => {
    if (!pinValid) return;
    let active = true;
    api
      .checkPin(form.pin_code)
      .then((res) => {
        if (!active) return;
        setPinCheck(res);
        if (res.city) setForm((f) => (f.city ? f : { ...f, city: res.city ?? '' }));
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [form.pin_code, pinValid]);

  const set = (key: keyof AddressInput) => (value: string) => {
    setForm((f) => ({ ...f, [key]: value }));
    if (errors[key]) setErrors((e) => ({ ...e, [key]: undefined }));
  };

  function validate(): boolean {
    const next: Errors = {};
    if (form.full_name.trim().length < 2) next.full_name = 'Enter the receiver’s name.';
    if (!/^\+?[0-9]{10,13}$/.test(form.phone.trim())) next.phone = 'Enter a 10-digit mobile number.';
    if (form.line1.trim().length < 3) next.line1 = 'Add a flat, room or house number.';
    if (form.city.trim().length < 2) next.city = 'Enter the city.';
    if (form.state.trim().length < 2) next.state = 'Enter the state.';
    if (!/^[1-9][0-9]{5}$/.test(form.pin_code)) next.pin_code = 'Enter a 6-digit pin code.';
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
        phone: form.phone.trim(),
        line2: form.line2?.trim() || null,
        landmark: form.landmark?.trim() || null,
      };
      const saved = address ? await api.updateAddress(address.id, body) : await api.createAddress(body);
      haptic.success();
      toast.show(address ? 'Address updated' : 'Address saved');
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
      title={address ? 'Edit address' : 'Add delivery address'}
      subtitle="Our rider will call this number if needed."
      maxHeightRatio={0.94}
      footer={<Button label={address ? 'Save changes' : 'Save address'} onPress={() => void save()} loading={saving} variant="brand" />}>
      <View style={styles.labels}>
        {ADDRESS_LABELS.map(({ value, icon: Icon }) => {
          const selected = form.label === value;
          return (
            <PressableScale
              key={value}
              accessibilityRole="radio"
              accessibilityState={{ selected }}
              onPress={() => set('label')(value)}
              style={[styles.label, selected && styles.labelSelected]}>
              <Icon size={16} color={selected ? Palette.primary : Palette.textSecondary} />
              <Text style={[styles.labelText, selected && styles.labelTextSelected]}>{value}</Text>
            </PressableScale>
          );
        })}
      </View>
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
      {pinCheck ? (
        <Animated.View entering={FadeIn} style={[styles.pinNote, { backgroundColor: pinCheck.serviceable ? Palette.slaSoft : Palette.primarySoft }]}>
          {pinCheck.serviceable ? (
            <CircleCheck size={16} color={Palette.slaSuccess} />
          ) : (
            <Sparkles size={16} color={Palette.primaryBright} />
          )}
          <Text style={[styles.pinNoteText, { color: pinCheck.serviceable ? Palette.slaSuccess : Palette.primary }]}>
            {pinCheck.serviceable ? '24-hour delivery available here' : 'Expanding here soon — you can save it for later'}
          </Text>
        </Animated.View>
      ) : null}
      <TextField label="Flat / room / house no., building" value={form.line1} onChangeText={set('line1')} error={errors.line1} placeholder="Room 204, Aravali Hostel" />
      <TextField label="Area / street (optional)" value={form.line2 ?? ''} onChangeText={set('line2')} placeholder="Campus, sector, street" />
      <TextField label="Landmark (optional)" value={form.landmark ?? ''} onChangeText={set('landmark')} placeholder="Near main gate" />
      <View style={styles.row}>
        <View style={styles.flex}>
          <TextField label="City" value={form.city} onChangeText={set('city')} error={errors.city} placeholder="City" />
        </View>
        <View style={styles.flex}>
          <TextField label="State" value={form.state} onChangeText={set('state')} error={errors.state} placeholder="State" />
        </View>
      </View>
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

const styles = StyleSheet.create({
  labels: { flexDirection: 'row', gap: Space.sm, flexWrap: 'wrap' },
  label: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.xs,
    paddingHorizontal: Space.md,
    minHeight: 38,
    borderRadius: Radii.pill,
    borderWidth: 1.5,
    borderColor: Palette.border,
  },
  labelSelected: { borderColor: Palette.primaryBright, backgroundColor: Palette.primarySoft },
  labelText: { ...Typography.caption, color: Palette.textSecondary },
  labelTextSelected: { color: Palette.primary },
  pinNote: { flexDirection: 'row', gap: Space.sm, alignItems: 'center', padding: Space.md, borderRadius: Radii.md },
  pinNoteText: { ...Typography.caption, flex: 1 },
  row: { flexDirection: 'row', gap: Space.md },
  flex: { flex: 1 },
  defaultRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: Layout.minTouchTarget,
  },
  defaultText: { ...Typography.body, color: Palette.textPrimary },
});
