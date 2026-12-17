"use client";

import { Fragment, memo, type ReactNode } from "react";
import { CodeBlock } from "./CodeBlock";

type Block =
  | { t: "code"; lang: string; code: string; open: boolean }
  | { t: "h"; level: number; text: string }
  | { t: "ul"; items: string[] }
  | { t: "ol"; items: string[] }
  | { t: "quote"; text: string }
  | { t: "table"; head: string[]; rows: string[][] }
  | { t: "hr" }
  | { t: "p"; text: string };

function parse(src: string): Block[] {
  const lines = src.split("\n");
  const out: Block[] = [];
  let i = 0;
  const isTableRow = (l: string) => /^\s*\|.*\|\s*$/.test(l);
  const cells = (l: string) => l.trim().replace(/^\||\|$/g, "").split("|").map((c) => c.trim());

  while (i < lines.length) {
    const line = lines[i];
    const fence = line.match(/^```(\w*)\s*$/);
    if (fence) {
      const body: string[] = [];
      i++;
      while (i < lines.length && !/^```\s*$/.test(lines[i])) body.push(lines[i++]);
      const open = i >= lines.length; // unterminated while streaming
      i++;
      out.push({ t: "code", lang: fence[1], code: body.join("\n"), open });
      continue;
    }
    const h = line.match(/^(#{1,4})\s+(.*)$/);
    if (h) {
      out.push({ t: "h", level: h[1].length, text: h[2] });
      i++;
      continue;
    }
    if (/^\s*([-*_])\1\1+\s*$/.test(line)) {
      out.push({ t: "hr" });
      i++;
      continue;
    }
    if (isTableRow(line) && i + 1 < lines.length && /^\s*\|[\s:|-]+\|\s*$/.test(lines[i + 1])) {
      const head = cells(line);
      i += 2;
      const rows: string[][] = [];
      while (i < lines.length && isTableRow(lines[i])) rows.push(cells(lines[i++]));
      out.push({ t: "table", head, rows });
      continue;
    }
    if (/^\s*[-*]\s+/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^\s*[-*]\s+/.test(lines[i])) items.push(lines[i++].replace(/^\s*[-*]\s+/, ""));
      out.push({ t: "ul", items });
      continue;
    }
    if (/^\s*\d+\.\s+/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^\s*\d+\.\s+/.test(lines[i])) items.push(lines[i++].replace(/^\s*\d+\.\s+/, ""));
      out.push({ t: "ol", items });
      continue;
    }
    if (/^>\s?/.test(line)) {
      const q: string[] = [];
      while (i < lines.length && /^>\s?/.test(lines[i])) q.push(lines[i++].replace(/^>\s?/, ""));
      out.push({ t: "quote", text: q.join(" ") });
      continue;
    }
    if (!line.trim()) {
      i++;
      continue;
    }
    const para: string[] = [];
    while (i < lines.length && lines[i].trim() && !/^(```|#{1,4}\s|>\s?|\s*[-*]\s+|\s*\d+\.\s+)/.test(lines[i]) && !isTableRow(lines[i])) para.push(lines[i++]);
    if (para.length === 0) para.push(lines[i++]);
    out.push({ t: "p", text: para.join(" ") });
  }
  return out;
}

function inline(text: string): ReactNode[] {
  const nodes: ReactNode[] = [];
  const re = /(`[^`]+`)|(\*\*[^*]+\*\*)|(\*[^*\s][^*]*\*)|(\[[^\]]+\]\([^)]+\))/g;
  let last = 0;
  let m: RegExpExecArray | null;
  let k = 0;
  while ((m = re.exec(text))) {
    if (m.index > last) nodes.push(text.slice(last, m.index));
    const tok = m[0];
    if (m[1]) {
      nodes.push(
        <code key={k++} className="rounded-md border hairline bg-ink/[.07] px-1.5 py-[1px] font-mono text-[0.86em] text-ink">
          {tok.slice(1, -1)}
        </code>,
      );
    } else if (m[2]) {
      nodes.push(<strong key={k++} className="font-semibold text-ink">{inline(tok.slice(2, -2))}</strong>);
    } else if (m[3]) {
      nodes.push(<em key={k++}>{tok.slice(1, -1)}</em>);
    } else if (m[4]) {
      const lm = tok.match(/\[([^\]]+)\]\(([^)]+)\)/)!;
      nodes.push(
        <a key={k++} href={lm[2]} target="_blank" rel="noreferrer" className="text-accent underline decoration-accent/40 underline-offset-2 hover:decoration-accent">
          {lm[1]}
        </a>,
      );
    }
    last = m.index + tok.length;
  }
  if (last < text.length) nodes.push(text.slice(last));
  return nodes;
}

