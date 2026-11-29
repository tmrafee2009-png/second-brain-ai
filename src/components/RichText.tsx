import React from "react";

interface RichTextProps {
  text: string;
  className?: string;
  onCitationClick?: (noteId: number) => void;
}

function renderInline(
  line: string,
  onCitationClick?: (noteId: number) => void
): React.ReactNode[] {
  // Split by **bold**, `code`, and [নোট #12]
  const tokenRegex = /(\*\*[^*]+\*\*|`[^`]+`|\[নোট\s*#\d+\])/g;
  const parts = line.split(tokenRegex);

  return parts.map((part, idx) => {
    if (part.startsWith("**") && part.endsWith("**")) {
      return (
        <strong key={idx} className="font-semibold text-[#1C1B18]">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith("`") && part.endsWith("`")) {
      return (
        <code
          key={idx}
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
          key={idx}
          type="button"
          onClick={() => onCitationClick?.(noteId)}
          className="inline-flex items-center mx-0.5 px-1.5 py-0.5 rounded text-[11px] font-medium bg-[#E6F0EB] text-[#14533C] border border-[#14533C]/20 hover:bg-[#14533C] hover:text-[#FCF9F2] transition-colors cursor-pointer"
        >
          নোট #{noteId}
        </button>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

export const RichText: React.FC<RichTextProps> = ({
  text,
  className = "",
  onCitationClick,
}) => {
  const lines = text.split("\n");

  return (
    <div className={`space-y-1.5 leading-relaxed ${className}`}>
      {lines.map((rawLine, idx) => {
        const line = rawLine.trimEnd();
        if (!line.trim()) {
          return <div key={idx} className="h-1.5" />;
        }
        if (line.startsWith("### ")) {
          return (
            <h4 key={idx} className="font-semibold text-[15px] text-[#14533C] pt-1.5">
              {renderInline(line.slice(4), onCitationClick)}
            </h4>
          );
        }
        if (line.startsWith("## ")) {
          return (
            <h3 key={idx} className="font-bold text-base text-[#1C1B18] pt-2">
              {renderInline(line.slice(3), onCitationClick)}
            </h3>
          );
        }
        if (/^[-•*]\s+/.test(line)) {
          return (
            <div key={idx} className="flex items-start gap-2 pl-1">
              <span className="mt-2 h-1.5 w-1.5 rounded-full bg-[#14533C] shrink-0" />
              <span className="flex-1">
                {renderInline(line.replace(/^[-•*]\s+/, ""), onCitationClick)}
              </span>
            </div>
          );
        }
        return (
          <p key={idx} className="whitespace-pre-wrap">
            {renderInline(line, onCitationClick)}
          </p>
        );
      })}
    </div>
  );
};
