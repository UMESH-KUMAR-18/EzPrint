import { StyleSheet, Text, View } from 'react-native';

import { Fonts, LightPalette } from '@/constants/designTokens';

/**
 * The EzPrint logo: a rounded tile with a bold "e". Same design as the app icon
 * (assets/images/icon.png), so what people tap on their home screen is what they see in the app.
 *
 * - `light` (default): white tile, indigo "e", for indigo backgrounds (splash, auth hero).
 * - `brand`: indigo tile, white "e", for light backgrounds (home sign-off).
 */
export function LogoTile({ size = 40, tone = 'light', faded = false }: { size?: number; tone?: 'light' | 'brand'; faded?: boolean }) {
  const brand = tone === 'brand';
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[
        styles.tile,
        {
          width: size,
          height: size,
          borderRadius: Math.round(size * 0.27),
          backgroundColor: brand ? LightPalette.primary : LightPalette.surface,
          opacity: faded ? 0.45 : 1,
        },
      ]}>
      <Text
        style={[
          styles.glyph,
          { fontSize: Math.round(size * 0.62), lineHeight: Math.round(size * 0.72), color: brand ? LightPalette.textInverse : LightPalette.primary },
        ]}>
        e
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  tile: { alignItems: 'center', justifyContent: 'center' },
  glyph: { fontFamily: Fonts.extrabold },
});
