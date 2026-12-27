import { IS_MAC } from '../platform';

/** A chord as the person's keyboard writes it: ⌘⇧↑ on a Mac, Ctrl+Shift+↑
 *  elsewhere. */
export function chordLabel(keys: string, mac = IS_MAC): string {
  const parts = keys.split('+').map((k) => {
    switch (k) {
      case 'mod':
        return mac ? '⌘' : 'Ctrl';
      case 'shift':
        return mac ? '⇧' : 'Shift';
      case 'ArrowUp':
        return '↑';
      case 'ArrowDown':
        return '↓';
      case 'Delete':
        return mac ? '⌦' : 'Del';
      default:
        return k.length === 1 ? k.toUpperCase() : k;
    }
  });
  return mac ? parts.join('') : parts.join('+');
}
