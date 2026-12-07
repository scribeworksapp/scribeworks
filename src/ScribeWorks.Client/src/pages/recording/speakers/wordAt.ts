const isSpace = (char: string) => /\s/u.test(char);

// Where the word the caret is in starts, as a character offset into text, or null when a split there makes no sense:
// the caret is in the first word, or in spaces with no word after them. A word is a run of non-space characters, so
// punctuation stays with its word. A caret at the end of a word belongs to that word; in spaces between words it
// belongs to the next one.
export function wordStartAt(text: string, offset: number): number | null {
  const caret = Math.min(Math.max(offset, 0), text.length);
  const first = text.search(/\S/u);
  if (first === -1) return null;

  let start = caret;
  if (caret < text.length && !isSpace(text[caret])) {
    // On a word: walk back to where it starts.
  } else if (caret > 0 && !isSpace(text[caret - 1])) {
    start = caret - 1;
  } else {
    while (start < text.length && isSpace(text[start])) start++;
    if (start >= text.length) return null;
  }
  while (start > 0 && !isSpace(text[start - 1])) start--;
  return start <= first ? null : start;
}

// The start of every word after the first, for picking one without a pointer.
export function wordStarts(text: string): number[] {
  const starts: number[] = [];
  for (const match of text.matchAll(/\S+/gu)) starts.push(match.index);
  return starts.slice(1);
}

// The word that starts at start, without the punctuation around it, for a label.
export function wordLabel(text: string, start: number): string {
  const word = /^\S+/u.exec(text.slice(start))?.[0] ?? '';
  return word.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '') || word;
}

// A caret position inside root, as a character offset into root's text. The find highlight splits a line into several
// nodes, so this adds up the text before the caret's node.
export function textOffsetIn(root: Node, node: Node, offset: number): number | null {
  if (!root.contains(node)) return null;
  if (node.nodeType !== Node.TEXT_NODE) {
    let total = 0;
    const children = Array.from(node.childNodes).slice(0, offset);
    for (const child of children) total += child.textContent?.length ?? 0;
    return total + textBefore(root, node);
  }
  return textBefore(root, node) + offset;
}

function textBefore(root: Node, node: Node): number {
  let total = 0;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let current = walker.nextNode(); current !== null; current = walker.nextNode()) {
    if (current === node || node.contains(current)) break;
    total += current.textContent?.length ?? 0;
  }
  return total;
}

// The character offset in root under a screen point, or null when the browser can't say.
export function caretOffsetAtPoint(root: HTMLElement, x: number, y: number): number | null {
  const position = document.caretPositionFromPoint?.(x, y);
  if (position) return textOffsetIn(root, position.offsetNode, position.offset);
  const range = (
    document as Document & { caretRangeFromPoint?: (x: number, y: number) => Range | null }
  ).caretRangeFromPoint?.(x, y);
  return range ? textOffsetIn(root, range.startContainer, range.startOffset) : null;
}

// The caret or selection start inside root, or null when the selection is somewhere else.
export function caretOffsetInSelection(root: HTMLElement): number | null {
  const selection = window.getSelection();
  if (!selection || selection.rangeCount === 0 || !selection.anchorNode) return null;
  return textOffsetIn(root, selection.anchorNode, selection.anchorOffset);
}

// A range over characters start..end of root's text, across its text nodes, or null when root has less text than that.
export function rangeOver(root: HTMLElement, start: number, end: number): Range | null {
  const range = document.createRange();
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let seen = 0;
  let started = false;
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const length = node.textContent?.length ?? 0;
    if (!started && start < seen + length) {
      range.setStart(node, start - seen);
      started = true;
    }
    if (started && end <= seen + length) {
      range.setEnd(node, end - seen);
      return range;
    }
    seen += length;
  }
  return null;
}
