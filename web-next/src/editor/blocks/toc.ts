// The table of contents' entries (spec 033, T047): every heading of the page,
// in order, nested ones too (in a toggle, a column). Kept apart from the
// block so scripts/check-editor.mjs can test it without a browser.

export type TocEntry = { id: string; level: 1 | 2 | 3; text: string };

type N = { type?: unknown; id?: unknown; text?: unknown; children?: unknown };

const LEVEL: Record<string, 1 | 2 | 3> = { h1: 1, h2: 2, h3: 3 };

const textOf = (n: N): string =>
  typeof n.text === 'string' ? n.text : Array.isArray(n.children) ? (n.children as N[]).map(textOf).join('') : '';

export function tocEntries(blocks: unknown): TocEntry[] {
  const out: TocEntry[] = [];
  const walk = (list: unknown) => {
    if (!Array.isArray(list)) return;
    for (const b of list as N[]) {
      const level = typeof b.type === 'string' ? LEVEL[b.type] : undefined;
      if (level && typeof b.id === 'string') out.push({ id: b.id, level, text: textOf(b).trim() });
      else walk(b.children);
    }
  };
  walk(blocks);
  return out;
}
