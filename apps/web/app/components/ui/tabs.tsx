import { useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';

export interface TabItem {
  /** Unique within the set. */
  id: string;
  label: string;
  content: ReactNode;
}

interface TabsProps {
  /** Says what the tabs switch between, for screen readers. */
  label: string;
  items: readonly TabItem[];
}

/**
 * Several views of the same thing, one shown at a time.
 *
 * Keyboard: Tab moves into the row of tabs and on to the open panel; the arrow keys, Home and
 * End move between tabs and open the one they land on.
 *
 * Without JavaScript every panel is shown, one under the other (public/no-script.css), so no
 * content is ever locked away.
 */
export function Tabs({ label, items }: TabsProps) {
  const baseId = useId();
  const [selected, setSelected] = useState(items[0]?.id);
  const buttons = useRef(new Map<string, HTMLButtonElement>());

  function select(item: TabItem | undefined) {
    if (item === undefined) return;
    setSelected(item.id);
    buttons.current.get(item.id)?.focus();
  }

  function onKeyDown(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    const last = items.length - 1;
    const target: Record<string, number> = {
      ArrowRight: index === last ? 0 : index + 1,
      ArrowLeft: index === 0 ? last : index - 1,
      Home: 0,
      End: last,
    };
    const next = target[event.key];
    if (next === undefined) return;
    event.preventDefault();
    select(items[next]);
  }

  return (
    <div>
      <div
        role="tablist"
        aria-label={label}
        className="flex gap-1 overflow-x-auto border-b border-border-strong px-1 pt-1"
      >
        {items.map((item, index) => {
          const active = item.id === selected;
          return (
            <button
              key={item.id}
              ref={(element) => {
                if (element === null) buttons.current.delete(item.id);
                else buttons.current.set(item.id, element);
              }}
              type="button"
              role="tab"
              id={`${baseId}-tab-${item.id}`}
              aria-selected={active}
              aria-controls={`${baseId}-panel-${item.id}`}
              tabIndex={active ? 0 : -1}
              onClick={() => select(item)}
              onKeyDown={(event) => onKeyDown(event, index)}
              className={`min-h-11 shrink-0 rounded-t-sm border-b-4 px-4 font-semibold whitespace-nowrap ${
                active
                  ? 'border-accent bg-surface text-ink'
                  : 'border-transparent text-ink-muted hover:bg-sunken hover:text-ink'
              }`}
            >
              {item.label}
            </button>
          );
        })}
      </div>
      {items.map((item) => (
        <div
          key={item.id}
          role="tabpanel"
          id={`${baseId}-panel-${item.id}`}
          aria-labelledby={`${baseId}-tab-${item.id}`}
          tabIndex={0}
          // A class, not the `hidden` attribute: the no-script stylesheet has to be able to undo it.
          className={item.id === selected ? 'py-4' : 'hidden'}
        >
          {item.content}
        </div>
      ))}
    </div>
  );
}
