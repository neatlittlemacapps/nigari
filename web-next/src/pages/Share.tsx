import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { api } from '../api';
import { t } from '../i18n';
import { useTouch } from '../router';
import { Button } from '../ui/Button';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { PanelButtons, PanelInput, PanelNote, PanelSection, SelectSetting, Setting } from '../ui/PanelParts';
import { EditorPanel } from '../ui/ValueEditor';
import { usePageHost } from './pageHost';

// How a page is shared to the web (spec 037, T022; wiki/sharing.md), as web/'s
// share menu has it: what holds now, the address of a link made here, and for
// whoever may edit the page an expiry, a password, a new link and the end of it.
//
// Opening it publishes nothing (#68). The server keeps a hash of a link, so an
// address is shown while this screen knows it and never again. The expiry and
// the password belong to the next link and make none by themselves.
//
// A live link is replaced only after a question (FR-007): whoever has the old
// one is shut out. Somebody else may have shared it since the panel opened, so
// the server is asked once more before the first link, too.

export type ShareProps = {
  page: { id: string };
  /** Whether it is, as far as the screen knows. */
  shared?: boolean;
  open: boolean;
  /** What it hangs under, and the focus goes back to. */
  from: { current: HTMLElement };
  canEdit: boolean;
  onClose: () => void;
  onClosed: () => void;
  say: (text: string) => void;
};

const DAYS = () => [
  { key: '0', text: t('Never') },
  { key: '1', text: t('In 1 day') },
  { key: '7', text: t('In 7 days') },
  { key: '30', text: t('In 30 days') },
];

const why = (failed: string, e: unknown) => `${failed}: ${(e instanceof Error && e.message) || t('Something went wrong. Try again.')}`;

