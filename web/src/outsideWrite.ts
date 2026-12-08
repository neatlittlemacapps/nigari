// What an outside write changes in an open page (spec 030, #26).
//
// A write from outside the editor (an agent's write_content, a REST content
// save, find-and-replace, a restore, an import) used to throw the live
// document away and reload every open editor. Now the server hands it to one
// open editor as the page's body BEFORE and AFTER the write
// (server/outside_write.go), and that editor changes the live document
// itself. This module decides what to change; Editor.tsx carries it out.
//
// It compares before with after, not the live document with after (research
// R1). The live document holds what people typed since the last autosave, in
// blocks the write never touched; converging it to "after" would erase that
// typing. Only the top-level blocks the write added, removed or changed are
// touched, so a cursor, a selection and unsaved text anywhere else stay as
// they are.
//
// Blocks are matched by id first. A block without an id match is matched by
// equal content, in order: a Markdown rewrite gives every block a new id, and
// matching by id alone would replace the whole page for a one-word change.
// What is left over between two matched blocks pairs up by position: a
// reworded paragraph between the same neighbours is the same paragraph
// changed, and stays the same block (with its id, and a caret in it), not a
// removal plus an insert.
//
// A conflict is a block the write changed whose live content differs from
// "before": somebody typed in it after the last autosave (research R7). The
// write still wins there; the caller files a copy of the live document in
// the page history first, so neither side's text is lost.
//
// Pure: no editor, no React. scripts/check-outside-write.mjs checks it.
// The new editor imports it as it is (web-next/src/editor/outside.ts): a
// change here changes both editors.

/** A top-level block as BlockNote stores it: an id plus anything else. */
export interface OutsideBlock {
  id?: string;
  [key: string]: unknown;
}

export type OutsideStep =
  /** Change the live block `id` to `block` (its id is kept). */
  | { kind: 'replace'; id: string; block: OutsideBlock }
  /** Remove the live block `id`. */
  | { kind: 'remove'; id: string }
  /** Insert `block` after the live block `after`, before `before`, or into an empty document. */
  | { kind: 'insert'; block: OutsideBlock; after?: string; before?: string };

export interface OutsidePlan {
  steps: OutsideStep[];
  /** A block the write changed or removed was also changed in the live document. */
  conflict: boolean;
}

/** The content of a block without any id, as a stable string: two blocks
 *  with the same text, type and props are equal wherever their ids differ. */
export function blockKey(block: unknown): string {
  return JSON.stringify(stripIds(block));
}

function stripIds(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(stripIds);
  if (v && typeof v === 'object') {
    const out: Record<string, unknown> = {};
    for (const k of Object.keys(v as Record<string, unknown>).sort()) {
      if (k === 'id') continue;
      out[k] = stripIds((v as Record<string, unknown>)[k]);
    }
    return out;
  }
  return v;
}

/** Pairs the blocks of `a` with those of `b`, in order, by id and then by
 *  equal content. Returns, for each index of `a`, the index in `b` or -1.
 *  Greedy, so a block that moved up is a removal plus an insert: correct, and
 *  linear, which a longest-common-subsequence over a 3,000-block page is not. */
function pair(a: OutsideBlock[], b: OutsideBlock[]): number[] {
  const byId = new Map<string, number>();
  const byKey = new Map<string, number[]>();
  b.forEach((blk, j) => {
    if (blk.id) byId.set(blk.id, j);
    const k = blockKey(blk);
    const list = byKey.get(k);
    if (list) list.push(j);
    else byKey.set(k, [j]);
  });
  const used = new Set<number>();
  const out: number[] = [];
  let last = -1;
  for (const blk of a) {
    let j = blk.id !== undefined ? byId.get(blk.id) : undefined;
    if (j === undefined || j <= last || used.has(j)) {
      j = (byKey.get(blockKey(blk)) ?? []).find((c) => c > last && !used.has(c));
    }
    if (j === undefined) {
      out.push(-1);
      continue;
    }
    used.add(j);
    out.push(j);
    last = j;
  }
  return out;
}

/** Plans how to change `live` so that it takes the outside write from
 *  `before` to `after`, touching nothing else. `newId` names a block the write
 *  added without an id, so a later insert can be anchored to it. */
export function planOutsideWrite(
  before: OutsideBlock[],
  after: OutsideBlock[],
  live: OutsideBlock[],
  newId: () => string,
): OutsidePlan {
  const steps: OutsideStep[] = [];
  let conflict = false;

  // Which after-block each before-block became (-1: removed by the write).
  const toAfter = pairGaps(pair(before, after), after.length);
  // Which live block each before-block is now (-1: gone from the live document).
  const toLive = pair(before, live);
  const fromAfter = new Array<number>(after.length).fill(-1);
  toAfter.forEach((j, i) => {
    if (j >= 0) fromAfter[j] = i;
  });

  // Removed and changed blocks.
  before.forEach((blk, i) => {
    const l = toLive[i];
    const j = toAfter[i];
    if (j >= 0 && blockKey(after[j]) === blockKey(blk)) return; // untouched by the write
    if (l < 0) return; // already gone from the live document: nothing to change
    const liveBlock = live[l];
    const id = liveBlock.id;
    if (!id) return;
    if (blockKey(liveBlock) !== blockKey(blk)) conflict = true;
    if (j < 0) steps.push({ kind: 'remove', id });
    else steps.push({ kind: 'replace', id, block: withoutId(after[j]) });
  });

  // Added blocks, each placed after the live block of the nearest kept block
  // before it, or before the first live block when nothing precedes it.
  let anchor: string | undefined;
  const liveIdOfAfter = (j: number): string | undefined => {
    const i = fromAfter[j];
    if (i < 0) return undefined;
    const l = toLive[i];
    return l >= 0 ? live[l].id : undefined;
  };
  after.forEach((blk, j) => {
    const kept = liveIdOfAfter(j);
    if (kept) {
      anchor = kept;
      return;
    }
    if (fromAfter[j] >= 0) {
      // A block the write kept or changed that is gone from the live
      // document (deleted there since the last autosave): the person's
      // deletion stands.
      return;
    }
    const block = { ...blk, id: blk.id ?? newId() };
    if (anchor) {
      steps.push({ kind: 'insert', block, after: anchor });
    } else {
      const first = live.find((b) => b.id)?.id;
      steps.push(first ? { kind: 'insert', block, before: first } : { kind: 'insert', block });
    }
    anchor = block.id;
  });

  return { steps, conflict };
}

/** Pairs the blocks left unmatched between two matched ones by position:
 *  the first leftover before-block of a gap with the first leftover
 *  after-block of the same gap, and so on. */
function pairGaps(toB: number[], bLength: number): number[] {
  const out = [...toB];
  let i = 0;
  let lastB = -1;
  while (i <= out.length) {
    // The gap runs from i to the next matched a-block (or the end).
    let k = i;
    while (k < out.length && out[k] < 0) k++;
    const nextB = k < out.length ? out[k] : bLength;
    let b = lastB + 1;
    for (let a = i; a < k && b < nextB; a++, b++) out[a] = b;
    if (k >= out.length) break;
    lastB = out[k];
    i = k + 1;
  }
  return out;
}

function withoutId(block: OutsideBlock): OutsideBlock {
  const { id: _id, ...rest } = block;
  return rest;
}
