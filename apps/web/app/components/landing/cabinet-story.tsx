import type { ReactNode } from 'react';
import { Link } from 'react-router';
import type { Story, StoryChapter } from '~/lib/landing';
import type { StoryChoiceCode } from '~/site/landing-story';
import { SEGMENTS } from '~/site/navigation';
import { CabinetScene } from './cabinet-scene';
import { ProductRow } from './product-row';
import { StoryRail } from './story-rail';
import { useStory } from './use-story';
import './landing.css';

// The story of one cabinet, told in an opening and five chapters beside a pinned picture.
//
// The server sends the whole page, and that is all a visitor without scripts gets: the words in
// order, the rail as links, the cabinet in its opening pose. Parts that only a script can work
// are in the markup with their space kept, and landing.css shows them once use-story.ts runs
// the story: Back and Next, the name of the current chapter, the cue line and the choices.

function Arrow() {
  return (
    <svg aria-hidden="true" viewBox="0 0 20 14" className="kps-arrow">
      <path d="M1 7h16M12 1.5L18 7l-6 5.5" fill="none" stroke="currentColor" strokeWidth="2.2" />
    </svg>
  );
}

function DownArrow() {
  return (
    <svg aria-hidden="true" viewBox="0 0 16 22" className="kps-down">
      <path d="M8 1v18M2 13l6 7 6-7" fill="none" stroke="currentColor" strokeWidth="2.4" />
    </svg>
  );
}

interface ChapterProps {
  chapter: StoryChapter;
  /** What stands above the heading. */
  above: ReactNode;
  title: string;
  text: string;
  children?: ReactNode;
}

function Chapter({ chapter, above, title, text, children }: ChapterProps) {
  const headingId = `${chapter.id}-title`;
  // The opening holds the page's one h1, and the script moves the focus to these headings.
  const Heading = chapter.index === 0 ? 'h1' : 'h2';
  return (
    <section
      id={chapter.id}
      aria-labelledby={headingId}
      data-chapter={chapter.index}
      className={chapter.id === 'your-room' ? 'kps-chapter kps-chapter-last' : 'kps-chapter'}
    >
      <div className="kps-body">
        {above}
        <Heading id={headingId} tabIndex={-1} className="kps-title">
          {title}
        </Heading>
        <p className="kps-text">{text}</p>
        {children}
      </div>
    </section>
  );
}

function ChapterProducts({ chapter }: { chapter: StoryChapter }) {
  return (
    <>
      {chapter.rows.length > 0 ? (
        <ul className="kps-rows">
          {chapter.rows.map((row) => (
            <ProductRow key={row.slug} row={row} />
          ))}
        </ul>
      ) : null}
      {chapter.links.length > 0 ? (
        <ul className="kps-shop-links">
          {chapter.links.map((link) => (
            <li key={link.slug}>
              <Link to={link.to} className="kps-link kps-go">
                {link.text}
                <Arrow />
              </Link>
            </li>
          ))}
        </ul>
      ) : null}
    </>
  );
}

interface ChoicesProps {
  choices: Story['choices'];
  chosen: StoryChoiceCode;
  onChoose: (code: StoryChoiceCode) => void;
}

/** The buttons of the last chapter. They light fittings of the cabinet. */
function Choices({ choices, chosen, onChoose }: ChoicesProps) {
  if (choices.length === 0) return null;
  return (
    <div className="kps-choices">
      <div role="group" aria-labelledby="kps-choices-label">
        <p id="kps-choices-label" className="kps-choices-label">
          Light up the fittings for
        </p>
        <div className="kps-choice-row">
          {choices.map((choice) => (
            <button
              key={choice.code}
              type="button"
              aria-pressed={choice.code === chosen}
              onClick={() => onChoose(choice.code)}
              className="kps-choice"
            >
              {choice.label}
            </button>
          ))}
        </div>
      </div>
      <p aria-live="polite" className="kps-choice-note">
        {choices.find((choice) => choice.code === chosen)?.note}
      </p>
    </div>
  );
}

const PACK_TEXT = 'A pack says how many pieces are in it, and the price is for the whole pack.';