export default function Share({ page: { id }, shared: known, open, from, canEdit, onClose, onClosed, say }: ShareProps) {
  const host = usePageHost();
  const made = host.linkMade(id);
  const touch = useTouch();
  const [shared, setShared] = useState<boolean | undefined>(known);
  const [error, setError] = useState('');
  /** What a button just did. */
  const [said, setSaid] = useState('');
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState(false);
  const [days, setDays] = useState(made?.days ?? '0');
  const [password, setPassword] = useState(made?.password ?? '');
  const field = useRef<HTMLInputElement>(null);
  const copyButton = useRef<HTMLButtonElement>(null);
  const makeButton = useRef<HTMLButtonElement>(null);

  // Told to what may be another screen by then: the answer still holds.
  const tell = useRef({ host, say, open });
  tell.current = { host, say, open };
  const settle = useCallback(
    (on: boolean, was: boolean | undefined) => {
      setShared(on);
      if (on !== was) tell.current.host.onShared(id, on);
      // Ended, or run out: its address opens nothing any more.
      if (!on) tell.current.host.onLinkMade(id, undefined);
    },
    [id],
  );
  /** Failed: said here, or by the screen once this is closed. */
  const fail = useCallback((text: string) => (tell.current.open ? setError(text) : tell.current.say(text)), []);

  // What holds, from the server: a link runs out, and nothing tells of one
  // made or ended elsewhere. Not once something was pressed here, which is
  // newer than this answer.
  const acted = useRef(false);
  const ask = useCallback(() => {
    setError('');
    const link = tell.current.host.linkMade(id);
    Promise.all([api.page(id), link ? api.linkOpens(link.url) : true]).then(
      ([p, opens]) => {
        if (acted.current) return;
        // Shared, by another link than the one made here.
        if (!opens) tell.current.host.onLinkMade(id, undefined);
        settle(!!p.shared, known);
      },
      (e: unknown) => acted.current || fail(why(t('Loading failed'), e)),
    );
  }, [id, known, settle, fail]);
  useEffect(() => {
    if (!open) return;
    acted.current = false;
    ask();
  }, [open, ask]);

  // The button that was pressed goes with what it did: the focus to the one
  // that follows from it.
  const next = useRef<'copy' | 'make' | null>(null);
  useLayoutEffect(() => {
    if (!next.current) return;
    (next.current === 'copy' ? copyButton : makeButton).current?.focus();
    next.current = null;
  });

  const act = async (failed: string, what: () => Promise<void>) => {
    if (busy) return;
    acted.current = true;
    setBusy(true);
    setError('');
    setSaid('');
    try {
      await what();
    } catch (e) {
      fail(why(failed, e));
    } finally {
      setBusy(false);
    }
  };
  /** `replace`: that the live link ends was asked and answered. */
  const make = (replace: boolean) =>
    act(t('Sharing failed'), async () => {
      if (!replace && (await api.page(id)).shared) {
        settle(true, shared);
        // Closed meanwhile, there is nobody to ask: said instead.
        return tell.current.open ? setAsking(true) : tell.current.say(t('This page is already shared. No new link was made.'));
      }
      const { url } = await api.sharePage(id, Number(days), password);
      // Absolute where the instance has an address of its own.
      tell.current.host.onLinkMade(id, { url: new URL(url, location.origin).href, days, password });
      settle(true, shared);
      next.current = 'copy';
    });
  const stop = () =>
    act(t('Could not stop sharing'), async () => {
      await api.unsharePage(id);
      settle(false, shared);
      next.current = 'make';
    });
  const copy = async () => {
    setSaid('');
    setError('');
    try {
      // None on a plain http address: it stands there to be copied by hand.
      if (!navigator.clipboard) throw new Error('no clipboard');
      await navigator.clipboard.writeText(made!.url);
      setSaid(t('Copied'));
    } catch {
      setError(t('Copy failed; select the link'));
      field.current?.focus();
    }
  };

  const size = touch ? 'finger' : 'sm';
  const url = shared ? made?.url : undefined;
  /** A link can be made: there is none, its address is gone, or what was
   *  chosen is not what it was made with. */
  const fresh = !url || made?.days !== days || made?.password !== password;
  const create = () => (shared ? setAsking(true) : void make(false));
  return (
    <EditorPanel open={open} onClose={onClose} onClosed={onClosed} from={from} sheet={touch} label={t('Share to web')} doneLabel={t('Done')} head={{}}>
      <PanelSection>
        <PanelNote live>
          {shared === undefined
            ? !error && t('Loading…')
            : url
              ? t('Anyone with this link can view this page (read-only).')
              : shared
                ? t('This page is shared publicly. Its address was only shown when the link was made.')
                : t('This page is not public. A link lets anyone who has it read the page.')}
        </PanelNote>
        {url && (
          <PanelInput
            label={t('Public link')}
            value={url}
            inputRef={field}
            finger={touch}
            action={
              <Button ref={copyButton} size={touch ? 'finger' : 'md'} onClick={() => void copy()}>
                {t('Copy link')}
              </Button>
            }
          />
        )}
        {/* There before it says anything, or a screen reader misses it. */}
        {url && <PanelNote live>{said}</PanelNote>}
        {error && <PanelNote tone="danger">{error}</PanelNote>}
        {shared === undefined ? (
          error && (
            <PanelButtons>
              <Button size={size} onClick={ask}>
                {t('Try again')}
              </Button>
            </PanelButtons>
          )
        ) : canEdit ? (
          <>
            <Setting label={t('Expires')} finger={touch}>
              <SelectSetting
                label={t('Expires')}
                choices={DAYS()}
                value={[days]}
                placeholder={t('Never')}
                finger={touch}
                labels={{ search: t('Search…'), empty: '', more: () => '', done: t('Done'), back: t('Back') }}
                onPick={setDays}
              />
            </Setting>
            <Setting label={t('Password (optional)')} finger={touch}>
              <PanelInput label={t('Password (optional)')} secret value={password} finger={touch} onChange={setPassword} onEnter={() => fresh && !busy && create()} />
            </Setting>
            {shared && fresh && <PanelNote>{t('A new link stops the old one from working.')}</PanelNote>}
            <PanelButtons>
              {(!shared || fresh) && (
                <Button ref={makeButton} size={size} disabled={busy} focusableWhenDisabled onClick={create}>
                  {shared ? t('New link') : t('Create link')}
                </Button>
              )}
              {shared && (
                <Button size={size} tone="destructive" disabled={busy} focusableWhenDisabled onClick={() => void stop()}>
                  {t('Stop sharing')}
                </Button>
              )}
            </PanelButtons>
          </>
        ) : (
          <PanelNote>{t('Only people who can edit this page can share it or stop sharing it.')}</PanelNote>
        )}
      </PanelSection>
      {/* Inside the panel: beside it, an answer was a press outside that closed
          the panel. */}
      <ConfirmDialog
        open={asking}
        title={t('Replace the public link?')}
        body={url ? t('The old link stops working for everyone who has it.') : t('The link made earlier cannot be shown again, so a new one is made. The old one stops working for everyone who has it.')}
        confirmLabel={t('Make a new link')}
        cancelLabel={t('Cancel')}
        destructive
        touch={touch}
        onCancel={() => setAsking(false)}
        onConfirm={() => {
          setAsking(false);
          void make(true);
        }}
      />
    </EditorPanel>
  );
}
