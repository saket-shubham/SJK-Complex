/**
 * The text of an element as a reader gets it: its pieces apart, not run together.
 *
 * `textContent` joins neighbouring blocks with nothing between them ("...DEMO-FF-5001In
 * stock..."), which hides the start of a word from a pattern that looks for whole words. A
 * test that checks what a component does not say must read the text this way.
 */
export function readableText(element: Element): string {
  const pieces: string[] = [];
  const walker = element.ownerDocument.createTreeWalker(element, NodeFilter.SHOW_TEXT);
  while (walker.nextNode() !== null) {
    const piece = walker.currentNode.textContent?.trim() ?? '';
    if (piece !== '') pieces.push(piece);
  }
  return pieces.join(' ');
}
