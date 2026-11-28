/** Style guide text helpers (pure, tested). */

/** The body of a "## Heading" section (without the heading line), or null when there isn't one. */
export function sectionBody(guide: string, heading: string): string | null {
  const re = new RegExp(`^##\\s*${heading}[^\\n]*\\n([\\s\\S]*?)(?=^##\\s|(?![\\s\\S]))`, 'im');
  const m = String(guide || '').match(re);
  return m ? m[1].trim() : null;
}

/** Replace a section's body, keeping its heading line; add the section after "## Layouts…" (or at the end) when missing. */
export function replaceSection(guide: string, heading: string, body: string): string {
  const text = String(guide || '');
  const re = new RegExp(`(^##\\s*${heading}[^\\n]*\\n)([\\s\\S]*?)(?=^##\\s|(?![\\s\\S]))`, 'im');
  if (re.test(text)) return text.replace(re, (_m, head) => `${head}${body.trim()}\n\n`).trimEnd() + '\n';
  const block = `## ${heading}\n${body.trim()}\n\n`;
  const layouts = text.search(/^##\s*layouts/im);
  const after = layouts >= 0 ? /\n##\s/g : null;
  if (after) {
    after.lastIndex = layouts + 2;
    const m = after.exec(text);
    if (m) return (text.slice(0, m.index + 1) + block + text.slice(m.index + 1)).trimEnd() + '\n';
  }
  return `${text.trimEnd()}\n\n${block}`.trimEnd() + '\n';
}
