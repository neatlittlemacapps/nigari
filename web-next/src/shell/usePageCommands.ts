import { useRef } from 'react';
import { api, type PageMeta, type Workspace } from '../api';
import { t } from '../i18n';
import { navigate, pagePath } from '../router';
import type { PageAction } from '../actions/page';
import type { Placed } from '../pages/pageHost';
import type { TreePlace } from '../ui/Tree';
import { ancestors } from './pageTree';

// What the sidebar's page commands do (spec 034, T023–T025), each through the
// route the current frontend uses, so the server's checks are the same ones:
// a refusal is said over the screen in the server's words (serverErrors.ts),
// and the tree is loaded again either way, so it shows what the server holds.

/** What the sidebar's menu runs by itself: where a page goes takes an answer
 *  first (moveTo), and the rest is the page's own menu's. */
export type PageCommand = Exclude<PageAction['id'], 'moveToWorkspace' | 'description' | 'comments' | 'visibility' | 'shareToWeb' | 'fullWidth'>;

/** Says how something ended; '' takes back what was said. `action`: a way to
 *  undo it. */
export type Tell = (message: string, failed?: boolean, action?: { label: string; run: () => void }) => void;

export type PageCommands = {
  run: (action: PageCommand, id: string) => void;
  /** `say`: where a refusal is said; over the screen without it. */
  favourite: (id: string, say?: (error: string) => void) => void;
  /** Also a page the list does not hold, a database's row. Of a template,
   *  `tell` says that it went and offers Undo (FR-010); over the screen
   *  without it. */
  trash: (page: Placed, say?: (error: string) => void, tell?: Tell) => Promise<boolean>;
  /** Makes a page from a template and opens it; answers whether it did. */
  fromTemplate: (id: string, tell?: Tell) => Promise<boolean>;
  /** An ordinary page again. */
  removeTemplateFlag: (id: string, tell?: Tell) => Promise<boolean>;
  /** To the top of another workspace, with what is under it. */
  moveTo: (id: string, workspace: Workspace) => void;
  /** A page made inside another (the row's +), or at the top (New page);
   *  or a database (New database). */
  add: (parentId: string | null, type?: PageMeta['type']) => void;
  rename: (id: string, title: string) => void;
  drop: (id: string, target: string, place: TreePlace) => void;
  /** Whether it was done: a refusal is said over the screen, so the trash
   *  closes to show it. */
  restore: (id: string) => Promise<boolean>;
  deleteForever: (id: string) => Promise<boolean>;
  /** Reads the page list again: something changed that nothing tells of. */
  reload: () => void;
};

type Deps = {
  pages: PageMeta[] | null;
  templates: PageMeta[];
  toggleFavorite: (id: string) => Promise<unknown>;
  workspace: Workspace | undefined;
  /** The page on screen. */
  current: string | undefined;
  reload: () => void;
  setError: (message: string) => void;
  /** How something ended that the screen does not show by itself, also from
   *  the drawer, which covers the screen and closes for it. */
  announce: Tell;
  onOpen: (id: string) => void;
  /** A page was made: open it, its title ready to type on a desktop. */
  onMade: (id: string, parentId: string | null, type: PageMeta['type']) => void;
  /** Rename was chosen: the row's title becomes a field. */
  onRenaming: (id: string) => void;
  /** Open in new tab: a document tab beside the one on screen (US8). */
  onOpenInNewTab: (id: string) => void;
};

const message = (e: unknown) => (e instanceof Error && e.message) || t('Something went wrong. Try again.');

/** Said of a template that went while it was offered. */
export const templateGone = (title: string | undefined) => t('The template “{name}” is no longer there. Somebody may have moved it to the trash.', { name: title || t('Untitled') });

/** A page's siblings in their order, the page itself left out. */
function siblings(pages: PageMeta[], ws: string, parent: string | null, without: string): PageMeta[] {
  return pages
    .filter((p) => !p.trashed && p.workspaceId === ws && (p.parentId || null) === parent && p.id !== without)
    .sort((a, b) => (a.position ?? 0) - (b.position ?? 0) || (a.id < b.id ? -1 : 1));
}

/** Where a page dropped on another goes, as web/'s sidebar works it out:
 *  inside, after its last page; before or after, halfway to the neighbour on
 *  that side, or one step past the end. */
export function dropSpot(pages: PageMeta[], ws: string, id: string, target: PageMeta, place: TreePlace): { parentId: string | null; position: number } {
  if (place === 'inside') {
    const kids = siblings(pages, ws, target.id, id);
    return { parentId: target.id, position: kids.length ? (kids[kids.length - 1].position ?? 0) + 1 : 1 };
  }
  const parentId = target.parentId || null;
  const list = siblings(pages, ws, parentId, id);
  const i = list.findIndex((p) => p.id === target.id);
  const at = target.position ?? 0;
  const next = place === 'before' ? list[i - 1] : list[i + 1];
  const position = next ? (at + (next.position ?? 0)) / 2 : place === 'before' ? at - 1 : at + 1;
  return { parentId, position };
}

