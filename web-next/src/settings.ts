// The browser settings the new frontend shares with web/ (spec 034, R3).
//
// Same keys, same value shapes as web/src/App.tsx writes them: an instance is
// switched between the two frontends by a restart (NIGARI_NEXT), and a person
// who does so finds the same workspace, open tabs, recently opened pages,
// Notes mode and collapsed sidebar. Change a shape here and web/ reads it
// wrongly the next time it starts: the shapes stay as web/ wrote them until
// the switch (#1214).
//
// Expanded branches are new (web/ forgets them on reload), under a key of
// their own that web/ does not read.
//
// A browser that refuses storage (private mode, a blocked site) throws on
// every call: each setting then falls back to its default, as main.tsx does
// for the theme, and a write is dropped.

const KEYS = {
  workspace: 'nigari-ws',
  tabs: 'nigari-tabs',
  recents: 'nigari-recents',
  notesMode: 'nigari-notes-mode',
  sidebarCollapsed: 'nigari-sidebar-collapsed',
  expanded: 'nigari-expanded',
} as const;

/** How many recently opened pages are kept: web/'s number. */
export const RECENTS_KEPT = 8;

function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function write(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* storage refused: the setting lasts this visit only */
  }
}

/** A JSON list of strings, or [] for anything else. */
function readIds(key: string): string[] {
  try {
    const v: unknown = JSON.parse(read(key) ?? '[]');
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

/** A flag as web/ stores it: '1' on, '0' off. */
const readFlag = (key: string) => read(key) === '1';
const writeFlag = (key: string, on: boolean) => write(key, on ? '1' : '0');

export const settings = {
  /** The workspace last chosen; '' for none yet. */
  workspace: () => read(KEYS.workspace) ?? '',
  setWorkspace: (id: string) => write(KEYS.workspace, id),

  /** Open tabs, in order: page ids. */
  tabs: () => readIds(KEYS.tabs),
  setTabs: (ids: string[]) => write(KEYS.tabs, JSON.stringify(ids)),

  /** Recently opened pages, newest first. */
  recents: () => readIds(KEYS.recents),
  /** Puts a page first, keeping RECENTS_KEPT. */
  opened: (id: string) => write(KEYS.recents, JSON.stringify([id, ...readIds(KEYS.recents).filter((x) => x !== id)].slice(0, RECENTS_KEPT))),

  notesMode: () => readFlag(KEYS.notesMode),
  setNotesMode: (on: boolean) => writeFlag(KEYS.notesMode, on),

  sidebarCollapsed: () => readFlag(KEYS.sidebarCollapsed),
  setSidebarCollapsed: (on: boolean) => writeFlag(KEYS.sidebarCollapsed, on),

  /** The expanded branches of one workspace's tree: page ids. */
  expanded: (workspace: string): string[] => {
    try {
      const v: unknown = JSON.parse(read(KEYS.expanded) ?? '{}');
      const list = v && typeof v === 'object' ? (v as Record<string, unknown>)[workspace] : undefined;
      return Array.isArray(list) ? list.filter((x): x is string => typeof x === 'string') : [];
    } catch {
      return [];
    }
  },
  setExpanded: (workspace: string, ids: string[]) => {
    let all: Record<string, unknown> = {};
    try {
      const v: unknown = JSON.parse(read(KEYS.expanded) ?? '{}');
      if (v && typeof v === 'object' && !Array.isArray(v)) all = v as Record<string, unknown>;
    } catch {
      /* a broken value is replaced */
    }
    write(KEYS.expanded, JSON.stringify({ ...all, [workspace]: ids }));
  },
};
