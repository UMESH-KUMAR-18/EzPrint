import { createContext, useContext, useMemo, useState, type ReactNode } from 'react';

import type { Quote, Service } from '@/services/api';

export interface DraftFile {
  key: string;
  name: string;
  uri: string;
  mimeType: string;
  size: number;
  progress: number;
  status: 'uploading' | 'done' | 'error';
  uploadId?: string;
  pageCount?: number | null;
  /** Opens page pictures of a document; photos are shown straight from the phone. */
  previewToken?: string | null;
  error?: string;
}

export interface OrderDraft {
  service: Service;
  files: DraftFile[];
  preferences: Record<string, string | number>;
  quote: Quote;
  notes: string;
}

interface DraftContextValue {
  draft: OrderDraft | null;
  setDraft: (draft: OrderDraft | null) => void;
}

const DraftContext = createContext<DraftContextValue | null>(null);

/** Carries the configured order from the service screen to checkout. */
export function OrderDraftProvider({ children }: { children: ReactNode }) {
  const [draft, setDraft] = useState<OrderDraft | null>(null);
  const value = useMemo(() => ({ draft, setDraft }), [draft]);
  return <DraftContext.Provider value={value}>{children}</DraftContext.Provider>;
}

export function useOrderDraft(): DraftContextValue {
  const ctx = useContext(DraftContext);
  if (!ctx) throw new Error('useOrderDraft must be used inside OrderDraftProvider');
  return ctx;
}
