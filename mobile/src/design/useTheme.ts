import { palettes, fonts, type, space, radii, touchTarget, type ColorScheme } from './tokens';
import * as motion from './motion';

const theme = (scheme: ColorScheme) => ({
  scheme,
  colors: palettes[scheme],
  fonts,
  type,
  space,
  radii,
  touchTarget,
  motion,
});

export type Theme = ReturnType<typeof theme>;

const light = theme('light');

/** Light only for now; the dark scheme is wired up in sub-phase 5.14. */
export function useTheme(): Theme {
  return light;
}
