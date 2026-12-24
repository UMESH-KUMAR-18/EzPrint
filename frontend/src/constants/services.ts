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

import { Palette } from '@/constants/designTokens';
import type { Service } from '@/services/api';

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
  flyers: { icon: Megaphone, ink: Palette.accentViolet, tint: Palette.accentVioletSoft },
};

export const FALLBACK_VISUAL: ServiceVisual = {
  icon: FileText,
  ink: Palette.primary,
  tint: Palette.primarySoft,
};

export function visualFor(slug: string): ServiceVisual {
  return SERVICE_VISUALS[slug] ?? FALLBACK_VISUAL;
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
