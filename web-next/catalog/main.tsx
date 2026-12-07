import { StrictMode, useState, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/inter';
import '@fontsource-variable/jetbrains-mono';
import '../src/styles.css';
import { Alert } from '../src/ui/Alert';
import { Button, type ButtonEmphasis, type ButtonSize, type ButtonTone } from '../src/ui/Button';
import { Field } from '../src/ui/Field';
import { Page } from '../src/ui/Page';

// The component catalogue of web-next/ (spec 032, R6). Every component in
// src/ui/, every state its props allow, on nothing but styles.css: the tokens,
// the theme and Tailwind, as the app has them.
//
// ?theme=dark picks the theme (the test screenshots both); each section is a
// [data-section] the test photographs and runs axe on. check-ui.mjs reads this
// folder too, so the page itself keeps to token classes. Demo text is English
// and untranslated on purpose: this page is never shipped.

const params = new URLSearchParams(location.search);
document.documentElement.dataset.theme = params.get('theme') === 'dark' ? 'dark' : 'light';

const EMPHASES: ButtonEmphasis[] = ['high', 'medium', 'low'];
const TONES: ButtonTone[] = ['neutral', 'primary', 'destructive'];
const SIZES: ButtonSize[] = ['md', 'sm'];

function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section data-section={id} aria-labelledby={`cat-${id}`} className="flex flex-col gap-300 py-400">
      <h2 id={`cat-${id}`} className="text-lg font-button text-text-default">
        {title}
      </h2>
      {children}
    </section>
  );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-150">
      <span className="text-xs text-text-muted">{label}</span>
      <div className="flex flex-wrap items-center gap-200">{children}</div>
    </div>
  );
}

function Catalog() {
  // The last button pressed, so the test can tell a press from none.
  const [last, setLast] = useState('');
  return (
    <div className="mx-auto flex max-w-dialog-width-lg flex-col px-400 py-600">
      <h1 className="text-xl font-button text-text-default">nigari components (next)</h1>
      <p data-testid="last" className="text-xs text-text-muted">
        {last}
      </p>

      <Section id="button" title="Button">
        {SIZES.map((size) =>
          EMPHASES.map((emphasis) => (
            <Row key={`${size}-${emphasis}`} label={`${emphasis}, ${size}`}>
              {TONES.map((tone) => (
                <Button key={tone} emphasis={emphasis} tone={tone} size={size} onClick={() => setLast(`${emphasis} ${tone} ${size}`)}>
                  {tone}
                </Button>
              ))}
            </Row>
          )),
        )}
        <Row label="disabled">
          {EMPHASES.map((emphasis) => (
            <Button key={emphasis} emphasis={emphasis} disabled onClick={() => setLast(`disabled ${emphasis}`)}>
              {`Disabled ${emphasis}`}
            </Button>
          ))}
        </Row>
      </Section>

      <Section id="field" title="Field">
        <Field name="cat-empty" label="Empty" />
        <Field name="cat-placeholder" label="With a placeholder" placeholder="you@example.com" />
        <Field name="cat-filled" label="Filled" defaultValue="Ada Lovelace" />
        <Field name="cat-error" label="With an error" defaultValue="ada@" error="Enter a whole email address" />
        <Field name="cat-shared-email" label="Shares the next field's error" defaultValue="ada@example.com" errorFrom="cat-shared-password" />
        <Field name="cat-shared-password" label="Password" type="password" defaultValue="secret" error="Wrong email or password" />
        <Field name="cat-disabled" label="Disabled" defaultValue="Read only here" disabled />
      </Section>

      <Section id="alert" title="Alert">
        <Alert>Too many attempts. Wait a minute, then try again.</Alert>
      </Section>

      <Section id="page" title="Page">
        <Page heading="A page heading">
          <Field name="cat-page-field" label="A field on the page" />
          <Button emphasis="high" tone="primary">
            The main action
          </Button>
        </Page>
      </Section>
    </div>
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Catalog />
  </StrictMode>,
);
