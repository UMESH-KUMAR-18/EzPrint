import {
  BookOpen,
  Camera,
  FileText,
  Image as ImageIcon,
  Layers,
  Megaphone,
  QrCode,
  SquareUser,
  Sticker,
  Tags,
  UtensilsCrossed,
  type LucideIcon,
} from 'lucide-react-native';

import type { ThemePalette } from '@/constants/designTokens';
import type { Service } from '@/services/api';

export interface ServiceVisual {
  icon: LucideIcon;
  ink: string;
  tint: string;
}

interface VisualKeys {
  icon: LucideIcon;
  ink: keyof ThemePalette;
  tint: keyof ThemePalette;
}

/** Icon + decorative accent for each service tile (colours come from designTokens only). */
const SERVICE_VISUALS: Record<string, VisualKeys> = {
  'document-printing': { icon: FileText, ink: 'primaryInk', tint: 'primarySoft' },
  'photo-printing': { icon: ImageIcon, ink: 'accentPink', tint: 'accentPinkSoft' },
  'id-photos': { icon: SquareUser, ink: 'accentSky', tint: 'accentSkySoft' },
  polaroids: { icon: Camera, ink: 'accentViolet', tint: 'accentVioletSoft' },
  'project-binding': { icon: BookOpen, ink: 'accentSlate', tint: 'accentSlateSoft' },
  lamination: { icon: Layers, ink: 'primaryBright', tint: 'primarySoft' },
  stickers: { icon: Sticker, ink: 'accentFuchsia', tint: 'accentFuchsiaSoft' },
  menus: { icon: UtensilsCrossed, ink: 'accentRose', tint: 'accentRoseSoft' },
  labels: { icon: Tags, ink: 'accentSlate', tint: 'accentSlateSoft' },
  'qr-cards': { icon: QrCode, ink: 'accentCyan', tint: 'accentCyanSoft' },
  flyers: { icon: Megaphone, ink: 'accentViolet', tint: 'accentVioletSoft' },
};

const FALLBACK_VISUAL: VisualKeys = {
  icon: FileText,
  ink: 'primaryInk',
  tint: 'primarySoft',
};

/** A service's icon and tile colours in the active theme (pass `useTheme().Palette`). */
export function visualFor(slug: string, palette: ThemePalette): ServiceVisual {
  const { icon, ink, tint } = SERVICE_VISUALS[slug] ?? FALLBACK_VISUAL;
  return { icon, ink: palette[ink], tint: palette[tint] };
}

/** Sections, in order, shared by the home dashboard and the Services tab. */
export const SERVICE_GROUPS = [
  { key: 'everyday', title: 'Everyday prints', short: 'Everyday' },
  { key: 'business', title: 'For shops & restaurants', short: 'For business' },
] as const;

export function groupOf(service: Service): (typeof SERVICE_GROUPS)[number]['key'] {
  return service.category ?? 'everyday';
}

/**
 * The few services the dashboard shows. The server decides (`show_on_home`), so adding a new
 * service only adds it to the Services tab. Older servers without the flag: show everything.
 */
export function homeServices(services: Service[]): Service[] {
  if (!services.some((s) => s.show_on_home !== undefined)) return services;
  return services.filter((s) => s.show_on_home);
}

/**
 * "from ₹2 per page": the server computes the true cheapest orderable item from live rates.
 * Older servers without it fall back to the first rate-card line, shown exactly as written.
 */
export function priceText(service: Service): string {
  if (service.price_from) return `from ${service.price_from}${service.price_unit ? ` ${service.price_unit}` : ''}`;
  const rate = service.rate_card[0];
  return rate ? `${rate.label} · ${rate.value}` : '';
}