export const Markdown = memo(function Markdown({ text, streaming }: { text: string; streaming?: boolean }) {
  const blocks = parse(text);
  return (
    <div className="text-[14.5px] leading-[1.7] text-ink/90">
      {blocks.map((b, idx) => {
        const isLast = idx === blocks.length - 1;
        const caret = streaming && isLast ? "caret" : undefined;
        switch (b.t) {
          case "code":
            return <CodeBlock key={idx} code={b.code} lang={b.lang} streaming={streaming && b.open} />;
          case "h": {
            const cls = b.level <= 2 ? "mt-4 mb-2 text-[17px] font-semibold tracking-tight text-ink" : "mt-3 mb-1.5 text-[15px] font-semibold text-ink";
            return <div key={idx} className={`${cls} ${caret ?? ""}`}>{inline(b.text)}</div>;
          }
          case "ul":
            return (
              <ul key={idx} className="my-2 space-y-1 pl-1">
                {b.items.map((it, j) => (
                  <li key={j} className={`flex gap-2.5 ${isLast && j === b.items.length - 1 && caret ? "caret" : ""}`}>
                    <span className="mt-[0.7em] h-1.5 w-1.5 shrink-0 rounded-full bg-accent/80" />
                    <span>{inline(it)}</span>
                  </li>
                ))}
              </ul>
            );
          case "ol":
            return (
              <ol key={idx} className="my-2 space-y-1.5">
                {b.items.map((it, j) => (
                  <li key={j} className={`flex gap-2.5 ${isLast && j === b.items.length - 1 && caret ? "caret" : ""}`}>
                    <span className="mt-[0.2em] grid h-5 w-5 shrink-0 place-items-center rounded-full bg-accent/20 text-[11px] font-semibold text-ink">{j + 1}</span>
                    <span>{inline(it)}</span>
                  </li>
                ))}
              </ol>
            );
          case "quote":
            return (
              <blockquote key={idx} className={`my-3 rounded-r-lg border-l-2 border-accent bg-accent/10 px-3.5 py-2 text-ink/85 ${caret ?? ""}`}>
                {inline(b.text)}
              </blockquote>
            );
          case "table":
            return (
              <div key={idx} className="my-3 overflow-hidden r-inner border hairline">
                <table className="w-full text-left text-[13px]">
                  <thead className="bg-ink/[.06]">
                    <tr>
                      {b.head.map((c, j) => (
                        <th key={j} className="px-3 py-2 font-semibold text-ink">{inline(c)}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {b.rows.map((r, j) => (
                      <tr key={j} className="border-t hairline">
                        {r.map((c, n) => (
                          <td key={n} className="px-3 py-2 text-ink/80">{inline(c)}</td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            );
          case "hr":
            return <hr key={idx} className="my-4 hairline" />;
          case "p":
            return (
              <p key={idx} className={`my-2 ${caret ?? ""}`}>
                {inline(b.text).map((n, j) => (
                  <Fragment key={j}>{n}</Fragment>
                ))}
              </p>
            );
        }
      })}
      {streaming && blocks.length === 0 && <span className="caret" />}
    </div>
  );
});
