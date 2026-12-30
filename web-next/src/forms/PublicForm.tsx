import { useCallback, useEffect, useState } from 'react';
import { api, ApiError, type PublicForm as Shared } from '../api';
import { AnswerForm } from '../database/AnswerForm';
import { formFields, NO_ANSWERS } from '../database/formAnswers';
import { t } from '../i18n';
import { usePhone } from '../router';
import { Alert } from '../ui/Alert';
import { Button } from '../ui/Button';
import { FormHeading, FormPage, FormSent } from '../ui/Form';
import { SymbolGlyph } from '../ui/SymbolGlyph';

// The form behind a public link, /form/<token> (spec 036, T047; FR-013): for a
// visitor without an account, so nobody is asked who they are and nothing of
// the workspace is loaded or shown. Its own chunk (main.tsx).

export default function PublicForm({ token }: { token: string }) {
  const phone = usePhone();
  const [form, setForm] = useState<Shared | null>(null);
  const [failed, setFailed] = useState<'gone' | 'unreached' | null>(null);
  const [answers, setAnswers] = useState(NO_ANSWERS);
  const load = useCallback(() => {
    setFailed(null);
    // A link that is not valid is one thing, a server out of reach another:
    // the first is no use trying again.
    api.publicForm(token).then(setForm, (err) => setFailed(err instanceof ApiError && err.status === 404 ? 'gone' : 'unreached'));
  }, [token]);
  useEffect(load, [load]);

  const title = form?.formTitle?.trim() || form?.title || t('Form');
  useEffect(() => {
    document.title = failed === 'gone' ? t('Form not found') : title;
  }, [title, failed]);

  if (failed === 'gone') {
    return (
      <FormPage finger={phone}>
        <FormSent level={1} finger={phone} title={t('Form not found')} body={t('This link is not valid or has been switched off.')} />
      </FormPage>
    );
  }
  if (!form) {
    return (
      <FormPage finger={phone}>
        {failed ? (
          <>
            <Alert>{t('The form could not be loaded.')}</Alert>
            <span className="flex">
              <Button size={phone ? 'finger' : 'md'} onClick={load}>
                {t('Try again')}
              </Button>
            </span>
          </>
        ) : (
          <p role="status" className="m-0 text-sm text-text-muted">
            {t('Loading…')}
          </p>
        )}
      </FormPage>
    );
  }
  return (
    <FormPage finger={phone}>
      <AnswerForm
        place={token}
        label={title}
        heading={<FormHeading level={1} title={title} description={form.formDesc?.trim() ?? ''} symbol={form.icon ? <SymbolGlyph value={form.icon} large /> : undefined} />}
        fields={formFields(form.schema)}
        submit={form.formSubmit?.trim() || t('Submit')}
        answers={answers}
        onAnswers={setAnswers}
        send={(row, props) => api.answerPublicForm(token, row, props)}
        why={whyNot}
        sent={{ title: t('Thank you!'), body: t('Your answer has been submitted.') }}
        upload={(file, onProgress) => api.uploadToPublicForm(token, file, onProgress)}
        foot={t('Made with {name}', { name: 'nigari' })}
        finger={phone}
        level={1}
      />
    </FormPage>
  );
}

/** Why it was not sent, and that what was typed is still there. */
function whyNot(err: unknown): string {
  const kept = t('What you filled in is still here.');
  if (!(err instanceof ApiError)) return `${t('The form was not sent: the server could not be reached.')} ${kept}`;
  if (err.code) return err.message;
  // The limiter's answers carry no code (server/public_form.go).
  if (err.status === 429) return `${t('Too many answers were sent from here. Wait a minute, then try again.')} ${kept}`;
  if (err.status === 404) return `${t('The form was not sent: this link has been switched off.')} ${kept}`;
  return `${t('The form was not sent. Try again.')} ${kept}`;
}
