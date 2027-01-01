import type { DraftFile } from '@/context/OrderDraftContext';

export const PDF_TYPE = 'application/pdf';
export const WORD_TYPES = ['application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'];

const TYPE_BY_EXTENSION: Record<string, string> = {
  pdf: PDF_TYPE,
  doc: WORD_TYPES[0],
  docx: WORD_TYPES[1],
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  heic: 'image/heic',
  heif: 'image/heif',
};

function extensionOf(name: string): string {
  const dot = name.lastIndexOf('.');
  return dot > 0 ? name.slice(dot + 1).toLowerCase() : '';
}

/**
 * The type to upload a picked file as. Phones often report Word files as "octet-stream" (or nothing),
 * so the file's own extension decides first.
 */
export function fileType(name: string, given: string | null | undefined, fallback: string): string {
  const known = TYPE_BY_EXTENSION[extensionOf(name)];
  if (known) return known;
  if (given === 'image/jpg') return 'image/jpeg';
  return given && Object.values(TYPE_BY_EXTENSION).includes(given) ? given : fallback;
}

export const isImage = (mimeType: string): boolean => mimeType.startsWith('image/');

/** "PDF", "DOCX", "JPG"… for badges and details. */
export function typeLabel(mimeType: string): string {
  if (mimeType === 'image/jpeg') return 'JPG';
  return (Object.keys(TYPE_BY_EXTENSION).find((ext) => TYPE_BY_EXTENSION[ext] === mimeType) ?? 'file').toUpperCase();
}

export function fileSize(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/** "PDF · 12 pages · 1.4 MB" */
export function fileDetails(file: Pick<DraftFile, 'mimeType' | 'size' | 'pageCount'>): string {
  const pages = !isImage(file.mimeType) && file.pageCount ? `${file.pageCount} ${file.pageCount === 1 ? 'page' : 'pages'}` : null;
  return [typeLabel(file.mimeType), pages, file.size > 1 ? fileSize(file.size) : null].filter(Boolean).join(' · ');
}
