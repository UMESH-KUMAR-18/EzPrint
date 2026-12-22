import * as Haptics from 'expo-haptics';
import { Platform } from 'react-native';

import { HapticsPolicy } from '@/constants/designTokens';

type HapticKind = (typeof HapticsPolicy)[keyof typeof HapticsPolicy];

function run(kind: HapticKind): void {
  if (Platform.OS === 'web') return;
  const task = (() => {
    switch (kind) {
      case 'light':
        return Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      case 'medium':
        return Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
      case 'selection':
        return Haptics.selectionAsync();
      case 'success':
        return Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      case 'error':
        return Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
    }
  })();
  void task?.catch(() => undefined);
}

/** Tactile feedback mapped 1:1 to `HapticsPolicy` in designTokens.ts. */
export const haptic = {
  pill: () => run(HapticsPolicy.pillToggle),
  stepper: () => run(HapticsPolicy.stepperTick),
  cta: () => run(HapticsPolicy.primaryCta),
  success: () => run(HapticsPolicy.paymentSuccess),
  error: () => run(HapticsPolicy.validationError),
};
