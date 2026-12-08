import { useReadOnly, type PlateElementProps } from 'platejs/react';
import { cva } from 'class-variance-authority';
import { t } from '../../i18n';
import { IconPicker } from '../../ui/IconPicker';
import { HUE_ORDER, tintClass, type Hue } from '../../ui/hues';
import { NO_TONE, calloutSymbol, calloutTone } from '../callout';
import { pickerLabels } from './pickerLabels';

// A callout (spec 033, T046; the owner's mockup of 2026-12-08): a text block
// on a wash of colour with a symbol in front. The symbol and the background
// are picked in one panel (ui/IconPicker). Both are fields on the element,
// `emoji` and `tone` (callout.ts reads them, web/'s callouts included); a
// reader sees the symbol and cannot change it.

const look = cva('my-100 flex items-start gap-150 rounded-lg px-200 py-150 text-lg leading-body', {
  variants: {
    tone: Object.fromEntries([['none', 'bg-surface-raised'], ...HUE_ORDER.map((h) => [h, tintClass[h]])]) as Record<Hue | 'none', string>,
  },
});

export function Callout({ attributes, children, element, editor }: PlateElementProps) {
  const readOnly = useReadOnly();
  const fields = element as { tone?: unknown; emoji?: unknown };
  const tone = calloutTone(fields);
  const symbol = calloutSymbol(fields);
  // Part of the undo history: a colour picked by mistake is undone with
  // Ctrl+Z, like a word typed by mistake.
  const set = (fields: Record<string, unknown>) => editor.tf.setNodes(fields, { at: editor.api.findPath(element) });
  return (
    <div {...attributes} className={look({ tone: tone ?? 'none' })}>
      <span contentEditable={false} className="flex select-none">
        <IconPicker
          value={symbol}
          readOnly={readOnly}
          onPick={(emoji) => set({ emoji })}
          onRemove={() => set({ emoji: '' })}
          background={{ label: t('Background'), value: tone, onPick: (h) => set({ tone: h ?? NO_TONE }) }}
          labels={pickerLabels()}
        />
      </span>
      <div className="w-full min-w-0 pt-50">{children}</div>
    </div>
  );
}
