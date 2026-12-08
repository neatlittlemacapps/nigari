import { t } from '../../i18n';
import type { IconPickerLabels } from '../../ui/IconPicker';

/** The icon picker's words, in the reader's language. */
export function pickerLabels(): IconPickerLabels {
  return {
    open: t('Change the symbol'),
    panel: t('Symbol and colour'),
    emoji: t('Emoji'),
    icons: t('Icons'),
    search: t('Search'),
    none: t('Nothing found'),
    iconColour: t('Icon colour'),
    noColour: t('No colour'),
    remove: t('Remove symbol'),
    hues: {
      gray: t('Grey'),
      red: t('Red'),
      orange: t('Orange'),
      yellow: t('Yellow'),
      green: t('Green'),
      teal: t('Teal'),
      blue: t('Blue'),
      purple: t('Purple'),
      pink: t('Pink'),
    },
  };
}
