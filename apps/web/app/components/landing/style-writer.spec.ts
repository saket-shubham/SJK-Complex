import { afterEach, describe, expect, it, vi } from 'vitest';
import { StyleWriter, type StyledElement } from './style-writer';

/**
 * Stands in for an element and notes every touch of its styles, in order. A way of setting
 * styles that the writer must never use shows in the notes as well (`cssText = ...`), or
 * throws (`setAttribute`).
 */
function recorder() {
  const notes: string[] = [];
  const style = new Proxy(
    {
      length: 0,
      setProperty(name: string, value: string) {
        notes.push(`setProperty(${name}, ${value})`);
      },
      removeProperty(name: string) {
        notes.push(`removeProperty(${name})`);
        return '';
      },
    },
    {
      set(_target, property, value) {
        notes.push(`${String(property)} = ${String(value)}`);
        return true;
      },
    },
  );
  const element = {
    style,
    removeAttribute(name: string) {
      notes.push(`removeAttribute(${name})`);
    },
    setAttribute() {
      throw new Error('The writer set an attribute.');
    },
  } as unknown as StyledElement;
  return {
    element,
    /** What was noted since the last look. */
    take: () => notes.splice(0),
  };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('StyleWriter', () => {
  it('sets each kind of style as one property of the element', () => {
    const element = document.createElement('div');
    const writer = new StyleWriter();

    writer.transform(element, 'rotateX(10deg) rotateY(20deg)');
    writer.visibility(element, 'hidden');
    writer.opacity(element, 0.5);
    writer.clipPath(element, 'inset(0px 40% 0px 0px)');
    writer.custom(element, '--kps-turn', '0.25');

    expect(element.style.transform).toBe('rotateX(10deg) rotateY(20deg)');
    expect(element.style.visibility).toBe('hidden');
    expect(element.style.opacity).toBe('0.5');
    expect(element.style.clipPath).toBe('inset(0px 40% 0px 0px)');
    expect(element.style.getPropertyValue('--kps-turn')).toBe('0.25');
    expect(element.style).toHaveLength(5);
  });

  it('never sets the style attribute as text, a whole declaration at once or a rule', () => {
    const setAttribute = vi.spyOn(Element.prototype, 'setAttribute');
    const cssText = vi.spyOn(CSSStyleDeclaration.prototype, 'cssText', 'set');
    const insertRule = vi.spyOn(CSSStyleSheet.prototype, 'insertRule');
    const element = document.createElement('div');
    const writer = new StyleWriter();

    writer.part(element, { transform: 'rotate(1deg)', visibility: 'visible' });
    writer.part(element, { transform: 'rotate(2deg)', visibility: 'hidden' });
    writer.part(element, { transform: 'rotate(3deg)', visibility: 'visible' });
    writer.opacity(element, 1);
    writer.clipPath(element, 'inset(0px)');
    writer.custom(element, '--kps-turn', '1');
    writer.clear();

    expect(setAttribute).not.toHaveBeenCalled();
    expect(cssText).not.toHaveBeenCalled();
    expect(insertRule).not.toHaveBeenCalled();

    // The same through the stand-in, which notes whatever is set on `style`, by any name.
    const { element: other, take } = recorder();
    writer.part(other, { transform: 'rotate(1deg)', visibility: 'visible' });
    writer.opacity(other, 1);
    writer.clipPath(other, 'inset(0px)');
    writer.custom(other, '--kps-turn', '1');
    expect(take()).toEqual([
      'transform = rotate(1deg)',
      'visibility = visible',
      'opacity = 1',
      'clipPath = inset(0px)',
      'setProperty(--kps-turn, 1)',
    ]);
  });

  it('writes a value once, and again only when it has changed', () => {
    const { element, take } = recorder();
    const writer = new StyleWriter();

    writer.transform(element, 'rotate(1deg)');
    writer.opacity(element, 0.2);
    writer.clipPath(element, 'inset(0 10% 0 0)');
    writer.custom(element, '--kps-turn', '0.1');
    writer.visibility(element, 'visible');
    expect(take()).toHaveLength(5);

    // A frame in which nothing moved.
    writer.transform(element, 'rotate(1deg)');
    writer.opacity(element, 0.2);
    writer.clipPath(element, 'inset(0 10% 0 0)');
    writer.custom(element, '--kps-turn', '0.1');
    writer.visibility(element, 'visible');
    expect(take()).toEqual([]);

    // A frame in which one thing moved.
    writer.transform(element, 'rotate(2deg)');
    writer.opacity(element, 0.2);
    expect(take()).toEqual(['transform = rotate(2deg)']);

    // Back to an earlier value is a change like any other.
    writer.transform(element, 'rotate(1deg)');
    expect(take()).toEqual(['transform = rotate(1deg)']);
  });

  it('remembers every element and every property apart', () => {
    const first = recorder();
    const second = recorder();
    const writer = new StyleWriter();

    writer.transform(first.element, 'rotate(1deg)');
    writer.transform(second.element, 'rotate(1deg)');
    writer.clipPath(first.element, 'rotate(1deg)');
    writer.custom(first.element, '--kps-a', '1');
    writer.custom(first.element, '--kps-b', '1');

    expect(first.take()).toEqual([
      'transform = rotate(1deg)',
      'clipPath = rotate(1deg)',
      'setProperty(--kps-a, 1)',
      'setProperty(--kps-b, 1)',
    ]);
    expect(second.take()).toEqual(['transform = rotate(1deg)']);

    writer.custom(first.element, '--kps-a', '2');
    writer.custom(first.element, '--kps-b', '1');
    writer.transform(second.element, 'rotate(1deg)');
    expect(first.take()).toEqual(['setProperty(--kps-a, 2)']);
    expect(second.take()).toEqual([]);
  });

  it('writes an opacity as plain text', () => {
    const { element, take } = recorder();
    const writer = new StyleWriter();

    writer.opacity(element, 0);
    writer.opacity(element, 0.375);
    writer.opacity(element, 1);

    expect(take()).toEqual(['opacity = 0', 'opacity = 0.375', 'opacity = 1']);
  });

  describe('a hidden part', () => {
    it('is not moved, and is put in its place just before it shows again', () => {
      const { element, take } = recorder();
      const writer = new StyleWriter();
      writer.transform(element, 'translateX(1em)');
      writer.visibility(element, 'hidden');
      take();

      // Three frames pass while nobody can see it.
      writer.transform(element, 'translateX(2em)');
      writer.transform(element, 'translateX(3em)');
      writer.transform(element, 'translateX(4em)');
      expect(take()).toEqual([]);

      writer.visibility(element, 'visible');
      expect(take()).toEqual(['transform = translateX(4em)', 'visibility = visible']);
    });

    it('is not written at all when it shows again where it was hidden', () => {
      const { element, take } = recorder();
      const writer = new StyleWriter();
      writer.transform(element, 'translateX(1em)');
      writer.visibility(element, 'hidden');
      writer.transform(element, 'translateX(2em)');
      writer.transform(element, 'translateX(1em)');
      take();

      writer.visibility(element, 'visible');

      expect(take()).toEqual(['visibility = visible']);
    });

    it('is moved as usual once it shows', () => {
      const { element, take } = recorder();
      const writer = new StyleWriter();
      writer.visibility(element, 'hidden');
      writer.transform(element, 'translateX(1em)');
      writer.visibility(element, 'inherit');
      take();

      writer.transform(element, 'translateX(2em)');

      expect(take()).toEqual(['transform = translateX(2em)']);
    });

    it('is only one that this writer has hidden itself', () => {
      // What a stylesheet says about an element is not known here, and `inherit` may show.
      const untouched = recorder();
      const inheriting = recorder();
      const writer = new StyleWriter();
      writer.visibility(inheriting.element, 'inherit');
      inheriting.take();

      writer.transform(untouched.element, 'translateX(1em)');
      writer.transform(inheriting.element, 'translateX(1em)');

      expect(untouched.take()).toEqual(['transform = translateX(1em)']);
      expect(inheriting.take()).toEqual(['transform = translateX(1em)']);
    });
  });

  describe('part', () => {
    it('hides first and then leaves the transform alone', () => {
      const { element, take } = recorder();
      const writer = new StyleWriter();
      writer.part(element, { transform: 'translateX(1em)', visibility: 'visible' });
      take();

      writer.part(element, { transform: 'translateX(2em)', visibility: 'hidden' });
      writer.part(element, { transform: 'translateX(3em)', visibility: 'hidden' });

      expect(take()).toEqual(['visibility = hidden']);
    });

    it('moves first and then shows', () => {
      const { element, take } = recorder();
      const writer = new StyleWriter();
      writer.part(element, { transform: 'translateX(1em)', visibility: 'hidden' });
      expect(take()).toEqual(['visibility = hidden']);

      writer.part(element, { transform: 'translateX(2em)', visibility: 'visible' });

      expect(take()).toEqual(['transform = translateX(2em)', 'visibility = visible']);
    });

    it('writes nothing for a part that stands still', () => {
      const { element, take } = recorder();
      const writer = new StyleWriter();
      writer.part(element, { transform: 'translateX(1em)', visibility: 'inherit' });
      take();

      writer.part(element, { transform: 'translateX(1em)', visibility: 'inherit' });

      expect(take()).toEqual([]);
    });
  });

  describe('clear', () => {
    it('takes back each property it set, and leaves an element as the server sent it', () => {
      const element = document.createElement('div');
      const writer = new StyleWriter();
      writer.part(element, { transform: 'rotate(1deg)', visibility: 'visible' });
      writer.opacity(element, 0.5);
      writer.clipPath(element, 'inset(0px)');
      writer.custom(element, '--kps-turn', '1');
      expect(element.getAttribute('style')).not.toBeNull();

      writer.clear();

      expect(element.style).toHaveLength(0);
      expect(element.hasAttribute('style')).toBe(false);
    });

    it('leaves alone a style that it did not set', () => {
      const element = document.createElement('div');
      element.style.color = 'red';
      const writer = new StyleWriter();
      writer.transform(element, 'rotate(1deg)');

      writer.clear();

      expect(element.style.transform).toBe('');
      expect(element.style.color).toBe('red');
      expect(element.hasAttribute('style')).toBe(true);
    });

    it('removes exactly what was written, by the names a stylesheet uses', () => {
      const { element, take } = recorder();
      const writer = new StyleWriter();
      writer.clipPath(element, 'inset(0px)');
      writer.custom(element, '--kps-turn', '1');
      writer.transform(element, 'rotate(1deg)');
      take();

      writer.clear();

      expect(take()).toEqual([
        'removeProperty(clip-path)',
        'removeProperty(--kps-turn)',
        'removeProperty(transform)',
        'removeAttribute(style)',
      ]);
    });

    it('forgets what it wrote, so that the same value is written again', () => {
      const { element, take } = recorder();
      const writer = new StyleWriter();
      writer.transform(element, 'rotate(1deg)');
      writer.clear();
      take();

      writer.transform(element, 'rotate(1deg)');

      expect(take()).toEqual(['transform = rotate(1deg)']);
    });

    it('forgets that it had hidden a part, and the place it kept for it', () => {
      const { element, take } = recorder();
      const writer = new StyleWriter();
      writer.visibility(element, 'hidden');
      writer.transform(element, 'translateX(9em)');
      writer.clear();
      take();

      writer.visibility(element, 'visible');
      writer.transform(element, 'translateX(1em)');

      expect(take()).toEqual(['visibility = visible', 'transform = translateX(1em)']);
    });

    it('does nothing when nothing was written', () => {
      const writer = new StyleWriter();
      expect(() => writer.clear()).not.toThrow();
    });
  });
});
