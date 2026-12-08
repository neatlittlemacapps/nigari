import { Avatar as BaseAvatar } from '@base-ui/react/avatar';
import { cva } from 'class-variance-authority';

// A person's mark (spec 033, T037/T038): their picture, else the first
// letter of their name, on a colour of their own. Used for who is on a page
// now. From shadcn's Base UI avatar: the picture shows once it has loaded,
// the letter until then or if it fails.
//
// The colour is a tone from the data roles (spec 019), chosen by the caller
// with toneFor() so the same person has the same tone on every screen. A
// person's own colour setting is a hex value, which no class can name; it
// comes back when the screens are rebuilt (#1211), with a token per colour
// of the server's palette (server/users.go userColors).
//
// Owns its look: no className or style from where it is used.

export const TONES = ['blue', 'red', 'green', 'purple', 'teal', 'orange', 'pink', 'yellow'] as const;
export type Tone = (typeof TONES)[number];

/** The same tone for the same key (a user id), on every screen and browser. */
export function toneFor(key: string): Tone {
  let h = 0;
  for (let i = 0; i < key.length; i++) h = (h * 31 + key.charCodeAt(i)) >>> 0;
  return TONES[h % TONES.length];
}

// The strong step under text in surface-default: dark ink on light in the
// light theme, light on dark in the dark theme, so the letter reads in both.
export const toneFill = cva('', {
  variants: {
    tone: {
      blue: 'bg-data-blue-strong',
      red: 'bg-data-red-strong',
      green: 'bg-data-green-strong',
      purple: 'bg-data-purple-strong',
      teal: 'bg-data-teal-strong',
      orange: 'bg-data-orange-strong',
      pink: 'bg-data-pink-strong',
      yellow: 'bg-data-yellow-strong',
    },
  },
});

export type AvatarProps = {
  name: string;
  picture?: string;
  tone: Tone;
};

export function Avatar({ name, picture, tone }: AvatarProps) {
  const letter = (name.trim()[0] ?? '?').toUpperCase();
  return (
    <BaseAvatar.Root
      title={name}
      className={[
        'inline-flex size-button-height-xs shrink-0 items-center justify-center overflow-hidden rounded-full',
        'border-(length:--focus-width) border-surface-default',
        'font-sans text-xs font-button text-surface-default',
        toneFill({ tone }),
      ].join(' ')}
    >
      {picture && <BaseAvatar.Image src={picture} alt="" className="size-full object-cover" />}
      <BaseAvatar.Fallback aria-hidden="true">{letter}</BaseAvatar.Fallback>
    </BaseAvatar.Root>
  );
}

export type AvatarStackProps = {
  people: { key: string; name: string; picture?: string }[];
  /** Read out for the whole stack, already translated ("2 people here"). */
  label: string;
};

/** Who is on the page with you, side by side, the newest last. */
export function AvatarStack({ people, label }: AvatarStackProps) {
  if (people.length === 0) return null;
  return (
    <div role="img" aria-label={label} className="flex items-center gap-50">
      {people.map((p) => (
        <Avatar key={p.key} name={p.name} picture={p.picture} tone={toneFor(p.key)} />
      ))}
    </div>
  );
}
