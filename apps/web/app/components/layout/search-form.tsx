import { SEARCH_QUERY_MAX_LENGTH } from '@app/contracts';
import { useEffect, useId, useState, type KeyboardEvent } from 'react';
import { Form, useLocation, useNavigate } from 'react-router';
import { Badge } from '~/components/ui/feedback';
import { Icon } from '~/components/ui/icon';
import {
  SUGGEST_DELAY_MS,
  readSuggestions,
  suggestText,
  suggestUrl,
  type Suggestion,
} from '~/lib/suggestions';
import { useHydrated } from '~/lib/use-hydrated';

interface SearchFormProps {
  /** What the box starts with: the current search, on the results page. */
  defaultQuery?: string;
  /** `inverse` sits on the dark header band; `plain` on a light page. */
  tone?: 'inverse' | 'plain';
  /**
   * A name for the form, needed when a page shows a second search form next to the header's
   * so that the two can be told apart by a screen reader: "Search again".
   */
  label?: string;
  /** A shorter hint inside the box, for where the box is narrow at some screen width. */
  compact?: boolean;
  /**
   * For the header's row on a phone: no hint, because the box may be too short for a word
   * until it is in use (its label and the magnifier beside it say what it is), and a list of suggestions as wide as
   * the row and not as the box. The row has to be the positioned element around the form.
   */
  narrow?: boolean;
}

/**
 * Asks for suggestions a moment after the typing stops, and drops an answer that a later
 * keystroke has overtaken. A request that fails gives no suggestions and no message: the
 * search itself still works.
 */
function useSuggestions(typed: string): Suggestion[] {
  const text = suggestText(typed);
  const [answer, setAnswer] = useState<{ text: string; suggestions: Suggestion[] }>();

  useEffect(() => {
    if (text === undefined) return;
    const request = new AbortController();
    const timer = setTimeout(() => {
      fetch(suggestUrl(text), { headers: { Accept: 'application/json' }, signal: request.signal })
        .then((response) => (response.ok ? response.json() : undefined))
        .then((body: unknown) => {
          // An answer that arrives after it was given up is not shown over a newer one.
          if (request.signal.aborted) return;
          setAnswer({ text, suggestions: readSuggestions(body) });
        })
        .catch(() => {
          // Aborted, offline or refused: no suggestions.
        });
    }, SUGGEST_DELAY_MS);
    return () => {
      clearTimeout(timer);
      request.abort();
    };
  }, [text]);

  // An answer counts only for the text it was asked for.
  return answer !== undefined && answer.text === text ? answer.suggestions : [];
}

/**
 * The search box. It is an ordinary GET form to /search, so it works before the page's
 * scripts have loaded and without them; with them, the results load without a full reload
 * and the box suggests categories and products while the visitor types.
 *
 * The suggestions follow the combobox pattern: the arrow keys move through the list, Enter
 * opens the one that is marked (or searches, if none is), Escape closes the list.
 *
 * The button is neutral, not amber: amber is kept for the main action of the page itself.
 */
