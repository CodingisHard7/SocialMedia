/**
 * A small Markdown renderer for the help articles (our own files only): headings with anchors,
 * paragraphs, lists, tables, bold, italic, code and links. Builds React elements, no raw HTML.
 */
import { Link } from 'react-router-dom';
import { anchor } from '@/lib/help';

function inline(text, keyBase = 'i') {
  const out = [];
  const re = /(\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`|\[[^\]]+\]\([^)]+\))/g;
  let last = 0; let m; let k = 0;
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(text.slice(last, m.index));
    const t = m[0];
    const key = `${keyBase}-${k += 1}`;
    if (t.startsWith('**')) out.push(<strong key={key} className="font-semibold text-[#16302B]">{t.slice(2, -2)}</strong>);
    else if (t.startsWith('`')) out.push(<code key={key} className="rounded bg-[#16302B]/[0.06] px-1.5 py-0.5 text-[0.9em]">{t.slice(1, -1)}</code>);
    else if (t.startsWith('[')) {
      const [, label, href] = t.match(/\[([^\]]+)\]\(([^)]+)\)/);
      out.push(href.startsWith('/')
        ? <Link key={key} to={href} className="font-medium text-[#1B7069] underline underline-offset-4">{label}</Link>
        : <a key={key} href={href} target="_blank" rel="noreferrer" className="font-medium text-[#1B7069] underline underline-offset-4">{label}</a>);
    } else out.push(<em key={key}>{t.slice(1, -1)}</em>);
    last = m.index + t.length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

export default function Markdown({ source }) {
  const blocks = String(source).replace(/\r/g, '').split(/\n\s*\n/);
  return (
    <div className="space-y-4 text-[1.05rem] leading-relaxed text-slate-700">
      {blocks.map((block, i) => {
        const lines = block.split('\n');
        const first = lines[0];
        if (first.startsWith('### ')) return <h3 key={i} id={anchor(first.slice(4))} className="scroll-mt-24 pt-2 font-display text-xl font-bold text-[#16302B]">{inline(first.slice(4), i)}</h3>;
        if (first.startsWith('## ')) return <h2 key={i} id={anchor(first.slice(3))} className="scroll-mt-24 pt-4 font-display text-2xl font-bold tracking-[-0.01em] text-[#16302B]">{inline(first.slice(3), i)}</h2>;
        if (lines.every((l) => /^\s*- /.test(l))) {
          return <ul key={i} className="list-disc space-y-1.5 pl-6 marker:text-[#1B7069]">{lines.map((l, j) => <li key={j}>{inline(l.replace(/^\s*- /, ''), `${i}-${j}`)}</li>)}</ul>;
        }
        if (lines.every((l) => /^\d+\. /.test(l))) {
          return <ol key={i} className="list-decimal space-y-1.5 pl-6 marker:font-semibold marker:text-[#1B7069]">{lines.map((l, j) => <li key={j}>{inline(l.replace(/^\d+\. /, ''), `${i}-${j}`)}</li>)}</ol>;
        }
        if (lines.length >= 2 && lines.every((l) => l.trim().startsWith('|'))) {
          const rows = lines.filter((l) => !/^\|\s*-/.test(l.trim())).map((l) => l.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim()));
          const [head, ...body] = rows;
          return (
            <div key={i} className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-[0.98rem]">
                {head.some(Boolean) && <thead><tr>{head.map((c, j) => <th key={j} className="border-b border-[#16302B]/15 py-2 pr-4 font-semibold text-[#16302B]">{inline(c, `${i}h${j}`)}</th>)}</tr></thead>}
                <tbody>{body.map((r, j) => <tr key={j}>{r.map((c, k) => <td key={k} className="border-b border-[#16302B]/10 py-2 pr-4 align-top">{inline(c, `${i}-${j}-${k}`)}</td>)}</tr>)}</tbody>
              </table>
            </div>
          );
        }
        return <p key={i}>{inline(lines.join(' '), i)}</p>;
      })}
    </div>
  );
}
