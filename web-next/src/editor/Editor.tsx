import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { KEYS, type TElement, type Value } from 'platejs';
import { Plate, createPlateEditor, useEditorRef, type PlateEditor } from 'platejs/react';
import { api, ApiError, type Page } from '../api';
import { t } from '../i18n';
import { NigariProvider } from '../collab/provider';
import { TextSurface } from '../ui/TextSurface';
import { KeyboardBar } from '../ui/KeyboardBar';
import { useKeepCaretClear } from './keepCaretClear';
import { useSelectionNow } from './selectionNow';
import { PageInfoProvider } from './blocks/pageContext';
import { shortcutsInTextOnly } from './blocks/embedEvents';
import { OLD_STRIKE, STRIKE, editorPlugins, forgetLeaving, markLeaving, setMenuOpen } from './kit';
import { Paragraph } from './nodes';
import { newId } from './ids';
import { connect, disconnect, emptyValue, seed, yjsPlugin, type CursorData } from './yjs';
import { isEffectivelyEmpty, mayStore, readBody, writeBody } from './body';
import { idRepairs } from './repairIds';
import { YHistoryEditor, type YjsEditor } from '@slate-yjs/core';
import { useSlashMenu } from './SlashMenu';
import { useLinkMenu } from './LinkMenu';
import { FloatingToolbar, PhoneBar } from './TextToolbar';
import { renderLeaf, useRemoteCursors } from './cursors';
import { useOutsideWrites } from './outside';
import { BlockHandlePlugin, HandleContext, type HandleActions } from './BlockHandle';
import { selectedBlocks } from './selection';
import { startBlockDrag } from './blockDragging';
import { BlockMenu, type BlockMenuTarget } from './BlockMenu';
import { IS_MAC } from '../platform';
import { duplicateBlocks, handlePath, moveBlocks } from './blockOps';
import { CommentsContext, type CommentMarks } from './commentsContext';
import { outline, type OutlineEntry } from '../comments/outline';

// The new editor (spec 033, T034–T038): Plate on the live document nigari's
// own socket carries, with the slash menu, the text toolbar, other people's
// cursors and the autosave. Loaded lazily by the page screen, so the page
// list never downloads it (the editor's own chunk, T040).
//
// Its lifecycle is web/'s CollabEditor's (web/src/components/Editor.tsx),
// which years of bugs shaped: the provider lives in an effect, presence is
// withdrawn from a hidden tab, the autosave is named by the document's
// generation, and a replaced document remounts the page. What differs is
// said where it differs.

export type Peer = { id: string; name: string; avatar: string };
export type SaveState = 'saved' | 'saving' | 'failed';

export type EditorProps = {
  page: Page;
  me: CursorData;
  canEdit: boolean;
  /** A phone: the text toolbar is a bar under the page (mockup frame 5). */
  phone: boolean;
  /** The document was replaced from outside: the page loads again. */
  onReset: () => void;
  /** The other people on the page, one entry per person. */
  onPeers: (peers: Peer[]) => void;
  onSaveState: (state: SaveState) => void;
  /** A save refused for a reason the person should read. */
  onError: (message: string) => void;
  /** The page's comments as its blocks show them (slice 6). */
  comments: CommentMarks;
  /** The blocks a comment can hang on, in page order, after every change:
   *  the comments panel groups by them (comments/outline.ts). */
  onOutline: (blocks: OutlineEntry[]) => void;
};

