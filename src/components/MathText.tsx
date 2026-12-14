import React, { useMemo } from "react";
import katex from "katex";
import { tokenizeMathAndText } from "../utils/mathParser";

interface MathFormulaProps {
  tex: string;
  displayMode?: boolean;
}

export const MathFormula: React.FC<MathFormulaProps> = ({
  tex,
  displayMode = false,
}) => {
  const rendered = useMemo(() => {
    try {
      const html = katex.renderToString(tex, {
        displayMode,
        throwOnError: false,
        strict: false,
        trust: false,
        output: "htmlAndMathml",
      });
      return { ok: true as const, html };
    } catch {
      return { ok: false as const, html: "" };
    }
  }, [tex, displayMode]);

  if (!rendered.ok) {
    return (
      <code className="font-mono-tech text-[0.9em] px-1 py-0.5 rounded bg-[#ECE6D9] text-[#1C1B18]">
        {tex}
      </code>
    );
  }

  if (displayMode) {
    return (
      <span
        className="katex-block-wrap block my-2 overflow-x-auto overflow-y-hidden max-w-full py-1"
        dangerouslySetInnerHTML={{ __html: rendered.html }}
      />
    );
  }

  return (
    <span
      className="katex-inline-wrap inline-block max-w-full align-middle"
      dangerouslySetInnerHTML={{ __html: rendered.html }}
    />
  );
};

interface MathTextProps {
  text: string;
  className?: string;
  inlineOnly?: boolean;
}

/**
 * Renders mixed Bengali/English text and LaTeX math expressions via KaTeX.
 * Safe for MCQ options, formula cards, flashcards, and short inline strings.
 */
export const MathText: React.FC<MathTextProps> = ({
  text,
  className = "",
  inlineOnly = false,
}) => {
  const segments = useMemo(() => tokenizeMathAndText(text), [text]);

  return (
    <span className={className}>
      {segments.map((seg, idx) =>
        seg.type === "math" ? (
          <MathFormula
            key={idx}
            tex={seg.value}
            displayMode={inlineOnly ? false : seg.displayMode}
          />
        ) : (
          <React.Fragment key={idx}>{seg.value}</React.Fragment>
        )
      )}
    </span>
  );
};