/** The words of chapters 1 to 3, by the chapter's id. The others are told by themselves. */
const TOLD: Readonly<Partial<Record<StoryChapter['id'], { title: string; text: string }>>> = {
  doors: {
    title: 'Hinges first',
    text: 'The door hangs on two concealed hinges. The soft-close kind shuts it slowly over the last part of its travel.',
  },
  drawers: {
    title: 'Slides, handles, a tray',
    text: 'Slides carry the drawer, a bar handle pulls it, and a tray keeps the inside in order.',
  },
  'sink-and-wall': {
    title: 'Water in, towels up',
    text: 'An elbow and a braided hose bring the supply to the tap. On the wall, a pair of brackets holds the shelf and a rail holds the towel.',
  },
};

interface CabinetStoryProps {
  story: Story;
  /** True when a sample product is on the page (`demoOnPage`): the opening then says so. */
  demo: boolean;
}

export function CabinetStory({ story, demo }: CabinetStoryProps) {
  const { bolts, chapters, lastNumber } = story;
  const { ref, mode, current, choice, choose, open, back, next } = useStory(story.unlit);

  const told = (chapter: StoryChapter): ReactNode => {
    const number = (
      <p className="kps-number">
        <strong>{chapter.number}</strong> / {lastNumber}
      </p>
    );
    switch (chapter.id) {
      case 'start':
        return (
          <Chapter
            key={chapter.id}
            chapter={chapter}
            above={<p className="kps-eyebrow">Hardware and fittings, sold by the pack</p>}
            title="The right fitting, in the quantity the job needs"
            text="One kitchen cabinet, and every fitting that goes into it, chapter by chapter. Every price is for a stated pack, so you always know what a price buys."
          >
            <div className="kps-actions">
              <Link to="/categories" className="kps-button kps-button-solid">
                Browse categories
              </Link>
              <Link to="/bulk-quote" className="kps-button kps-button-line">
                Request a bulk quote
              </Link>
            </div>
            <p className="kps-cue">
              <span className="kps-cue-live">
                <DownArrow />
                Scroll to build
              </span>
              <span className="kps-cue-steps">
                On this device the cabinet is shown step by step.
              </span>
            </p>
            {demo ? (
              <p className="kps-demo-note">
                Demo products: names, codes and prices are made up, and none of them is delivered.
              </p>
            ) : null}
          </Chapter>
        );
      case 'bolts':
        return bolts.variant === 'counted' ? (
          <Chapter
            key={chapter.id}
            chapter={chapter}
            above={number}
            title="Fifty means fifty"
            text={`${PACK_TEXT} Here is one pack of hex bolts, counted out.`}
          >
            <p className="kps-counter">
              <span className="kps-count">{bolts.count}</span>{' '}
              <span className="kps-count-label">bolts in this pack</span>
            </p>
            <ChapterProducts chapter={chapter} />
          </Chapter>
        ) : (
          <Chapter
            key={chapter.id}
            chapter={chapter}
            above={number}
            title="A pack is a count"
            text={PACK_TEXT}
          >
            <ChapterProducts chapter={chapter} />
          </Chapter>
        );
      case 'your-room':
        return (
          <Chapter
            key={chapter.id}
            chapter={chapter}
            above={number}
            title="What are you fitting out?"
            text="Start from what you are fitting out, and see the categories that matter for it."
          >
            <Choices choices={story.choices} chosen={choice} onChoose={choose} />
            <ul className="kps-segments">
              {SEGMENTS.map((segment) => (
                <li key={segment.code}>
                  <Link to={segment.to} className="kps-link kps-go">
                    {segment.title}
                    <Arrow />
                  </Link>
                </li>
              ))}
            </ul>
            <p className="kps-onward">
              <DownArrow />
              Keep scrolling for categories and products
            </p>
          </Chapter>
        );
      default: {
        const words = TOLD[chapter.id];
        return words === undefined ? null : (
          <Chapter key={chapter.id} chapter={chapter} above={number} {...words}>
            <ChapterProducts chapter={chapter} />
          </Chapter>
        );
      }
    }
  };

  const [opening, ...rest] = chapters;
  return (
    <section ref={ref} className="kps on-inverse" data-story={mode === 'plain' ? undefined : mode}>
      <CabinetScene words={story} />
      <div className="kps-flow">
        {opening === undefined ? null : told(opening)}
        <StoryRail
          chapters={chapters}
          current={current}
          onOpen={mode === 'plain' ? undefined : open}
          onBack={back}
          onNext={next}
        />
        {rest.map(told)}
      </div>
      {/* Rulers for the script: lengths that only the stylesheet knows. */}
      <div aria-hidden="true" className="kps-probe">
        <div className="kps-ruler-view" />
        <div className="kps-ruler-unit" />
      </div>
    </section>
  );
}
