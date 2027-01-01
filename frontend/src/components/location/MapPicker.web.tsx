/**
 * Web fallback: react-native-maps doesn't run in the browser, so the web build pins the
 * device's current location instead (the "Use current location" button moves the pin).
 */
import { Smartphone } from 'lucide-react-native';
import { useEffect, useImperativeHandle, type Ref } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Fonts, Radii, Space, Typography } from '@/constants/designTokens';
import { createStyles, useTheme } from '@/context/ThemeContext';

export interface LatLng {
  latitude: number;
  longitude: number;
}

export interface MapPickerHandle {
  animateTo: (center: LatLng) => void;
}

export type MapZoom = 'street' | 'area' | 'country';

export function MapPicker({
  ref,
  initial,
  onSettle,
}: {
  ref?: Ref<MapPickerHandle>;
  initial: LatLng;
  zoom: MapZoom;
  onMoveStart: () => void;
  onSettle: (center: LatLng) => void;
}) {
  const { Palette } = useTheme();
  const styles = useStyles();
  useImperativeHandle(ref, () => ({ animateTo: (center) => onSettle(center) }), [onSettle]);

  useEffect(() => {
    onSettle(initial);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only the starting point
  }, []);

  return (
    <View style={[StyleSheet.absoluteFill, styles.bg]}>
      {[0.2, 0.4, 0.6, 0.8].map((f) => (
        <View key={`h${f}`} style={[styles.road, styles.roadH, { top: `${f * 100}%` }]} />
      ))}
      {[0.25, 0.5, 0.75].map((f) => (
        <View key={`v${f}`} style={[styles.road, styles.roadV, { left: `${f * 100}%` }]} />
      ))}
      <View style={styles.note}>
        <Smartphone size={16} color={Palette.primaryInk} />
        <Text style={styles.noteText}>Dragging the map works in the EzPrint app. On the web we pin your current location.</Text>
      </View>
    </View>
  );
}

const useStyles = createStyles(({ Palette }) => StyleSheet.create({
  bg: { backgroundColor: Palette.surfaceSubtle, overflow: 'hidden' },
  road: { position: 'absolute', backgroundColor: Palette.surface },
  roadH: { left: 0, right: 0, height: 10 },
  roadV: { top: 0, bottom: 0, width: 10 },
  note: {
    position: 'absolute',
    left: Space.lg,
    right: Space.lg,
    bottom: Space.lg + 56,
    flexDirection: 'row',
    gap: Space.sm,
    alignItems: 'center',
    padding: Space.md,
    borderRadius: Radii.md,
    backgroundColor: Palette.surface,
    borderWidth: 1,
    borderColor: Palette.border,
  },
  noteText: { ...Typography.caption, fontFamily: Fonts.medium, color: Palette.textSecondary, flex: 1 },
}));
