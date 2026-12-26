// Every style that the cabinet story's script sets goes through this file.
//
// The site's Content-Security-Policy says `style-src 'self'`. The browser therefore refuses
// styles that arrive as text: a `style` attribute in the markup, `setAttribute('style', ...)`
// and a `<style>` element. It accepts a single property set on `element.style`, which is not
// text to be read as a style sheet. So this file sets one property at a time and nothing
// else: never `setAttribute('style', ...)`, never `cssText`, never `insertRule`.
// e2e/landing.spec.ts proves both halves on the production build.
//
// The last two are kept out by this project's rule and not by the browser: Chromium took a
// `cssText` and an `insertRule` under the same policy when it was tried (Phase 15, slice 1).
// They are style text again, one step from the attribute, so nothing here may lean on them.

/** An element whose styles can be written: an HTML or an SVG element. */
export type StyledElement = Element & ElementCSSInlineStyle;

/** What one moving part of the scene is given: where it stands and whether it shows. */
export interface PartStyle {
  readonly transform: string;
  /** `visible`, `hidden` or `inherit`. */
  readonly visibility: string;
}

/** The name of a custom property, as a stylesheet writes it. */
export type CustomProperty = `--${string}`;

interface Written {
  /** The value last written, by the property's name in a stylesheet. */
  readonly values: Map<string, string>;
  /** The transform asked for while the element was hidden. It is written when it shows. */
  held: string | undefined;
}

/**
 * Writes styles to elements and remembers what it wrote.
 *
 * A value is written only when it differs from the last one written to that element and
 * property, so a frame in which little moves costs little. The memory is this writer's own:
 * it never reads a style back, and it knows nothing of what a stylesheet says.
 */
export class StyleWriter {
  readonly #written = new Map<StyledElement, Written>();

  /**
   * Where an element stands. Nobody can see where a hidden part stands, so while this writer
   * has hidden the element the transform is only kept, and written just before it shows again.
   */
  transform(element: StyledElement, value: string): void {
    const entry = this.#entryOf(element);
    if (entry.values.get('visibility') === 'hidden') {
      entry.held = value;
      return;
    }
    if (this.#changed(entry, 'transform', value)) element.style.transform = value;
  }

  /** `visible`, `hidden` or `inherit`. A part that shows again is first put in its place. */
  visibility(element: StyledElement, value: string): void {
    const entry = this.#entryOf(element);
    if (value !== 'hidden' && entry.held !== undefined) {
      const held = entry.held;
      entry.held = undefined;
      if (this.#changed(entry, 'transform', held)) element.style.transform = held;
    }
    if (this.#changed(entry, 'visibility', value)) element.style.visibility = value;
  }

  /**
   * A moving part: its transform and its visibility, written in the order in which it is
   * never seen out of place.
   */
  part(element: StyledElement, part: PartStyle): void {
    if (part.visibility === 'hidden') {
      this.visibility(element, part.visibility);
      this.transform(element, part.transform);
    } else {
      this.transform(element, part.transform);
      this.visibility(element, part.visibility);
    }
  }

  /** From 0 (not there) to 1 (solid). */
  opacity(element: StyledElement, value: number): void {
    const text = String(value);
    if (this.#changed(this.#entryOf(element), 'opacity', text)) element.style.opacity = text;
  }

  /** The shape an element is cut to, for example `inset(0 40% 0 0)`. */
  clipPath(element: StyledElement, value: string): void {
    if (this.#changed(this.#entryOf(element), 'clip-path', value)) element.style.clipPath = value;
  }

  /** A custom property, which the stylesheet's own rules read with `var()`. */
  custom(element: StyledElement, name: CustomProperty, value: string): void {
    if (this.#changed(this.#entryOf(element), name, value)) element.style.setProperty(name, value);
  }

  /**
   * Takes back everything this writer has set, so that the stylesheet decides again, and
   * forgets it. An element left without any style of its own loses the empty attribute too,
   * and is then exactly as the server sent it.
   */
  clear(): void {
    for (const [element, entry] of this.#written) {
      for (const name of entry.values.keys()) element.style.removeProperty(name);
      if (element.style.length === 0) element.removeAttribute('style');
    }
    this.#written.clear();
  }

  #entryOf(element: StyledElement): Written {
    let entry = this.#written.get(element);
    if (entry === undefined) {
      entry = { values: new Map(), held: undefined };
      this.#written.set(element, entry);
    }
    return entry;
  }

  /** Notes the value as written and says whether it has to be: false when it is there already. */
  #changed(entry: Written, name: string, value: string): boolean {
    if (entry.values.get(name) === value) return false;
    entry.values.set(name, value);
    return true;
  }
}
