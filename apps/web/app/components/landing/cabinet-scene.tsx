import { createElement, type ReactNode, type Ref } from 'react';
import type { Story } from '~/lib/landing';
import { PackSprite } from './pack-symbols';
import { GUIDE_COUNT, LABELS } from './scene/pose';
import { SCENE, SCENE_LABELS, type SceneNode } from './scene/scene.generated';
import './landing.css';

// The cabinet: a picture for the eye only, hidden from assistive technology as a whole. What
// it shows is said in the chapters beside it.
//
// The markup holds names, never a style. scene.generated.css draws the opening from them, and
// use-scene-pose.ts moves the parts, which it finds by their `data-` attributes.

function drawn(node: SceneNode, key: number): ReactNode {
  return createElement(
    node.tag,
    { key, className: node.classes, ...node.data, ...node.attrs },
    node.children?.map(drawn),
  );
}

/**
 * The room, the cabinet and what stands in front of it. Made once: React is given the same
 * elements at every render and leaves them alone, and so what a script has set on them stays.
 */
const TREE = SCENE.map(drawn);

/** The words of the labels that the store supplies: the pack, and the kinds of fitting. */
export type SceneWords = Pick<Story, 'bolts' | 'kindNames' | 'kindShortNames'>;

/** A category by its name, and by its short name where the scene is small. */
function kindWords(name: string | null, short: string | null): ReactNode {
  if (name === null || short === null || short === name) return name;
  return (
    <>
      <span className="kps-lb-long">{name}</span>
      <span className="kps-lb-short">{short}</span>
    </>
  );
}

function wordsOf(id: string, words: string | undefined, store: SceneWords): ReactNode {
  if (words !== undefined) return words;
  const kind = LABELS.find((label) => label.id === id)?.kind;
  if (kind !== undefined) return kindWords(store.kindNames[kind], store.kindShortNames[kind]);
  return store.bolts.variant === 'counted' ? store.bolts.packLabel : null;
}

interface CabinetSceneProps {
  /** The store's words. A label the store has no words for is left out. */
  words: SceneWords;
  /** The scene's own box, which `useScenePose` writes to. */
  ref?: Ref<HTMLDivElement>;
}

export function CabinetScene({ words: store, ref }: CabinetSceneProps) {
  return (
    <div aria-hidden="true" className="kps-scene-layer">
      <PackSprite />
      <div ref={ref} className="kps-scene">
        {TREE}
        <div className="kps-labels">
          {Array.from({ length: GUIDE_COUNT }, (_, index) => (
            <span key={index} className="kps-gl" data-gl={index} />
          ))}
          {SCENE_LABELS.map(({ id, words }) => {
            const text = wordsOf(id, words, store);
            return text === null ? null : (
              <div key={id} className="kps-lb" data-lb={id}>
                <span className="kps-lb-line" />
                <span className="kps-lb-dot" />
                <span className="kps-lb-end">
                  <span className="kps-lb-chip">{text}</span>
                </span>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
