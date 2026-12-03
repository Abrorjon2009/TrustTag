// Motion tokens (phase 5): smooth, never showy. Animate only transform and
// opacity. When useReducedMotion() is true, every animation becomes instant.
import { Easing, useReducedMotion } from 'react-native-reanimated';

export const duration = { fast: 120, base: 220, slow: 360 } as const;

export const easing = Easing.out(Easing.cubic);

/** Spring for sheets and panels. */
export const spring = { damping: 18, stiffness: 220 } as const;

/** Scale applied while a pressable is held. */
export const pressScale = 0.97;

/** List entrance: fade + rise on first mount only. */
export const listEnter = { rise: 8, stagger: 30, maxItems: 8 } as const;

/** Image fade-in over a line-coloured placeholder (expo-image `transition`). */
export const imageFade = 200;

export { useReducedMotion };
