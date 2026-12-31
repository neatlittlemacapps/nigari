import type { PropDef, PropType } from '../../../web/src/types';

// Which properties a form asks for, and what of its answers is stored (spec
// 036, T046): web/'s rules, and the server's (formFillable, server/public_form.go).
// No interface: scripts/check-form.mjs asserts on it.

/** What can be filled in. The rest is computed or linked, or a link and a
 *  checklist, which a form has never asked for. */
const FILLABLE: readonly PropType[] = ['text', 'number', 'select', 'multiselect', 'status', 'date', 'checkbox', 'person', 'files'];
export const isFillable = (prop: PropDef) => FILLABLE.includes(prop.type);

/** A form's fields, in the database's own order, as the server sends them to a
 *  visitor. */
export const formFields = (schema: readonly PropDef[], hidden: readonly string[] = []) => schema.filter((p) => isFillable(p) && !hidden.includes(p.id));

/** What is filled in, as it is typed: a number is still its text. And how far it
 *  got, kept with it: a form that is left while it is being sent is not sent
 *  twice on coming back, nor refused without a word. */
export type Answers = { title: string; values: Readonly<Record<string, unknown>>; step?: 'sending' | 'sent'; /** Why it was not sent. */ refused?: string };
export const NO_ANSWERS: Answers = { title: '', values: {} };

/** The server's own limit, counted as it counts (maxTitleLen, server/ops.go). */
export const MAX_TITLE = 2000;
export const isTitleTooLong = (title: string) => [...title.trim()].length > MAX_TITLE;

/** The values to store: a field left empty is left out, and so is one whose
 *  property has gone meanwhile. */
export function answersOf(fields: readonly PropDef[], values: Answers['values']): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const f of fields) {
    const v = values[f.id];
    if (v === undefined || v === null || (typeof v === 'string' && !v.trim()) || (Array.isArray(v) && !v.length)) continue;
    out[f.id] = f.type === 'number' ? Number(v) : v;
  }
  return out;
}
