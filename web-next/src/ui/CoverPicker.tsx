import { useRef, useState, type ReactNode } from 'react';
import { Popover } from '@base-ui/react/popover';
import { Button } from './Button';
import { gradientOf } from './Cover';
import { GradientFill } from './GradientFill';
import { rowStep } from './rowStep';

// Picks a page's cover (spec 037, T003), as web/'s cover menu does: Upload
// image, and the gradients both frontends offer (web/src/covers.ts), given in
// `gradients`. A button that opens a panel; the swatches are one Tab stop and
// the arrow keys move among them.
//
// `onUpload` keeps the panel open and busy until the picture is there, and
// what went wrong is the caller's to say. Owns its look: no className or
// style from where it is used, and every word is the caller's.

export type CoverPickerProps = {
  /** The button: "Change cover", or "Cover" with an icon where there is none. */
  label: string;
  icon?: ReactNode;
  /** On a phone. */
  finger?: boolean;
  /** Takes the focus as it appears: what it replaced had it. */
  autoFocus?: boolean;
  value: string;
  gradients: readonly string[];
  onPick: (cover: string) => void;
  onUpload: (file: File) => Promise<void>;
  labels: { panel: string; upload: string; uploading: string; gradient: (n: number) => string };
};

export function CoverPicker({ label, icon, finger = false, autoFocus, value, gradients, onPick, onUpload, labels }: CoverPickerProps) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const swatches = useRef<(HTMLButtonElement | null)[]>([]);
  const [at, setAt] = useState(Math.max(0, gradients.indexOf(value)));
  // Six to a line, web/'s; fewer where the panel is narrow.
  const columns = () => {
    const top = swatches.current[0]?.offsetTop;
    return Math.max(1, swatches.current.filter((el) => el && el.offsetTop === top).length);
  };
  const upload = async (picked: File | undefined) => {
    if (!picked) return;
    setBusy(true);
    try {
      await onUpload(picked);
    } finally {
      setBusy(false);
      setOpen(false);
    }
  };
  return (
    <Popover.Root open={open} onOpenChange={(next) => (next || !busy) && setOpen(next)}>
      <Popover.Trigger render={<Button autoFocus={autoFocus} emphasis="low" size={finger ? 'finger' : 'sm'} icon={icon}>{label}</Button>} />
      <Popover.Portal>
        <Popover.Positioner side="bottom" align="start" sideOffset={4} collisionPadding={8} className="z-(--popover-layer)">
          <Popover.Popup aria-label={labels.panel} className="flex w-popover-width flex-col gap-150 rounded-lg bg-surface-raised p-150 text-text-default shadow-overlay">
            <input
              ref={file}
              type="file"
              accept="image/*"
              hidden
              onChange={(e) => {
                const picked = e.target.files?.[0];
                // The same file again is a choice too.
                e.target.value = '';
                void upload(picked);
              }}
            />
            <Button size={finger ? 'finger' : 'md'} disabled={busy} focusableWhenDisabled onClick={() => file.current?.click()}>
              {busy ? labels.uploading : labels.upload}
            </Button>
            <div className="flex flex-wrap gap-100">
              {gradients.map((g, i) => (
                <button
                  key={g}
                  ref={(el) => {
                    swatches.current[i] = el;
                  }}
                  type="button"
                  aria-label={labels.gradient(i + 1)}
                  aria-pressed={g === value}
                  // The picture on its way would replace what is picked now.
                  disabled={busy}
                  tabIndex={i === at ? 0 : -1}
                  onFocus={() => setAt(i)}
                  onKeyDown={(e) => {
                    const next = rowStep(e.key, i, gradients.length, columns());
                    if (next === null) return;
                    e.preventDefault();
                    swatches.current[next]?.focus();
                  }}
                  onClick={() => {
                    onPick(g);
                    setOpen(false);
                  }}
                  className="relative h-button-height-md w-button-height-finger cursor-pointer overflow-hidden rounded-sm focus-visible:outline-(length:--focus-width) focus-visible:outline-solid focus-visible:outline-focus focus-visible:outline-offset-(length:--focus-offset) aria-pressed:outline-(length:--focus-width) aria-pressed:outline-solid aria-pressed:outline-primary aria-pressed:outline-offset-(length:--focus-offset)"
                >
                  <GradientFill css={gradientOf(g) ?? g} shape="swatch" />
                </button>
              ))}
            </div>
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}
