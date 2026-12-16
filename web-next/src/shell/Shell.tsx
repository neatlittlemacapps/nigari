import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { api, type Me } from '../api';
import { t } from '../i18n';
import { navigate, pagePath, useRoute, useTouch } from '../router';
import { settings } from '../settings';
import { Button } from '../ui/Button';
import { PageScreen } from '../pages/PageScreen';
import { Home } from '../pages/Home';
import { NotYet } from '../pages/NotYet';
import { Sidebar } from './Sidebar';
import { usePages } from './usePages';
import { ExpandIcon, MenuIcon } from './icons';

// The signed-in frame (spec 034, T008, T011, T017, T020; mockup C1, C5): the
// sidebar beside the screen on a desktop, inside a drawer behind ☰ on a
// phone, and the screen the address names.
//
// Workspace: the one kept in nigari-ws while the person is still in it, else
// their first. Opening a page of another workspace (a link, the last page
// opened) switches the sidebar to it, so the tree never shows one workspace
// beside another's page.
//
// "/" (R7): when the app starts there, it opens the last page opened in the
// workspace kept, so a
// reload or a bookmark of the app goes back to work; after that "/" is the
// home screen. Document tabs (slice 7) will put the active tab first. Any
// address the app does not know becomes "/".

type User = NonNullable<Me['user']>;

// The phone's drawer is its own chunk, loaded the first time ☰ is pressed: a
// desktop never needs it, and Base UI's dialog is not in the first load (SC-005).
const Drawer = lazy(() => import('../ui/Drawer').then((m) => ({ default: m.Drawer })));

export function Shell({ me, version, onSignOut }: { me: User; version: string; onSignOut: () => void }) {
  const route = useRoute();
  const touch = useTouch();
  const { pages, favorites, workspaces, failed, reload } = usePages();
  const [wsId, setWsId] = useState(settings.workspace);
  const workspace = workspaces.find((w) => w.id === wsId) ?? workspaces[0];
  const [collapsed, setCollapsed] = useState(settings.sidebarCollapsed);
  const [drawer, setDrawer] = useState(false);
  const [drawerUsed, setDrawerUsed] = useState(false);
  const [error, setError] = useState('');
  const byId = useMemo(() => new Map((pages ?? []).map((p) => [p.id, p])), [pages]);
  const currentId = route.name === 'page' ? route.id : undefined;
  const meta = currentId ? byId.get(currentId) : undefined;

  /** The page last opened in a workspace. */
  const lastOpened = (id: string | undefined) =>
    settings.recents().find((r) => {
      const p = byId.get(r);
      return p && !p.trashed && p.workspaceId === id;
    });

  const pickWorkspace = (id: string) => {
    setWsId(id);
    settings.setWorkspace(id);
  };

  // An unknown address is "/"; "/" at the start opens the last page opened.
  const started = useRef(false);
  useEffect(() => {
    if (route.name === 'home' && location.pathname !== '/') navigate('/', true);
    if (started.current || pages === null) return;
    started.current = true;
    if (route.name !== 'home') return;
    // The last opened in the workspace kept: one opened in another would
    // switch the sidebar away from the workspace the person last chose.
    const last = lastOpened(workspace?.id);
    if (last) navigate(pagePath(last), true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [route, pages, byId]);

  // The page on screen is remembered, and its workspace is the sidebar's.
  useEffect(() => {
    if (currentId) settings.opened(currentId);
  }, [currentId]);
  useEffect(() => {
    if (meta && meta.workspaceId !== workspace?.id) pickWorkspace(meta.workspaceId);
    // Only when the page or its workspace changes: a switch the person made
    // with a page of another workspace on screen leaves that page (below).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [meta?.id, meta?.workspaceId]);

  const switchTo = (id: string) => {
    pickWorkspace(id);
    // The page on screen belongs to the workspace left: open the last one
    // opened in this one, or its home screen.
    const last = lastOpened(id);
    navigate(last ? pagePath(last) : '/');
  };

  const open = (id: string) => {
    setDrawer(false);
    navigate(pagePath(id));
  };
  const newPage = () => {
    setDrawer(false);
    if (!workspace) return;
    api.createPage(workspace.id, '').then(
      (p) => {
        reload();
        navigate(pagePath(p.id));
      },
      (e: unknown) => setError(e instanceof Error ? e.message : t('Something went wrong. Try again.')),
    );
  };
  const collapse = (on: boolean) => {
    setCollapsed(on);
    settings.setSidebarCollapsed(on);
  };

  const sidebar = (
    <Sidebar
      pages={pages}
      failed={failed}
      favorites={favorites}
      workspaces={workspaces}
      workspace={workspace}
      onWorkspace={switchTo}
      current={currentId}
      onOpen={open}
      onNewPage={newPage}
      onCollapse={touch ? undefined : () => collapse(true)}
      me={me}
      version={version}
      onSignOut={onSignOut}
      error={error}
      touch={touch}
    />
  );
  // The button at the start of every top bar: ☰ on a phone, » once the
  // sidebar is folded away on a desktop.
  const lead = touch ? (
    <Button emphasis="low" size="finger" icon={<MenuIcon />} label={t('Open sidebar')} onClick={() => {
        setDrawerUsed(true);
        setDrawer(true);
      }}
    />
  ) : collapsed ? (
    <Button emphasis="low" size="sm" icon={<ExpandIcon />} label={t('Show sidebar')} onClick={() => collapse(false)} />
  ) : null;

  const recent = settings
    .recents()
    .flatMap((id) => {
      const p = byId.get(id);
      return p && !p.trashed && p.workspaceId === workspace?.id ? [p] : [];
    });
  const screen =
    route.name === 'page' ? (
      meta?.type === 'collection' ? (
        <NotYet title={meta.title} lead={lead} />
      ) : (
        <PageScreen key={route.id} id={route.id} me={me} lead={lead} />
      )
    ) : (
      <Home recent={recent} onNewPage={newPage} lead={lead} />
    );

  if (touch) {
    return (
      <>
        {drawerUsed && (
          <Suspense fallback={null}>
            <Drawer open={drawer} onClose={() => setDrawer(false)} label={t('Sidebar')}>
              {sidebar}
            </Drawer>
          </Suspense>
        )}
        {screen}
      </>
    );
  }
  return (
    <>
      {/* Fixed rather than a column beside the screen: the page's comments
          panel is fixed at the right edge in the same way, and the screen
          keeps the window's own scroll. */}
      {!collapsed && (
        <aside className="fixed inset-y-0 left-0 z-(--layer-sticky) w-popover-width overflow-y-auto border-r-(length:--border-width-hairline) border-border-default bg-surface-sidebar">
          {sidebar}
        </aside>
      )}
      <div data-sidebar={!collapsed || undefined} className="data-sidebar:pl-popover-width">
        {screen}
      </div>
    </>
  );
}
