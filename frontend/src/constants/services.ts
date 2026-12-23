import {
  BookOpen,
  Camera,
  FileText,
  Image as ImageIcon,
  Layers,
  QrCode,
  SquareUser,
  Sticker,
  Tags,
  UtensilsCrossed,
  type LucideIcon,
} from 'lucide-react-native';

import { Palette } from '@/constants/designTokens';

export interface ServiceVisual {
  icon: LucideIcon;
  ink: string;
  tint: string;
}

/** Icon + decorative accent for each service tile (colours come from designTokens only). */
export const SERVICE_VISUALS: Record<string, ServiceVisual> = {
  'document-printing': { icon: FileText, ink: Palette.primary, tint: Palette.primarySoft },
  'photo-printing': { icon: ImageIcon, ink: Palette.accentPink, tint: Palette.accentPinkSoft },
  'id-photos': { icon: SquareUser, ink: Palette.accentSky, tint: Palette.accentSkySoft },
  polaroids: { icon: Camera, ink: Palette.accentViolet, tint: Palette.accentVioletSoft },
  'project-binding': { icon: BookOpen, ink: Palette.accentSlate, tint: Palette.accentSlateSoft },
  lamination: { icon: Layers, ink: Palette.primaryBright, tint: Palette.primarySoft },
  stickers: { icon: Sticker, ink: Palette.accentFuchsia, tint: Palette.accentFuchsiaSoft },
  menus: { icon: UtensilsCrossed, ink: Palette.accentRose, tint: Palette.accentRoseSoft },
  labels: { icon: Tags, ink: Palette.accentSlate, tint: Palette.accentSlateSoft },
  'qr-cards': { icon: QrCode, ink: Palette.accentCyan, tint: Palette.accentCyanSoft },
};

export const FALLBACK_VISUAL: ServiceVisual = {
  icon: FileText,
  ink: Palette.primary,
  tint: Palette.primarySoft,
};

export function visualFor(slug: string): ServiceVisual {
  return SERVICE_VISUALS[slug] ?? FALLBACK_VISUAL;
}
