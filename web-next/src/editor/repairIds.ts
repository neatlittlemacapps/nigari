// Repairs the block ids of a shared document that #1364 damaged (spec 033).
//
// Until #1364 was fixed, the shared document got each split before Plate gave
// the new block its id, and each inserted block with Plate's `_id` mark: the
// new block had its neighbour's id, and the editor's own ids never reached
// the document. The server keeps that document, so a page edited before the
// fix opens with one id twice and the last one lost, and its first save
// stores them, which points comments and links at the wrong block. Fixing
// the recording alone leaves those pages as they are (the review of #1364).
//
// The stored body is what the editor that damaged the document saved, with
// the ids it really had: when it still matches the document block for block,
// its ids are put back. Otherwise (the page was edited since, or a block was
// added) only what is plainly wrong is put right: the mark goes, and a
// repeated id gets a new one, as server/blockshape.go does with an old paste.
//
// Kept apart from the editor so scripts/check-editor.mjs can test it.

type Node = { id?: unknown; _id?: unknown; type?: unknown; children?: unknown };

/** One change to one element: a new id, the `_id` mark taken off, or both. */
export type IdRepair = { path: number[]; id?: string; dropMark: boolean };

const isElement = (n: unknown): n is Node => !!n && typeof n === 'object' && Array.isArray((n as Node).children);

function walk(nodes: unknown[], path: number[], visit: (node: Node, path: number[]) => void) {
  nodes.forEach((n, i) => {
    if (!isElement(n)) return;
    visit(n, [...path, i]);
    walk(n.children as unknown[], [...path, i], visit);
  });
}

/** The changes that repair `live`'s ids, or none when nothing is wrong. */
export function idRepairs(live: unknown[], stored: unknown[] | null, fresh: () => string): IdRepair[] {
  let damaged = false;
  const count = new Map<unknown, number>();
  walk(live, [], (n) => {
    if (n._id !== undefined) damaged = true;
    if (typeof n.id === 'string') count.set(n.id, (count.get(n.id) ?? 0) + 1);
  });
  if ([...count.values()].some((c) => c > 1)) damaged = true;
  if (!damaged) return [];

  // The stored ids, by top-level block, when the body still lines up with
  // the document and is itself sound.
  const storedIds = stored?.map((b) => (isElement(b) ? b.id : undefined));
  const lined =
    !!stored &&
    !!storedIds &&
    stored.length === live.length &&
    stored.every((b, i) => isElement(b) && isElement(live[i]) && b.type === (live[i] as Node).type) &&
    storedIds.every((id) => typeof id === 'string' && id !== '') &&
    new Set(storedIds).size === storedIds.length;

  const repairs: IdRepair[] = [];
  const taken = new Set<string>(lined ? (storedIds as string[]) : []);
  const seen = new Set<string>();
  walk(live, [], (n, path) => {
    const top = path.length === 1;
    let id = typeof n.id === 'string' ? n.id : undefined;
    if (top && lined) id = storedIds![path[0]] as string;
    // A nested element whose id a top-level block takes back, or any id
    // already given out above: a new one.
    else if (id !== undefined && (seen.has(id) || taken.has(id))) id = fresh();
    if (id !== undefined) seen.add(id);
    const dropMark = n._id !== undefined;
    const changed = id !== undefined && id !== n.id;
    if (changed || dropMark) repairs.push({ path, ...(changed ? { id } : {}), dropMark });
  });
  return repairs;
}
