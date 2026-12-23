// What a stored property value means, before anything is drawn: a list of ids,
// a checklist's items and progress, where a link leads. Pure and shared by both
// frontends (spec 035, R1), so a value cannot read one way in one of them and
// another way in the other. Checked by web/scripts/check-cellvalue.mjs.

import type { ChecklistItem } from './types';

// idList reads a list-shaped value (relation, multiselect). A single id stored
// WITHOUT its list counts as a one-element list: agents used to write
// {"system": "abc"} and the server stored it verbatim, after which this cell
// rendered nothing at all while the row still grouped and filtered correctly —
// so the property looked switched off rather than misshapen. Writes are
// normalised on the server now; this keeps older rows readable.
export function idList(value: unknown): string[] {
  if (Array.isArray(value)) return value as string[];
  return typeof value === 'string' && value !== '' ? [value] : [];
}

export function checklistItems(value: unknown): ChecklistItem[] {
  if (!Array.isArray(value)) return [];
  // Tolerant like the select cell: an agent may write plain strings, and older
  // rows may carry items without an id.
  //
  // Empty items are KEPT. Dropping them here looked tidy and broke adding
  // entirely: a fresh sub-task starts empty, so it vanished on the very next
  // render and the + button appeared to do nothing. They are cleaned up when
  // the editor closes instead.
  return value.map((v, i) =>
    typeof v === 'string'
      ? { id: 'i' + i, text: v, done: false }
      : ({ id: String((v as ChecklistItem)?.id ?? 'i' + i), text: String((v as ChecklistItem)?.text ?? ''), done: (v as ChecklistItem)?.done === true } as ChecklistItem),
  );
}

/** How far a checklist is: its items done and in all. A half-typed sub-task
 *  must not dilute the percentage, so only items that say something count. */
export function checklistProgress(items: ChecklistItem[]): { done: number; total: number } {
  const named = items.filter((i) => i.text.trim() !== '');
  return { done: named.filter((i) => i.done).length, total: named.length };
}

/** Where a stored address leads and what to show for it. The chip shows the
 *  host, the full address is what opens; a whole URL on a board card is noise.
 *  A scheme counts only when no port number follows its colon:
 *  "intranet.local:8080/wiki" would otherwise parse as the scheme
 *  "intranet.local:" and lose the link it always had. Only http and https may
 *  be opened, so a stored javascript: address stays text (href is ''). */
export function linkTarget(raw: string): { href: string; label: string } {
  try {
    const url = new URL(/^[a-z][a-z\d+.-]*:(?!\d)/i.test(raw) ? raw : 'https://' + raw);
    if (url.protocol === 'http:' || url.protocol === 'https:') {
      return { href: url.href, label: url.hostname.replace(/^www\./, '') };
    }
  } catch { /* An unfinished address can still be edited. */ }
  return { href: '', label: raw };
}

/** The member a stored person names: by id first, then by name, so a value an
 *  agent wrote as plain text still finds its person. */
export function findPerson<M extends { userId: string; name: string }>(raw: string, members: readonly M[]): M | undefined {
  const lower = raw.toLowerCase();
  return members.find((m) => m.userId === raw) ?? members.find((m) => m.name.toLowerCase() === lower);
}