export function usePageCommands(d: Deps): PageCommands {
  const pages = d.pages ?? [];
  const ws = d.workspace?.id ?? '';
  const byId = new Map(pages.map((p) => [p.id, p]));
  const parentOf = new Map(pages.flatMap((p) => (p.parentId ? [[p.id, p.parentId] as [string, string]] : [])));

  const attempt = (work: Promise<unknown>, say = d.setError): Promise<boolean> =>
    work.then(
      () => {
        d.reload();
        return true;
      },
      (e: unknown) => {
        say(message(e));
        d.reload();
        return false;
      },
    );

  const move = (id: string, parentId: string | null, position: number) => attempt(api.updatePage(id, { parentId, position }));

  const add = (parentId: string | null, type: PageMeta['type'] = 'doc') => {
    d.setError('');
    if (!ws) return;
    api.createPage(ws, '', parentId, type).then(
      (p) => {
        d.reload();
        d.onMade(p.id, parentId, type);
      },
      (e: unknown) => d.setError(message(e)),
    );
  };

  const favourite = (id: string, say = d.setError) => {
    say('');
    void attempt(d.toggleFavorite(id), say);
  };

  const trash = ({ id, parentId: up }: Placed, say = d.setError, tell: Tell = d.announce) => {
    say('');
    const from = location.pathname;
    const template = d.templates.find((p) => p.id === id);
    const back = () => void attempt(api.restorePage(id), (why) => tell(why, true)).then((is) => is && tell(''));
    const went = attempt(
      api.trashPage(id).then(async () => {
        // The page on screen went, or the page it is under: its parent
        // (still here) or home, as web/ does. Not from a page opened since.
        // What is under a template is in no list: the server knows.
        const { current } = d;
        const gone =
          !!current &&
          (current === id || ancestors(parentOf, current).includes(id) || (!!template && !byId.has(current) && (await api.page(current).then((p) => !!p.trashed, () => false))));
        if (gone && location.pathname === from) {
          navigate(up && byId.get(up) && !byId.get(up)!.trashed ? pagePath(up) : '/', true);
        }
      }),
      say,
    );
    if (!template) return went;
    return went.then((is) => {
      if (is) tell(t('“{name}” is in the trash.', { name: template.title || t('Untitled') }), false, { label: t('Undo'), run: back });
      return is;
    });
  };

  // Asked for again while it is being made, one page is enough.
  const making = useRef(false);
  const fromTemplate = async (id: string, tell: Tell = d.announce) => {
    if (making.current) return false;
    making.current = true;
    tell('');
    try {
      // The server copies one from the trash as well, and what is in the trash
      // is no template to start from: looked up first.
      if (!(await api.templates()).some((p) => p.id === id)) {
        tell(templateGone(d.templates.find((p) => p.id === id)?.title), true);
        d.reload();
        return false;
      }
      const made = await api.pageFromTemplate(id);
      d.reload();
      d.onOpen(made.id);
      return true;
    } catch (e) {
      tell(`${t('The template could not be used')}: ${message(e)}`, true);
      return false;
    } finally {
      making.current = false;
    }
  };

  const run =(action: PageCommand, id: string) => {
    d.setError('');
    switch (action) {
      case 'addInside':
        return add(id);
      case 'newDatabaseInside':
        return add(id, 'collection');
      case 'favourite':
        return favourite(id);
      case 'openInNewTab':
        return d.onOpenInNewTab(id);
      case 'rename':
        return d.onRenaming(id);
      case 'duplicate':
        return void attempt(api.duplicatePage(id));
      case 'saveAsTemplate':
        return void attempt(api.saveAsTemplate(id), (why) => d.announce(`${t('Could not save as template')}: ${why}`, true)).then((is) => is && d.announce(t('Saved as template')));
      case 'moveToTop': {
        const roots = siblings(pages, ws, null, id);
        return void move(id, null, roots.length ? (roots[roots.length - 1].position ?? 0) + 1 : 1);
      }
      case 'trash':
        return void trash({ id, parentId: byId.get(id)?.parentId });
    }
  };

  const drop = (id: string, targetId: string, place: TreePlace) => {
    d.setError('');
    const target = byId.get(targetId);
    if (!target || id === targetId) return;
    const spot = dropSpot(pages, ws, id, target, place);
    // Into a page under itself: refused here, before anything is sent. The
    // tree draws no drop there, but a drag from the other section is not
    // its own row, and the tree only knows the rows it shows.
    if (spot.parentId && (spot.parentId === id || ancestors(parentOf, spot.parentId).includes(id))) {
      d.setError(t('A page cannot go inside a page that is under it.'));
      return;
    }
    if (place === 'inside' && target.type === 'collection') return;
    void move(id, spot.parentId, spot.position);
  };

  return {
    run,
    favourite,
    trash,
    fromTemplate,
    removeTemplateFlag: (id, tell = d.announce) => {
      tell('');
      return attempt(api.removeTemplateFlag(id), (why) => tell(why, true));
    },
    moveTo: (id, to) => {
      d.setError('');
      void attempt(api.moveToWorkspace(id, to.id), (why) => d.announce(why, true)).then((went) => went && d.announce(t('Moved to “{name}”', { name: to.name })));
    },
    add,
    rename: (id, title) => {
      d.setError('');
      if ((byId.get(id)?.title ?? '') === title) return;
      void attempt(api.updatePage(id, { title }));
    },
    drop,
    restore: (id) => attempt(api.restorePage(id)),
    deleteForever: (id) => attempt(api.deleteForever(id)),
    reload: d.reload,
  };
}