export function SearchForm({
  defaultQuery = '',
  tone = 'inverse',
  label,
  compact = false,
  narrow = false,
}: SearchFormProps) {
  const inputId = useId();
  const listId = useId();
  const hydrated = useHydrated();
  const navigate = useNavigate();
  const location = useLocation();

  const [typed, setTyped] = useState(defaultQuery);
  /** The text the list was closed for, so it stays closed until the text changes. */
  const [closedFor, setClosedFor] = useState<string>(defaultQuery);
  const [focused, setFocused] = useState(false);
  const [marked, setMarked] = useState<{ text: string; index: number }>();

  const suggestions = useSuggestions(typed);
  const open = focused && suggestions.length > 0 && closedFor !== typed;
  const active = open && marked?.text === typed ? marked.index : -1;
  const activeSuggestion = suggestions[active];

  // Arriving on another page closes the list, whichever way the visitor got there.
  const [seenKey, setSeenKey] = useState(location.key);
  if (seenKey !== location.key) {
    setSeenKey(location.key);
    setClosedFor(typed);
  }

  function go(suggestion: Suggestion): void {
    setClosedFor(typed);
    void navigate(suggestion.to);
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>): void {
    if (event.key === 'Escape') {
      if (!open) return;
      // Closes the list and keeps what was typed; the browser's own Escape would clear it.
      event.preventDefault();
      setClosedFor(typed);
      return;
    }
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      if (suggestions.length === 0) return;
      event.preventDefault();
      if (closedFor === typed) setClosedFor('');
      const step = event.key === 'ArrowDown' ? 1 : -1;
      const from = open ? active : -1;
      const next =
        from === -1 && step === -1
          ? suggestions.length - 1
          : (from + step + suggestions.length) % suggestions.length;
      setMarked({ text: typed, index: next });
      return;
    }
    if (event.key === 'Enter' && activeSuggestion !== undefined) {
      event.preventDefault();
      go(activeSuggestion);
    }
  }

  return (
    <Form
      method="get"
      action="/search"
      role="search"
      aria-label={label}
      className={`flex w-full ${narrow ? '' : 'relative'}`}
    >
      <label htmlFor={inputId} className="sr-only">
        Search products and categories
      </label>
      <input
        // A new search shown in the address replaces what was typed before.
        key={defaultQuery}
        id={inputId}
        type="search"
        name="q"
        required
        maxLength={SEARCH_QUERY_MAX_LENGTH}
        defaultValue={defaultQuery}
        placeholder={
          narrow ? undefined : compact ? 'Search products' : 'Search by name, code or category'
        }
        autoComplete="off"
        enterKeyHint="search"
        onChange={(event) => {
          setTyped(event.currentTarget.value);
        }}
        onFocus={() => {
          setFocused(true);
        }}
        onBlur={() => {
          setFocused(false);
        }}
        onKeyDown={onKeyDown}
        // The list needs scripts, so the box says it has one only once they run.
        {...(hydrated
          ? {
              role: 'combobox',
              'aria-autocomplete': 'list' as const,
              'aria-expanded': open,
              'aria-controls': listId,
              'aria-activedescendant':
                activeSuggestion === undefined ? undefined : `${listId}-${String(active)}`,
            }
          : {})}
        className={`min-h-11 min-w-0 flex-1 rounded-l-sm border border-r-0 bg-surface text-base text-ink placeholder:text-ink-muted ${
          narrow ? 'px-2' : 'px-3'
        } ${tone === 'inverse' ? 'border-white' : 'border-border-strong'}`}
      />
      <button
        type="submit"
        className={`inline-flex min-h-11 min-w-11 items-center justify-center gap-2 rounded-r-sm border px-3 font-semibold ${
          tone === 'inverse'
            ? 'border-white bg-sunken text-ink hover:bg-white'
            : 'border-ink bg-ink text-white hover:bg-ink/85'
        }`}
      >
        <Icon name="search" className="size-5" />
        <span className={tone === 'inverse' ? 'sr-only' : 'sr-only sm:not-sr-only'}>Search</span>
      </button>

      {hydrated ? (
        <>
          <ul
            id={listId}
            role="listbox"
            aria-label="Suggestions"
            hidden={!open}
            className={`absolute top-full z-40 max-h-[70vh] overflow-y-auto rounded-sm border border-border-strong bg-surface py-1 text-left text-ink shadow-lg ${
              narrow ? 'right-4 left-4' : 'right-0 left-0 mt-1'
            }`}
          >
            {suggestions.map((suggestion, index) => (
              <li
                key={suggestion.key}
                id={`${listId}-${String(index)}`}
                role="option"
                aria-selected={index === active}
                // Keeps the box focused, so that the click is not lost to the list closing.
                onMouseDown={(event) => {
                  event.preventDefault();
                }}
                onClick={() => {
                  go(suggestion);
                }}
                // The pointer only tints an entry. It marks nothing: a pointer that happens to
                // rest where the list opens must not decide what Enter does.
                className={`flex min-h-11 cursor-pointer flex-wrap items-center gap-x-3 gap-y-0.5 px-3 py-2 hover:bg-sunken ${
                  index === active ? 'bg-sunken' : ''
                }`}
              >
                <span className="font-semibold">{suggestion.label}</span>
                {suggestion.kind === 'category' ? (
                  <span className="text-sm text-ink-muted">Category</span>
                ) : (
                  <span className="font-mono text-xs text-ink-muted">Code {suggestion.code}</span>
                )}
                {suggestion.demo ? <Badge tone="demo">Demo</Badge> : null}
              </li>
            ))}
          </ul>
          {/* Read out politely and whole, as a status is. It does not take the role "status":
              this line is in the header of every page, and that role is left to the message
              of the page itself, of which there is one. */}
          <p
            aria-live="polite"
            aria-atomic="true"
            data-testid="suggestions-status"
            className="sr-only"
          >
            {open
              ? `${String(suggestions.length)} ${
                  suggestions.length === 1 ? 'suggestion' : 'suggestions'
                }. Use the arrow keys to choose one, or press Enter to search.`
              : ''}
          </p>
        </>
      ) : null}
    </Form>
  );
}
