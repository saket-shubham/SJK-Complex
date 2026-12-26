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
  /**
   * `shelf` is the header's: a short field (on a phone a magnifier) that opens into a panel
   * under the header while it is in use. app.css does that, so it needs no script.
   * `plain` stands in a page.
   */
  tone?: 'shelf' | 'plain';
  /**
   * A name for the form, needed when a page shows a second search form next to the header's
   * so that the two can be told apart by a screen reader: "Search again".
   */
  label?: string;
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
 * The button is neutral, not orange: the accent is kept for the main action of the page itself.
 */
export function SearchForm({ defaultQuery = '', tone = 'shelf', label }: SearchFormProps) {
  const shelf = tone === 'shelf';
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
      if (!open) {
        // Nothing to close but the header's panel, which is open while the box is in use.
        if (shelf) event.currentTarget.blur();
        return;
      }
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
      className={shelf ? 'group shelf-search-form' : 'relative flex w-full'}
    >
      {/* In the header the label is read out only, until the box is in use and its panel opens. */}
      <label
        htmlFor={inputId}
        className={shelf ? 'shelf-search-label sr-only group-focus-within:not-sr-only' : 'sr-only'}
      >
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
        placeholder={shelf ? 'Search' : 'Search products'}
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
        className={
          shelf
            ? 'shelf-search-box'
            : 'min-h-11 min-w-0 flex-1 rounded-l-sm border border-r-0 border-border-strong bg-surface px-3 text-base text-ink placeholder:text-ink-muted'
        }
      />
      <button
        type="submit"
        // Keeps the box in use while the button is pressed: a browser that does not give a
        // pressed button the focus would close the header's panel before the click arrives.
        onMouseDown={(event) => {
          if (shelf) event.preventDefault();
        }}
        className={
          shelf
            ? 'shelf-search-go'
            : 'inline-flex min-h-11 min-w-11 items-center justify-center gap-2 rounded-r-sm border border-ink bg-ink px-3 font-semibold text-white hover:bg-ink/85'
        }
      >
        <Icon name="search" className="size-5" />
        <span className="sr-only sm:not-sr-only">Search</span>
      </button>

      {hydrated ? (
        <>
          <ul
            id={listId}
            role="listbox"
            aria-label="Suggestions"
            hidden={!open}
            className={`absolute top-full right-0 left-0 z-40 max-h-[60vh] overflow-y-auto rounded-sm border border-border-strong bg-surface py-1 text-left text-ink shadow-lg ${
              shelf ? '' : 'mt-1'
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
