import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { PropDef, ViewDef } from '../../../web/src/types';
import { api } from '../api';
import { t } from '../i18n';
import { Button } from '../ui/Button';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { FormHeading, FormShare } from '../ui/Form';
import { AnswerForm } from './AnswerForm';
import { formFields, type Answers } from './formAnswers';
import { reason } from './unsent';

// A database's form (spec 036, T046): filled in here it makes a row as a table
// does, and shared it is filled in by anyone with the link. Its heading and
// description are the view's, for everyone, and typed where they stand; which
// fields it asks for is the view's Properties, in the order the database has
// them.

export type FormViewProps = {
  /** The database's id and name. */
  id: string;
  name: string;
  view: ViewDef;
  schema: readonly PropDef[];
  phone: boolean;
  /** May add rows, and with that share it. */
  canEdit: boolean;
  /** Changes the view; absent for who may not, or while the views are locked. */
  change?: (change: () => Partial<ViewDef>) => void;
  /** The database's first form, which is the one its link opens, where that is
   *  another one. */
  first?: string;
  answers: Answers;
  onAnswers: (change: (now: Answers) => Answers) => void;
  /** The public link that was made since the database was opened; it cannot be
   *  asked for again. */
  link: string;
  onLink: (link: string) => void;
  onSay: (text: string) => void;
};

export default function FormView({ id, name, view, schema, phone, canEdit, change, first, answers, onAnswers, link, onLink, onSay }: FormViewProps) {
  const fields = useMemo(() => formFields(schema, view.hidden), [schema, view.hidden]);
  const title = view.formTitle?.trim() || name;
  const open = useRef(true);
  useEffect(() => {
    open.current = true;
    return () => void (open.current = false);
  }, []);
  /** Another tab may be open by the time it is refused: said there too. */
  const send = async (row: string, props: Record<string, unknown>) => {
    try {
      await api.answerForm(id, row, props);
    } catch (err) {
      if (!open.current) onSay(t('{name} was not sent: {reason}', { name: title, reason: reason(err) }));
      throw err;
    }
  };
  return (
    <div className="px-400 py-300">
      <AnswerForm
        // A view's id is its database's own: another one has it too.
        place={`${id} ${view.id}`}
        label={title}
        top={canEdit && <Share id={id} first={first} phone={phone} link={link} onLink={onLink} onSay={onSay} />}
        heading={
          <FormHeading
            key={view.id}
            level={2}
            title={change ? (view.formTitle ?? '') : title}
            description={view.formDesc ?? ''}
            edit={
              change && {
                titleLabel: t('Heading'),
                titleHint: name,
                descriptionLabel: t('Description'),
                descriptionHint: t('Description (optional): explains what the form is for.'),
                onTitle: (formTitle) => change(() => ({ formTitle })),
                onDescription: (formDesc) => change(() => ({ formDesc })),
              }
            }
          />
        }
        fields={fields}
        submit={view.formSubmit?.trim() || t('Submit')}
        disabled={!canEdit}
        answers={answers}
        onAnswers={onAnswers}
        send={send}
        why={reason}
        sent={{ title: t('Sent'), body: t('Your answer has been saved.') }}
        finger={phone}
        level={2}
      />
    </div>
  );
}

/** The public link. The server keeps only a hash of it, so a link made earlier
 *  cannot be shown again: another one takes its place, and that is asked first
 *  (US6.2). One made here is known until the database is closed, and copied as
 *  it is. */
function Share({ id, first, phone, link, onLink: setLink, onSay }: { id: string; first?: string; phone: boolean; link: string; onLink: (link: string) => void; onSay: (text: string) => void }) {
  const [shared, setShared] = useState<boolean | null>(null);
  /** What a button just did, until the next one is pressed. */
  const [said, setSaid] = useState('');
  /** Whether it is shared could not be asked. */
  const [unknown, setUnknown] = useState('');
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState(false);
  const share = useRef<HTMLButtonElement>(null);
  const ask = useCallback(() => {
    let gone = false;
    setUnknown('');
    api.formShared(id).then(
      (s) => gone || setShared(s.shared),
      (err) => gone || setUnknown(reason(err)),
    );
    return () => void (gone = true);
  }, [id]);
  useEffect(ask, [ask]);

  const copy = async (url: string, made: boolean) => {
    try {
      // None on a plain http address: the link stands there to be copied.
      if (!navigator.clipboard) throw new Error('no clipboard');
      await navigator.clipboard.writeText(url);
      setSaid(t('Public link copied.'));
    } catch {
      setSaid(made ? t('Public link created. Copy it from the field below.') : t('This browser does not allow copying. Copy the link from the field below.'));
    }
  };
  const act = async (what: () => Promise<void>) => {
    setBusy(true);
    setSaid('');
    try {
      await what();
    } catch (err) {
      onSay(reason(err));
    } finally {
      setBusy(false);
    }
  };
  /** `replace`: that another link ends was asked and answered. */
  const make = (replace: boolean) =>
    act(async () => {
      // Shared by somebody else since this was opened: theirs would end
      // without a word.
      if (!replace && (await api.formShared(id)).shared) {
        setShared(true);
        setLink('');
        return setAsking(true);
      }
      const { url } = await api.shareForm(id);
      // Absolute where the instance has an address of its own.
      const full = new URL(url, location.origin).href;
      setLink(full);
      setShared(true);
      await copy(full, true);
    });
  const revoke = () =>
    act(async () => {
      await api.revokeForm(id);
      setShared(false);
      setLink('');
      setSaid(t('Public link revoked. The old link no longer opens the form.'));
      // The button that was pressed goes with it.
      requestAnimationFrame(() => share.current?.focus());
    });

  // Not known yet: a button that turned into another under the finger would be
  // pressed for what it was.
  const size = phone ? 'finger' : 'sm';
  if (shared === null) {
    return (
      <FormShare label={t('Sharing')} state={unknown} finger={phone}>
        {unknown && (
          <Button size={size} onClick={() => void ask()}>
            {t('Try again')}
          </Button>
        )}
      </FormShare>
    );
  }
  return (
    <>
      <FormShare
        label={t('Sharing')}
        state={said || (shared ? t('Public: anyone with the link can fill it in.') : undefined)}
        note={shared && first ? t('The link opens the first form, “{name}”.', { name: first }) : undefined}
        // Revoked by somebody else, it opens nothing any more.
        link={shared ? link : undefined}
        linkLabel={t('Public link')}
        finger={phone}
      >
        {shared ? (
          <>
            <Button size={size} disabled={busy} focusableWhenDisabled onClick={() => (link ? void copy(link, false) : setAsking(true))}>
              {t('Copy link')}
            </Button>
            <Button size={size} disabled={busy} focusableWhenDisabled onClick={() => void revoke()}>
              {t('Revoke')}
            </Button>
          </>
        ) : (
          <Button ref={share} size={size} disabled={busy} focusableWhenDisabled onClick={() => void make(false)}>
            {t('Share publicly')}
          </Button>
        )}
      </FormShare>
      <ConfirmDialog
        open={asking}
        title={t('Replace the public link?')}
        body={t('The link made earlier cannot be shown again, so a new one is made. The old one stops working for everyone who has it.')}
        confirmLabel={t('Make a new link')}
        cancelLabel={t('Cancel')}
        destructive
        touch={phone}
        onCancel={() => setAsking(false)}
        onConfirm={() => {
          setAsking(false);
          void make(true);
        }}
      />
    </>
  );
}
