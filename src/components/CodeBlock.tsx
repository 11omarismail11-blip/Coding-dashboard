"use client";

import { Highlight, themes } from "prism-react-renderer";
import { Check, Copy } from "lucide-react";
import { useState } from "react";
import { cx } from "./glass";

const LANG_MAP: Record<string, string> = {
  ts: "tsx", typescript: "tsx", tsx: "tsx", js: "jsx", javascript: "jsx", jsx: "jsx",
  json: "json", py: "python", python: "python", rs: "rust", rust: "rust", go: "go",
  yml: "yaml", yaml: "yaml", md: "markdown", markdown: "markdown", css: "css", html: "markup",
};

export function langFromPath(path: string) {
  const ext = path.split(".").pop()?.toLowerCase() ?? "";
  return ext;
}

export function CodeBlock({
  code,
  lang,
  filename,
  lineNumbers = false,
  streaming = false,
  className,
  maxHeight,
}: {
  code: string;
  lang?: string;
  filename?: string;
  lineNumbers?: boolean;
  streaming?: boolean;
  className?: string;
  maxHeight?: number | string;
}) {
  const [copied, setCopied] = useState(false);
  const prismLang = LANG_MAP[(lang ?? "").toLowerCase()] ?? "plain";
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1400);
    } catch {
      /* clipboard denied */
    }
  };

  return (
    <div
      className={cx("group/code my-3 overflow-hidden r-inner border border-white/10", className)}
      style={{ background: "linear-gradient(180deg, rgba(14,15,24,.82), rgba(8,9,16,.9))", boxShadow: "inset 0 1px 0 rgba(255,255,255,.08)" }}
    >
      <div className="flex items-center justify-between border-b border-white/[.07] px-3.5 py-2">
        <div className="flex items-center gap-2">
          <span className="flex gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-[#ff5f57]/80" />
            <span className="h-2.5 w-2.5 rounded-full bg-[#febc2e]/80" />
            <span className="h-2.5 w-2.5 rounded-full bg-[#28c840]/80" />
          </span>
          <span className="ml-1.5 font-mono text-[11px] text-white/50">{filename ?? lang ?? "text"}</span>
        </div>
        <button
          type="button"
          onClick={copy}
          className="flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] text-white/50 opacity-0 transition hover:bg-white/10 hover:text-white group-hover/code:opacity-100"
        >
          {copied ? <Check size={12} /> : <Copy size={12} />}
          {copied ? "Copied" : "Copy"}
        </button>
      </div>
      <Highlight code={code.replace(/\n$/, "")} language={prismLang} theme={themes.oneDark}>
        {({ tokens, getLineProps, getTokenProps }) => (
          <pre className="scroll-thin overflow-auto px-4 py-3 font-mono text-[12.5px] leading-[1.65]" style={{ maxHeight }}>
            {tokens.map((line, i) => {
              const { key: _lk, ...lineProps } = getLineProps({ line, key: i }) as ReturnType<typeof getLineProps> & { key?: unknown };
              void _lk;
              const last = i === tokens.length - 1;
              return (
                <div key={i} {...lineProps} className={cx(lineProps.className, "table-row", last && streaming && "caret")}>
                  {lineNumbers && <span className="table-cell select-none pr-4 text-right text-white/25">{i + 1}</span>}
                  <span className="table-cell">
                    {line.map((token, k) => {
                      const { key: _tk, ...tokenProps } = getTokenProps({ token, key: k }) as ReturnType<typeof getTokenProps> & { key?: unknown };
                      void _tk;
                      return <span key={k} {...tokenProps} />;
                    })}
                  </span>
                </div>
              );
            })}
          </pre>
        )}
      </Highlight>
    </div>
  );
}
