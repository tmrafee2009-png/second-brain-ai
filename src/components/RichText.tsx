import React from "react";
import { AlertTriangle } from "lucide-react";
import {
  normalizeEscapedLatex,
  tokenizeMathAndText,
} from "../utils/mathParser";
import { MathFormula } from "./MathText";

interface RichTextProps {
  text: string;
  className?: string;
  onCitationClick?: (noteId: number) => void;
}

function renderMarkdownPlainSegment(
  segment: string,
  keyPrefix: string,
  onCitationClick?: (noteId: number) => void
): React.ReactNode[] {
  // Split by **bold**, `code`, and [নোট #12]
  const tokenRegex = /(\*\*[^*]+\*\*|`[^`]+`|\[নোট\s*#\d+\])/g;
  const parts = segment.split(tokenRegex);

  return parts.map((part, idx) => {
    if (part.startsWith("**") && part.endsWith("**")) {
      return (
        <strong key={`${keyPrefix}-${idx}`} className="font-semibold text-[#1C1B18]">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith("`") && part.endsWith("`")) {
      return (
        <code
          key={`${keyPrefix}-${idx}`}
          className="font-mono-tech text-[0.88em] px-1.5 py-0.5 rounded bg-[#ECE6D9] text-[#14533C]"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    const citeMatch = part.match(/^\[নোট\s*#(\d+)\]$/);
    if (citeMatch) {
      const noteId = Number(citeMatch[1]);
      return (
        <button
          key={`${keyPrefix}-${idx}`}
          type="button"
          onClick={() => onCitationClick?.(noteId)}
          className="inline-flex items-center mx-0.5 px-1.5 py-0.5 rounded text-[11px] font-medium bg-[#E6F0EB] text-[#14533C] border border-[#14533C]/20 hover:bg-[#14533C] hover:text-[#FCF9F2] transition-colors cursor-pointer"
        >
          নোট #{noteId}
        </button>
      );
    }
    return <React.Fragment key={`${keyPrefix}-${idx}`}>{part}</React.Fragment>;
  });
}

function renderInline(
  line: string,
  onCitationClick?: (noteId: number) => void
): React.ReactNode[] {
  // Tokenize math FIRST so LaTeX syntax (*, _, ^, etc.) is never mangled by Markdown
  const segments = tokenizeMathAndText(line);
  return segments.flatMap((seg, idx) => {
    if (seg.type === "math") {
      return (
        <MathFormula
          key={`m-${idx}`}
          tex={seg.value}
          displayMode={seg.displayMode}
        />
      );
    }
    return renderMarkdownPlainSegment(seg.value, `t-${idx}`, onCitationClick);
  });
}

/**
 * Extracts multi-line display math blocks ($$...$$, \[...\], and matrix/aligned environments)
 * before splitting text into lines so multi-line matrices are never torn apart.
 */
function extractMultilineMathBlocks(rawText: string): {
  processed: string;
  blocks: string[];
} {
  const normalized = normalizeEscapedLatex(rawText);
  const blocks: string[] = [];

  const replaceWithPlaceholder = (tex: string) => {
    const idx = blocks.length;
    blocks.push(tex.trim());
    return `\n@@KATEX_BLOCK_${idx}@@\n`;
  };

  let out = normalized.replace(/\$\$([\s\S]*?)\$\$/g, (full, inner: string) => {
    if (!inner.includes("\n") && full.length < 160) return full;
    return replaceWithPlaceholder(inner);
  });

  out = out.replace(/\\\[([\s\S]*?)\\\]/g, (full, inner: string) => {
    if (!inner.includes("\n") && full.length < 160) return full;
    return replaceWithPlaceholder(inner);
  });

  out = out.replace(
    /\\begin\{(pmatrix|bmatrix|vmatrix|matrix|aligned|align\*?|cases|gather\*?)\}([\s\S]*?)\\end\{\1\}/g,
    (full) => {
      if (!full.includes("\n")) return full;
      return replaceWithPlaceholder(full);
    }
  );

  return { processed: out, blocks };
}

function isTableRow(line: string): boolean {
  const trimmed = line.trim();
  return trimmed.startsWith("|") && trimmed.endsWith("|") && trimmed.includes("|");
}

function isTableSeparator(line: string): boolean {
  const cells = line
    .trim()
    .slice(1, -1)
    .split("|")
    .map((c) => c.trim());
  return cells.length > 0 && cells.every((c) => /^:?-{2,}:?$/.test(c));
}

function parseTableCells(line: string): string[] {
  return line
    .trim()
    .slice(1, -1)
    .split("|")
    .map((c) => c.trim());
}

export const RichText: React.FC<RichTextProps> = ({
  text,
  className = "",
  onCitationClick,
}) => {
  const { processed, blocks: mathBlocks } = extractMultilineMathBlocks(text);
  const lines = processed.split("\n");
  const blocks: React.ReactNode[] = [];

  for (let idx = 0; idx < lines.length; idx += 1) {
    const line = lines[idx].trimEnd();

    const blockMatch = line.trim().match(/^@@KATEX_BLOCK_(\d+)@@$/);
    if (blockMatch) {
      const tex = mathBlocks[Number(blockMatch[1])];
      if (tex) {
        blocks.push(
          <MathFormula key={`kblk-${idx}`} tex={tex} displayMode={true} />
        );
      }
      continue;
    }

    // Markdown table block detection
    if (
      isTableRow(line) &&
      idx + 1 < lines.length &&
      isTableSeparator(lines[idx + 1])
    ) {
      const headers = parseTableCells(line);
      const rows: string[][] = [];
      idx += 2;
      while (idx < lines.length && isTableRow(lines[idx])) {
        rows.push(parseTableCells(lines[idx]));
        idx += 1;
      }
      idx -= 1;

      blocks.push(
        <div
          key={`tbl-${idx}`}
          className="my-2.5 overflow-x-auto rounded-xl border border-[#DCD4C4] bg-[#FCF9F2]"
        >
          <table className="w-full text-left border-collapse text-[13.5px]">
            <thead>
              <tr className="bg-[#EFEAE0] border-b border-[#DCD4C4]">
                {headers.map((h, hIdx) => (
                  <th key={hIdx} className="px-3 py-2 font-semibold text-[#1C1B18]">
                    {renderInline(h, onCitationClick)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((r, rIdx) => (
                <tr key={rIdx} className="border-b border-[#ECE6D9] last:border-none">
                  {r.map((cell, cIdx) => (
                    <td key={cIdx} className="px-3 py-2 text-[#282621]">
                      {renderInline(cell, onCitationClick)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
      continue;
    }

    if (!line.trim()) {
      blocks.push(<div key={idx} className="h-1.5" />);
      continue;
    }

    if (line.includes("⚠️ [অস্পষ্ট অংশ")) {
      blocks.push(
        <div
          key={idx}
          className="my-1.5 rounded-lg bg-[#F6EEDC] border border-[#B07A22]/35 px-3 py-2 text-[13px] text-[#7D5512] flex items-start gap-2"
        >
          <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
          <span>{renderInline(line.replace("⚠️", "").trim(), onCitationClick)}</span>
        </div>
      );
      continue;
    }

    if (line.startsWith("### ")) {
      blocks.push(
        <h4 key={idx} className="font-semibold text-[15px] text-[#14533C] pt-1.5">
          {renderInline(line.slice(4), onCitationClick)}
        </h4>
      );
      continue;
    }
    if (line.startsWith("## ")) {
      blocks.push(
        <h3 key={idx} className="font-bold text-base text-[#1C1B18] pt-2">
          {renderInline(line.slice(3), onCitationClick)}
        </h3>
      );
      continue;
    }
    if (/^[-•*]\s+/.test(line)) {
      blocks.push(
        <div key={idx} className="flex items-start gap-2 pl-1">
          <span className="mt-2 h-1.5 w-1.5 rounded-full bg-[#14533C] shrink-0" />
          <span className="flex-1">
            {renderInline(line.replace(/^[-•*]\s+/, ""), onCitationClick)}
          </span>
        </div>
      );
      continue;
    }
    blocks.push(
      <p key={idx} className="whitespace-pre-wrap">
        {renderInline(line, onCitationClick)}
      </p>
    );
  }

  return <div className={`space-y-1.5 leading-relaxed ${className}`}>{blocks}</div>;
};
