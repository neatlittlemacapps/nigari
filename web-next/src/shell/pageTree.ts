import { childrenForSection, topLevelForDocs } from '../../../web/src/treeMode';
import type { PageMeta } from '../api';

// The sidebar's tree, built from the page list (spec 034, T010). Pure and
// without React, so scripts/check-page-tree.mjs can test it: which page shows
// where is the rule that has gone wrong twice in web/ (treeMode.ts says how),
// and a tree that leaves a page out still looks like a tree.
//
// It follows web/'s Sidebar.tsx rule for rule, so a workspace shows the same
// pages in either frontend:
// - a page sits under its parent when the parent is shown, else at the top
//   (a parent in the trash or out of reach leaves its child at the top);
// - siblings in their stored order, the id breaking ties;
// - templates and trashed pages are not in the tree;
// - a page whose chain of parents passes through a database belongs to that
//   database (its rows' sub-pages) and is not drawn until databases are
//   (group 3 of #1211): a database is a leaf here;
// - split mode: Documents holds documents, Collections every database not
//   inside another one, a database under a document included (it would
//   otherwise show nowhere); mixed mode: one tree, nothing hidden;
// - the counts are web/'s: every document outside a database, every database.

export type TreeMode = 'split' | 'mixed';

export type TreePage = {
  id: string;
  title: string;
  icon: string;
  type: 'doc' | 'collection';
  shared: boolean;
  children: TreePage[];
};

export type PageTree = {
  /** Documents (split) or the one tree (mixed). */
  docs: TreePage[];
  /** Collections; empty in mixed mode, which has no such section. */
  dbs: TreePage[];
  docCount: number;
  dbCount: number;
  /** Each shown page's parent in the tree, '' at the top: the branches to
   *  open so the current page is in view. */
  parentOf: Map<string, string>;
};

export function pageTree(pages: PageMeta[], workspaceId: string, mode: TreeMode): PageTree {
  const mixed = mode === 'mixed';
  const visible = pages.filter((p) => !p.trashed && p.workspaceId === workspaceId);
  const ids = new Set(visible.map((p) => p.id));
  const byId = new Map(visible.map((p) => [p.id, p]));
  const childrenOf = new Map<string, PageMeta[]>();
  const parentOf = new Map<string, string>();
  for (const p of visible) {
    const key = p.parentId && ids.has(p.parentId) ? p.parentId : '';
    parentOf.set(p.id, key);
    const list = childrenOf.get(key);
    if (list) list.push(p);
    else childrenOf.set(key, [p]);
  }
  for (const list of childrenOf.values()) {
    // Ids are opaque: the tiebreak only has to be stable, not readable.
    list.sort((a, b) => (a.position ?? 0) - (b.position ?? 0) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  }

  const inDatabase = (p: PageMeta): boolean => {
    let cur = p.parentId ? byId.get(p.parentId) : undefined;
    // A loop in stored parents must not hang the sidebar.
    for (let guard = 0; cur && guard < 100; guard++) {
      if (cur.type === 'collection') return true;
      cur = cur.parentId ? byId.get(cur.parentId) : undefined;
    }
    return false;
  };

  const node = (p: PageMeta, seen: Set<string>): TreePage => {
    seen.add(p.id);
    const kids =
      p.type === 'collection'
        ? []
        : childrenForSection(childrenOf.get(p.id) ?? [], 'docs', mixed).filter((k) => !k.isTemplate && !seen.has(k.id));
    return {
      id: p.id,
      title: p.title,
      icon: p.icon,
      type: p.type,
      shared: !!p.shared,
      children: kids.map((k) => node(k, seen)),
    };
  };

  const seen = new Set<string>();
  const top = (childrenOf.get('') ?? []).filter((p) => !p.isTemplate);
  const docs = topLevelForDocs(top, mixed).map((p) => node(p, seen));
  const allDbs = visible.filter((p) => !p.isTemplate && p.type === 'collection');
  const dbs = mixed ? [] : allDbs.filter((p) => !inDatabase(p)).map((p) => node(p, seen));
  const docCount = visible.filter((p) => !p.isTemplate && !inDatabase(p) && (mixed || p.type !== 'collection')).length;
  return { docs, dbs, docCount, dbCount: allDbs.length, parentOf };
}

/** The branches to open so a page is in view: its parents, nearest first. */
export function ancestors(parentOf: Map<string, string>, id: string): string[] {
  const out: string[] = [];
  let cur = parentOf.get(id);
  while (cur && cur !== id && !out.includes(cur)) {
    out.push(cur);
    cur = parentOf.get(cur);
  }
  return out;
}
