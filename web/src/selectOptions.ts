import { t } from './i18n';
import { OPTION_HEXES, optionSlug } from './optionRules';

// The palette's hexes and the id rule are optionRules.ts, shared with web-next.
export { OPTION_HEXES, optionSlug };

// A function rather than a constant, so t() runs at render time — a constant
// would resolve once at import and hold the first language forever. The hex is
// what gets stored, so the name is display only and safe to translate.
export const optionPalette = (): { name: string; hex: string }[] => [
  { name: t('Gray'), hex: OPTION_HEXES[0] },
  { name: t('Brown'), hex: OPTION_HEXES[1] },
  { name: t('Orange'), hex: OPTION_HEXES[2] },
  { name: t('Yellow'), hex: OPTION_HEXES[3] },
  { name: t('Green'), hex: OPTION_HEXES[4] },
  { name: t('Blue'), hex: OPTION_HEXES[5] },
  { name: t('Purple'), hex: OPTION_HEXES[6] },
  { name: t('Pink'), hex: OPTION_HEXES[7] },
  { name: t('Red'), hex: OPTION_HEXES[8] },
];
