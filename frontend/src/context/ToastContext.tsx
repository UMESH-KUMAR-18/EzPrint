import { CircleAlert, CircleCheck, Info } from 'lucide-react-native';
import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, { FadeInUp, FadeOutUp, LinearTransition } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { DarkPalette, Motion, Radii, Space, Typography } from '@/constants/designTokens';
import { createStyles } from '@/context/ThemeContext';
import { haptic } from '@/lib/haptics';

type ToastKind = 'success' | 'error' | 'info';
interface Toast {
  id: number;
  kind: ToastKind;
  message: string;
}

interface ToastContextValue {
  show: (message: string, kind?: ToastKind) => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

export function ToastProvider({ children }: { children: ReactNode }) {
  const styles = useStyles();
  const [toasts, setToasts] = useState<Toast[]>([]);
  const nextId = useRef(1);
  const insets = useSafeAreaInsets();

  const show = useCallback((message: string, kind: ToastKind = 'success') => {
    const id = nextId.current++;
    if (kind === 'error') haptic.error();
    setToasts((current) => [...current.slice(-2), { id, kind, message }]);
    setTimeout(() => {
      setToasts((current) => current.filter((t) => t.id !== id));
    }, Motion.toastDurationMs);
  }, []);

  const value = useMemo(() => ({ show }), [show]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      <View pointerEvents="none" style={[styles.host, { top: insets.top + Space.sm }]}>
        {toasts.map((toast) => {
          const Icon = toast.kind === 'success' ? CircleCheck : toast.kind === 'error' ? CircleAlert : Info;
          const tint =
            toast.kind === 'success'
              ? DarkPalette.slaSuccess
              : toast.kind === 'error'
                ? DarkPalette.error
                : DarkPalette.primaryBright;
          return (
            <Animated.View
              key={toast.id}
              entering={FadeInUp.springify().damping(Motion.snappySpring.damping)}
              exiting={FadeOutUp.duration(Motion.fastTransitionMs)}
              layout={LinearTransition.springify()}
              style={styles.toast}
              accessibilityRole="alert">
              <Icon color={tint} size={20} strokeWidth={2.4} />
              <Text style={styles.text}>{toast.message}</Text>
            </Animated.View>
          );
        })}
      </View>
    </ToastContext.Provider>
  );
}

export function useToast(): ToastContextValue {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast must be used inside ToastProvider');
  return ctx;
}

const useStyles = createStyles(({ Palette, Elevation }) => StyleSheet.create({
  host: {
    position: 'absolute',
    left: Space.lg,
    right: Space.lg,
    alignItems: 'center',
    gap: Space.sm,
    zIndex: 1000,
  },
  toast: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Space.sm,
    maxWidth: 520,
    backgroundColor: Palette.inverseSurface,
    paddingHorizontal: Space.lg,
    paddingVertical: Space.md,
    borderRadius: Radii.lg,
    ...Elevation.floating,
  },
  text: {
    ...Typography.body,
    color: Palette.textInverse,
    flexShrink: 1,
  },
}));
