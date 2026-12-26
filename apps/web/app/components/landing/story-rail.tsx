import type { MouseEvent } from 'react';
import type { StoryChapter } from '~/lib/landing';
import { LAST_CHAPTER } from './scene/pose';

interface StoryRailProps {
  chapters: readonly Pick<StoryChapter, 'index' | 'id' | 'name' | 'number'>[];
  /**
   * The chapter the visitor is in. Only a script can know it: `null`, as in the page the
   * server sends, marks none and shows no name.
   */
  current?: number | null;
  /** Goes to a chapter by script. Without it the marks are links and nothing else. */
  onOpen?: ((chapter: number) => void) | undefined;
  onBack?: () => void;
  onNext?: () => void;
}

const LEFT = 'M10 1L2 9l8 8';
const RIGHT = 'M2 1l8 8-8 8';
const DOWN = 'M1 5l5 6 5-6';

/** A click that asks for a new tab or window is the browser's. */
function isPlainClick(event: MouseEvent): boolean {
  return event.button === 0 && !(event.metaKey || event.ctrlKey || event.shiftKey || event.altKey);
}

function Chevron({ d }: { d: string }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 12 18" className="kps-chevron">
      <path d={d} fill="none" stroke="currentColor" strokeWidth="2.6" />
    </svg>
  );
}

/**
 * The bar under the story: a link to each chapter and one past them all. It stands second in
 * the document, so a keyboard reaches it before the chapters, and is laid out last.
 *
 * Back and Next (`kps-steps`) work by script: until it runs their place is kept. At the start
 * Back is dimmed and does nothing, but keeps the focus of someone who has just pressed it.
 */
export function StoryRail({ chapters, current = null, onOpen, onBack, onNext }: StoryRailProps) {
  const atEnd = current === LAST_CHAPTER;
  const now = chapters.find((chapter) => chapter.index === current);
  return (
    <nav aria-label="Chapters" className="kps-rail">
      <div className="kps-steps">
        <button
          type="button"
          aria-label="Back one chapter"
          aria-disabled={current === 0 ? true : undefined}
          onClick={onBack}
          className="kps-step"
        >
          <Chevron d={LEFT} />
          Back
        </button>
        <button
          type="button"
          aria-label={atEnd ? 'Shop: go on to the categories and products' : 'Next chapter'}
          onClick={onNext}
          className="kps-step"
        >
          {atEnd ? 'Shop' : 'Next'}
          <Chevron d={atEnd ? DOWN : RIGHT} />
        </button>
      </div>
      <p aria-hidden="true" className="kps-rail-now">
        {now === undefined ? null : `${now.number} ${now.name}`}
      </p>
      <ol className="kps-marks">
        {chapters.map((chapter) => (
          <li key={chapter.id} className="kps-mark-item">
            <a
              href={`#${chapter.id}`}
              aria-current={chapter.index === current ? 'step' : undefined}
              onClick={(event) => {
                if (onOpen === undefined || !isPlainClick(event)) return;
                event.preventDefault();
                onOpen(chapter.index);
              }}
              className="kps-mark"
            >
              <span>{chapter.number}</span> <span className="kps-mark-name">{chapter.name}</span>
            </a>
          </li>
        ))}
      </ol>
      <a href="#products" className="kps-link kps-skip">
        Skip<span className="kps-skip-rest"> to products</span>
      </a>
    </nav>
  );
}