export default function Editor(props: EditorProps) {
  const { page, me, onReset, onPeers } = props;
  const [provider, setProvider] = useState<NigariProvider | null>(null);
  const [ready, setReady] = useState(false);
  const isNew = useRef(false);

  useEffect(() => {
    const p = new NigariProvider(
      page.id,
      page.docGen ?? null,
      (fresh) => {
        isNew.current = fresh;
        setReady(true);
      },
      onReset,
    );

    // Presence is "looking at this page now": withdrawn while the tab is
    // hidden, back when it shows. setLocalState, not a field: after null a
    // field write is a silent no-op (y-protocols). The entry is slate-yjs's
    // cursor data, so the avatar and the cursor are one record.
    const applyPresence = () => {
      if (document.visibilityState === 'hidden') p.awareness.setLocalState(null);
      else p.awareness.setLocalState({ data: me });
    };
    applyPresence();

    // One avatar per person, however many tabs they have open.
    const pushPeers = () => {
      const mine = p.awareness.clientID;
      const seen = new Map<string, Peer>();
      p.awareness.getStates().forEach((state: Record<string, unknown>, id: number) => {
        if (id === mine) return;
        const d = state.data as Partial<CursorData> | undefined;
        if (d?.id && d.name && d.id !== me.id) seen.set(d.id, { id: d.id, name: d.name, avatar: d.avatar ?? '' });
      });
      onPeers([...seen.values()]);
    };
    p.awareness.on('change', pushPeers);
    pushPeers();

    document.addEventListener('visibilitychange', applyPresence);
    setProvider(p);
    return () => {
      document.removeEventListener('visibilitychange', applyPresence);
      p.awareness.off('change', pushPeers);
      onPeers([]);
      setReady(false);
      p.destroy();
    };
    // page.id is constant for this editor: the page screen remounts it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page.id]);

  if (!provider || !ready) return null;
  const body = readBody(page.content);
  return (
    <Live
      {...props}
      provider={provider}
      seedBlocks={isNew.current && body.shape === 'plate' ? body.blocks : null}
      storedBlocks={body.shape === 'plate' ? body.blocks : null}
      hadContent={body.shape === 'plate'}
    />
  );
}

type LiveProps = EditorProps & {
  provider: NigariProvider;
  seedBlocks: Value | null;
  storedBlocks: Value | null;
  hadContent: boolean;
};

function Live({ provider, seedBlocks, storedBlocks, hadContent, me, canEdit, phone, onSaveState, onError, page, comments, onOutline }: LiveProps) {
  const editor = useMemo(() => {
    const e = createPlateEditor({
      plugins: [...editorPlugins, BlockHandlePlugin, yjsPlugin(provider, me)],
      components: { [KEYS.p]: Paragraph },
      // Blocks get ids; a page link inside a line does not. Plate's insert
      // path tells inline from block by an `inline` field the link does not
      // carry, so without this filter every inserted link got a block id
      // that web/ would read as one of its props.
      nodeId: { idCreator: newId, filter: ([node]) => (node as { type?: string }).type !== 'page_link' },
      // The value comes from the shared document, not from here.
      skipInitialization: true,
    });
    shortcutsInTextOnly(e);
    // A new document is seeded from the stored body; one with nothing
    // stored gets an empty paragraph, so the caret has a block to be in.
    // seed() does nothing to a document that already has content.
    seed(provider, seedBlocks ?? emptyValue(newId()));
    e.tf.init({ value: null, shouldNormalizeEditor: false });
    return e;
    // The provider is the editor's identity: a new one is a new document.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [provider]);

  const { persist, noteShown } = useAutosave(editor, provider, page.id, hadContent, canEdit, onSaveState, onError);
  const [connected, setConnected] = useState(false);
  useEffect(() => {
    connect(editor);
    // The document is in the editor now: if it holds the page's content,
    // emptying it later is a person's doing (#1382).
    noteShown();
    // Once, with the document in the editor: a page #1364 damaged gets its
    // ids back before anyone edits it (repairIds.ts). A reader's change
    // would not be accepted, so only an editor that may write repairs.
    if (canEdit) {
      repairIds(editor, storedBlocks);
      renameStrikes(editor);
    }
    onOutline(outline(editor.children));
    setConnected(true);
    return () => {
      setConnected(false);
      disconnect(editor);
    };
    // Once per editor: canEdit and the stored body are those it opened with.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editor]);

  useOutsideWrites(editor, provider, page.id, canEdit);

  if (!connected) return null;
  return (
    // Every change to the value, the person's or a remote one, as web/ does:
    // either way the stored copy is behind.
    <Plate
      editor={editor}
      readOnly={!canEdit}
      onValueChange={({ value }) => {
        if (canEdit) persist();
        onOutline(outline(value));
      }}
    >
      <PageInfoProvider pageId={page.id}>
        <CommentsContext.Provider value={comments}>
          <Content canEdit={canEdit} phone={phone} />
        </CommentsContext.Provider>
      </PageInfoProvider>
    </Plate>
  );
}

/** Puts right the ids of a document #1364 damaged, outside the undo history:
 *  undo takes back what the person did, not a repair. Recorded like any
 *  local change, so the shared document gets it too. */
function repairIds(editor: PlateEditor, stored: Value | null) {
  const repairs = idRepairs(editor.children, stored, newId);
  if (repairs.length === 0) return;
  YHistoryEditor.withoutSaving(editor as never, () => {
    editor.tf.withoutNormalizing(() => {
      for (const r of repairs) {
        if (r.dropMark) editor.tf.unsetNodes('_id', { at: r.path });
        if (r.id) editor.tf.setNodes({ id: r.id }, { at: r.path });
      }
    });
  });
}

/** A word struck before #1702 gets the name the toolbar and the server know, or
 *  the button could not take its line away. As a repair, not as an edit. */
function renameStrikes(editor: PlateEditor) {
  const old = [...editor.api.nodes({ at: [], match: (n) => OLD_STRIKE in n })];
  if (old.length === 0) return;
  YHistoryEditor.withoutSaving(editor as never, () => {
    editor.tf.withoutNormalizing(() => {
      for (const [, at] of old) {
        editor.tf.setNodes({ [STRIKE]: true }, { at });
        editor.tf.unsetNodes(OLD_STRIKE, { at });
      }
    });
  });
}

/** Keys that only change what the next key means. */
const MODIFIERS = new Set(['Shift', 'Control', 'Alt', 'Meta', 'AltGraph', 'CapsLock', 'OS', 'Fn']);

/** Inside Plate: the parts that need the editor's context. */
function Content({ canEdit, phone }: { canEdit: boolean; phone: boolean }) {
  const editor = useEditorRef();
  // "[[" for a link to a page. The slash menu stays shut while it is open:
  // "[[Plans /" opened both, and one Enter acted in both (review).
  const link = useLinkMenu(canEdit);
  const slash = useSlashMenu(canEdit && !link.open);
  const decorateCursors = useRemoteCursors(editor);
  // Before the next key: Tab picks from an open menu and indents nothing.
  const menuOpen = slash.open || link.open;
  useLayoutEffect(() => setMenuOpen(editor, menuOpen), [editor, menuOpen]);
  // Whether the text has focus, read here because Plate keeps Slate's focus
  // context inside the editable: the toolbars beside it would always read
  // slate-react's useFocused() as false, and never open.
  const [focused, setFocused] = useState(false);
  // The phone bar has focus while one of its buttons is pressed; it stays.
  const [barFocused, setBarFocused] = useState(false);
  const phoneBar = useRef<HTMLDivElement>(null);
  useKeepCaretClear(editor, phoneBar, canEdit && phone);
  useSelectionNow(editor, canEdit);

  // The phone bar's "Add a block": a slash where the menu opens, on a new
  // line unless the caret's block is empty.
  const addBlock = () => {
    const entry = editor.api.block();
    if (entry && !editor.api.isEmpty(entry[0])) {
      const at = [...entry[1].slice(0, -1), entry[1][entry[1].length - 1] + 1];
      editor.tf.insertNodes({ type: KEYS.p, id: newId(), children: [{ text: '' }] }, { at, select: true });
    }
    editor.tf.insertText('/');
    editor.tf.focus();
  };

  // The block menu (T060), for the blocks it was opened on.
  const [blockMenu, setBlockMenu] = useState<BlockMenuTarget | null>(null);
  // The block the caret is in, as its handle stands for it.
  const caretBlock = () => {
    const at = editor.selection?.anchor.path;
    const entry = at && editor.api.node<TElement>(handlePath(editor, at));
    return entry && typeof entry[0].id === 'string' ? { id: entry[0].id, node: entry[0] } : null;
  };
  const blockRect = (node: object) => () => {
    try {
      return editor.api.toDOMNode(node as never)?.getBoundingClientRect() ?? null;
    } catch {
      return null; // gone from the page meanwhile
    }
  };
  // The blocks an action from the caret acts on: those a selection across
  // several blocks touches (T061), else the caret's own.
  const caretBlocks = (): string[] => {
    const several = selectedBlocks(editor);
    if (several.length) return several;
    const b = caretBlock();
    return b ? [b.id] : [];
  };
  // The opening the menu is on: the first close of it decides (below).
  const openMenu = useRef<BlockMenuTarget | null>(null);
  const openBlockMenu = (target: BlockMenuTarget) => {
    openMenu.current = target;
    setBlockMenu(target);
  };
  const openCaretMenu = () => {
    const b = caretBlock();
    if (b) openBlockMenu({ ids: caretBlocks(), anchor: blockRect(b.node) });
    return !!b;
  };
  // One object while nothing it holds changes: every block's wrapper reads
  // it, and a new one each render drew every block again.
  const handles = useMemo<HandleActions>(() => ({
    shown: canEdit && !phone,
    menuFor: blockMenu?.ids ?? [],
    // A grip on a selected block opens the menu for the whole selection; on
    // any other block, for that block alone.
    openMenu: (id, anchor) => {
      const several = selectedBlocks(editor);
      openBlockMenu({ ids: several.includes(id) ? several : [id], anchor });
    },
    // A drag by a selected block's grip moves the whole selection, as its
    // menu acts on it; any other block's moves alone (T062).
    drag: (id, e, el) => {
      const several = selectedBlocks(editor);
      startBlockDrag(editor, several.includes(id) ? several : [id], e, el);
    },
    // + adds an empty line below the block and opens the slash menu on it,
    // as the phone bar's + does.
    addBelow: (id) => {
      const entry = editor.api.node({ at: [], match: (n) => (n as { id?: unknown }).id === id, block: true });
      if (!entry) return;
      const path = entry[1];
      editor.tf.insertNodes({ type: KEYS.p, id: newId(), children: [{ text: '' }] }, { at: [...path.slice(0, -1), path[path.length - 1] + 1], select: true });
      editor.tf.focus();
      editor.tf.insertText('/');
    },
  }), [canEdit, phone, blockMenu, editor]);
  // Escape, or an action that ran: the caret goes back to the text, in the
  // block it was opened for (or where the action left it), once the menu has
  // left the page.
  // A press or focus outside the menu leaves focus where it went (the title,
  // the sidebar, a comment): the caret is not pulled back into the text.
  const refocus = useRef(true);
  // The first close of an opening decides: Comment closes the menu as
  // 'outside' (focus goes to the comment box), and Base UI's own close for
  // the item press follows in the same event as 'other', which would pull
  // the caret back over the box (found by next-editor-comments.mjs).
  // Set when the menu opens (not at render, where a close in the same tick
  // as the open would find it empty and be dropped: code review).
  const closeBlockMenu = (by: 'escape' | 'outside' | 'other') => {
    if (!openMenu.current) return;
    openMenu.current = null;
    refocus.current = by !== 'outside';
    // Slate kept the old selection after a press outside: a later click in
    // the text did not replace it (measured: a Backspace after that click
    // deleted at the old caret), and the next menu opened on the old block.
    // Dropped and blurred, the next click sets a fresh one.
    if (by === 'outside') {
      editor.tf.deselect();
      editor.tf.blur();
    }
    setBlockMenu(null);
  };
  // A frame later still: Base UI reports the close before its popup has left
  // the page, and focus given then went back to the popup on Escape.
  // Plate's own focus() did nothing after Escape (Slate still counted the
  // text as focused), so the text's element takes it and the selection,
  // which Slate keeps across a blur, is put back.
  const blockMenuClosed = () =>
    refocus.current &&
    requestAnimationFrame(() => {
      const at = editor.selection;
      editor.api.toDOMNode(editor)?.focus({ preventScroll: true });
      if (at) editor.tf.select(at);
    });

  // The block's chords (T060; shown beside the items in its menu): ⌘/ opens
  // the menu on the caret's block, as web/ does (#818), ⌘D duplicates it,
  // ⌘⇧↑ and ⌘⇧↓ move it. True when one ran.
  // ⌘ on a Mac, Ctrl elsewhere, as the menu writes them (chordLabel): on a
  // Mac, Ctrl+D deletes forward and stays the text's.
  const blockKeys = (e: React.KeyboardEvent) => {
    const mod = IS_MAC ? e.metaKey && !e.ctrlKey : e.ctrlKey && !e.metaKey;
    if (!mod || e.altKey) return false;
    // Whatever Shift typing / needs (⌘⇧7 on a German keyboard); not ⌘? on
    // a US one.
    if (e.key === '/' || (e.code === 'Slash' && !e.shiftKey)) return openCaretMenu();
    const ids = caretBlocks();
    if (ids.length === 0) return false;
    if ((e.key === 'd' || e.key === 'D') && !e.shiftKey) {
      duplicateBlocks(editor, ids);
      return true;
    }
    if (e.shiftKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
      moveBlocks(editor, ids, e.key === 'ArrowUp' ? -1 : 1);
      return true;
    }
    return false;
  };

  return (
    <HandleContext.Provider value={handles}>
      <TextSurface
        aria-label={t('Page text')}
        aria-keyshortcuts={canEdit && !phone ? 'Alt+F10' : undefined}
        // Tab indents here, so the way out is said where it is needed (#1365).
        // On a phone too: a tablet in the phone layout can have a keyboard.
        aria-description={canEdit ? t('Press Escape, then Tab, to leave the text.') : undefined}
        placeholder={canEdit ? t('Type / for blocks') : undefined}
        decorate={decorateCursors as never}
        renderLeaf={renderLeaf as never}
        onKeyDown={(e) => {
          slash.onKeyDown(e);
          link.onKeyDown(e);
          if (canEdit && !e.defaultPrevented && blockKeys(e)) {
            e.preventDefault();
            return;
          }
          // Escape is the way out (kit.ts, LeaveOnShiftTab) from a caret
          // only. An Escape that closed a menu is not one, nor one with text
          // selected: that Escape closes the text toolbar, which hears it on
          // its own and leaves no mark on the event (the review of #1365).
          // A modifier on its way to Shift+Tab, or one a screen reader
          // sends, keeps the way out; any other key forgets it.
          if (e.key === 'Escape') {
            if (!e.defaultPrevented && !editor.api.isExpanded()) markLeaving(editor);
          } else if (e.key !== 'Tab' && !MODIFIERS.has(e.key)) forgetLeaving(editor);
        }}
        onMouseDown={() => forgetLeaving(editor)}
        onFocus={() => setFocused(true)}
        onBlur={() => {
          setFocused(false);
          forgetLeaving(editor);
        }}
        {...slash.editableProps}
        {...link.editableProps}
      />
      {canEdit && slash.menu}
      {canEdit && link.menu}
      {canEdit && !phone && <FloatingToolbar focused={focused} />}
      {canEdit && phone && (
        // Above the keyboard (#1357): it was sticky under the text, mid-screen
        // on a short page and behind the keyboard on iOS.
        <KeyboardBar ref={phoneBar}>
          <div onFocus={() => setBarFocused(true)} onBlur={(e) => setBarFocused(e.currentTarget.contains(e.relatedTarget))}>
            <PhoneBar shown={focused || barFocused} onAddBlock={addBlock} onBlockMenu={openCaretMenu} />
          </div>
        </KeyboardBar>
      )}
      {canEdit && <BlockMenu target={blockMenu} sheet={phone} onClose={closeBlockMenu} onClosed={blockMenuClosed} />}
    </HandleContext.Provider>
  );
}

/** The autosave: a copy of the live document into the page's stored body,
 *  1.5 s after the last change, so search, export, links and the API see the
 *  current text (web/'s CollabEditor, flush and persist). */
function useAutosave(
  editor: PlateEditor,
  provider: NigariProvider,
  pageId: string,
  hadContent: boolean,
  canEdit: boolean,
  onSaveState: (s: SaveState) => void,
  onError: (m: string) => void,
) {
  // The page screen's callbacks, read when a save ends. In a ref, so flush
  // stays one function for the editor's life: it changed with each of them,
  // and the page screen passes a new onError on every render (presence
  // re-renders it with each key). The effect below then re-ran, and its
  // cleanup saved at once: one whole-page save per key (#1386).
  const report = useRef({ onSaveState, onError });
  useLayoutEffect(() => {
    report.current = { onSaveState, onError };
  });
  const dirty = useRef(false);
  const shapeRefused = useRef(false);
  // Whether the shared document has put content in this editor (#1382). A
  // failed seed never has, so mayStore (body.ts) still keeps its empty copy
  // off a full page; a page a person emptied had content first, and is
  // stored empty. Only content from the document counts: on connecting
  // (noteShown, called by Live) and with a change from a peer or the server.
  // Not the person's own typing: a character typed into a failed seed's
  // empty copy and deleted again would otherwise let that copy wipe the
  // page (found by the review of #1382).
  const shown = useRef(false);
  const noteShown = useCallback(() => {
    if (!shown.current && !isEffectivelyEmpty(editor.children as Value)) shown.current = true;
  }, [editor]);
  useEffect(() => {
    // 'update' comes after the transaction's observers, so a remote change
    // is already in the editor here.
    const onUpdate = (_: Uint8Array, origin: unknown) => {
      if (!(editor as unknown as YjsEditor).isLocalOrigin(origin)) noteShown();
    };
    provider.doc.on('update', onUpdate);
    return () => provider.doc.off('update', onUpdate);
  }, [editor, provider, noteShown]);
  const timer = useRef<number | undefined>(undefined);

  // 'live': the editor stays, and hears how the save went. 'leaving': it is
  // going (back to the page list), so nobody hears; a plain request, which
  // an in-app move does not cancel. 'closing': the tab is going, so the
  // request must outlive it (keepalive). Keepalive only then: browsers refuse
  // a keepalive body over 64 KiB, so a long page's last edit was lost on
  // every move back to the list (found by the review of slice 2).
  const flush = useCallback(
    (mode: 'live' | 'leaving' | 'closing') => {
      const keepalive = mode === 'closing';
      if (shapeRefused.current || !dirty.current) return;
      // A copy of a document replaced from outside, with no generation to
      // name it by, would be written over the new one (#79): dropped.
      if (provider.replacedDoc && provider.gen === null) {
        dirty.current = false;
        return;
      }
      const blocks = editor.children as Value;
      if (!mayStore(blocks, hadContent, shown.current)) return;
      dirty.current = false;
      const gen = provider.gen;
      const req = api.saveBody(pageId, writeBody(blocks), gen, provider.replacedDoc, keepalive);
      if (mode !== 'live') {
        req.catch(() => undefined); // the editor is going: nobody to tell
        return;
      }
      report.current.onSaveState('saving');
      req
        .then(() => {
          if (!dirty.current) report.current.onSaveState('saved');
        })
        .catch((e: unknown) => {
          const code = e instanceof ApiError ? e.code : '';
          if (code === 'doc_replaced') {
            provider.replaced();
            return;
          }
          if (code === 'body_shape_mismatch') {
            // The instance's pages are in the other shape: no save from here
            // can land, so say why once and stop.
            shapeRefused.current = true;
            report.current.onSaveState('failed');
            report.current.onError((e as Error).message);
            return;
          }
          dirty.current = true;
          if (code === 'doc_catching_up') {
            // An outside write is arriving (spec 030): save again once it has
            // (onGen), or now if it arrived while this request was out.
            if (provider.gen !== null && gen !== null && provider.gen > gen) flush('live');
            return;
          }
          report.current.onSaveState('failed');
        });
    },
    [editor, provider, pageId, hadContent],
  );

  const persist = useCallback(() => {
    dirty.current = true;
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => flush('live'), 1500);
  }, [flush]);

  useEffect(() => {
    if (!canEdit) return;
    provider.onGen = () => {
      if (dirty.current) flush('live');
    };
    // Closing the tab unmounts nothing, so an edit inside the debounce would
    // reach the stored body only with the next edit (the collab state has it
    // already). pagehide is the last moment a keepalive write still goes out.
    const onHide = () => flush('closing');
    window.addEventListener('pagehide', onHide);
    return () => {
      window.removeEventListener('pagehide', onHide);
      provider.onGen = null;
      window.clearTimeout(timer.current);
      flush('leaving'); // a pending edit goes before this editor unmounts
    };
  }, [provider, canEdit, flush]);

  return { persist, noteShown };
}