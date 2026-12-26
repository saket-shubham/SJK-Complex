import { useCallback, useEffect, useRef, type RefObject } from 'react';
import { guideStyle, labelStyle, LENGTH_PROPERTY } from './scene/label-style';
import { GROUPS, SHADOWS, WRAPPERS, type Pose, type Tone } from './scene/pose';
import { StyleWriter, type StyledElement } from './style-writer';

/** Writes poses to one scene. */
export interface SceneWriter {
  /** Puts the whole scene into a pose. What stands there already is not written again. */
  write: (pose: Pose) => void;
  /** Takes back everything it wrote: the stylesheet's opening stands again. */
  clear: () => void;
}

/** The parts of one label. */
interface LabelParts {
  root: StyledElement;
  line: StyledElement | null;
  end: StyledElement | null;
}

/** Finds the parts of a scene, once, by the attributes scene.generated.ts gives them. */
export function sceneWriterOf(scene: HTMLElement): SceneWriter {
  const all = (selector: string) => [...scene.querySelectorAll<HTMLElement>(selector)];
  const one = (selector: string) => scene.querySelector<HTMLElement>(selector);

  const wrappers = WRAPPERS.map((name) => ({ name, element: one(`[data-k="${name}"]`) }));
  const shadows = SHADOWS.map((name) => ({ name, elements: all(`[data-sd="${name}"]`) }));
  const bolts = all('[data-b]').map((element) => ({ element, index: Number(element.dataset.b) }));
  const guides = all('[data-gl]').map((element) => ({
    element,
    index: Number(element.dataset.gl),
  }));
  const cameras = all('[data-cam]');
  const looseCups = all('[data-hu]');
  const hoses = all('[data-clip]');
  const labels = new Map<string, LabelParts>(
    all('[data-lb]').map((root) => [
      root.dataset.lb ?? '',
      { root, line: root.querySelector('.kps-lb-line'), end: root.querySelector('.kps-lb-end') },
    ]),
  );

  const writer = new StyleWriter();
  const tones = new Map<string, Tone>();

  return {
    write(pose) {
      for (const element of cameras) writer.transform(element, pose.camera);
      for (const { name, element } of wrappers) {
        if (element !== null) writer.part(element, pose.wrappers[name]);
      }
      for (const { element, index } of bolts) {
        const bolt = pose.bolts[index];
        if (bolt !== undefined) writer.part(element, bolt);
      }
      for (const element of looseCups) writer.visibility(element, pose.looseCups);
      for (const element of hoses) writer.clipPath(element, pose.hoseClip);
      for (const { name, elements } of shadows) {
        for (const element of elements) writer.opacity(element, pose.shadows[name]);
      }

      // A fitting is lit in the stylesheet, so only the other two tones are attributes.
      for (const group of GROUPS) {
        const tone = pose.tones[group];
        if (tones.get(group) === tone) continue;
        tones.set(group, tone);
        if (tone === 'on') scene.removeAttribute(`data-tone-${group}`);
        else scene.setAttribute(`data-tone-${group}`, tone);
      }

      for (const label of pose.labels) {
        const parts = labels.get(label.id);
        if (parts === undefined) continue;
        const style = labelStyle(label);
        // The leader and the words are inside the label: hidden with it, and set before it shows.
        if (label.visible) {
          if (parts.line !== null) {
            writer.custom(parts.line, LENGTH_PROPERTY, style.length);
            writer.transform(parts.line, style.turn);
          }
          if (parts.end !== null) writer.transform(parts.end, style.end);
        }
        writer.opacity(parts.root, style.opacity);
        writer.part(parts.root, style);
      }
      for (const { element, index } of guides) {
        const guide = pose.guides[index];
        if (guide === undefined) continue;
        const style = guideStyle(guide);
        if (guide.visible) writer.custom(element, LENGTH_PROPERTY, style.length);
        writer.part(element, style);
      }
    },
    clear() {
      writer.clear();
      for (const group of tones.keys()) scene.removeAttribute(`data-tone-${group}`);
      tones.clear();
    },
  };
}

/**
 * The writer of the scene in `ref`, for effects and frame loops. Both functions stay the same
 * between renders, can be called every frame, and do nothing while there is no scene. What
 * was written is taken back when the component goes.
 */
export function useScenePose(ref: RefObject<HTMLElement | null>): SceneWriter {
  const current = useRef<{ scene: HTMLElement; writer: SceneWriter } | null>(null);

  const write = useCallback(
    (pose: Pose) => {
      const scene = ref.current;
      if (scene === null) return;
      if (current.current?.scene !== scene) {
        current.current = { scene, writer: sceneWriterOf(scene) };
      }
      current.current.writer.write(pose);
    },
    [ref],
  );
  const clear = useCallback(() => {
    current.current?.writer.clear();
    current.current = null;
  }, []);

  useEffect(() => clear, [clear]);
  return { write, clear };
}
