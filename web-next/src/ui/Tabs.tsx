import type { ReactNode } from 'react';
import { Tabs as BaseTabs } from '@base-ui/react/tabs';
import { cva } from 'class-variance-authority';

// A row of tabs over one panel (spec 033, T050), from Base UI's tabs: the
// views of a database embed. Base UI gives the roles, the arrow keys along
// the row and the panel's name; the panel shows `children`, what the caller
// draws for the open tab. The open tab is marked by a background, the others
// are muted (mockup D3). Owns its look: no className or style from where it
// is used.

export type TabItem = {
  value: string;
  /** Already translated, or a name somebody gave. */
  label: string;
};

export type TabsProps = {
  /** What the row switches between, already translated (read out). */
  label: string;
  items: TabItem[];
  value: string;
  onValueChange: (value: string) => void;
  /** At the end of the row, beside the tabs: a screen's main button. */
  end?: ReactNode;
  children: ReactNode;
};

const tab = cva(
  [
    'h-button-height-sm px-button-padding-x-sm rounded-button text-sm whitespace-nowrap cursor-pointer',
    'focus-visible:outline-(length:--focus-width) focus-visible:outline-solid focus-visible:outline-focus',
  ],
  {
    variants: {
      on: { true: 'bg-hover text-text-default', false: 'text-text-muted hover:text-text-default' },
    },
  },
);

export function Tabs({ label, items, value, onValueChange, end, children }: TabsProps) {
  return (
    <BaseTabs.Root value={value} onValueChange={(v) => onValueChange(String(v))}>
      <div className="flex items-center justify-between gap-200">
        <BaseTabs.List aria-label={label} className="flex min-w-0 gap-50 overflow-x-auto">
          {items.map((item) => (
            <BaseTabs.Tab key={item.value} value={item.value} className={tab({ on: item.value === value })}>
              {item.label}
            </BaseTabs.Tab>
          ))}
        </BaseTabs.List>
        {end && <div className="flex shrink-0">{end}</div>}
      </div>
      <BaseTabs.Panel value={value} className="mt-100 focus-visible:outline-(length:--focus-width) focus-visible:outline-solid focus-visible:outline-focus">
        {children}
      </BaseTabs.Panel>
    </BaseTabs.Root>
  );
}
