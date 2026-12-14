import React from "react";
import { ArrowDown, ArrowRight, AlertTriangle } from "lucide-react";
import { MathText } from "./MathText";
import type {
  FlowchartVisualSpec,
  GeometryVisualSpec,
  GraphVisualSpec,
  SvgVisualSpec,
  TableVisualSpec,
  VisualSpec,
  VisualTone,
} from "../types";

const TONE_HEX: Record<VisualTone, string> = {
  emerald: "#14533C",
  vermilion: "#B8432E",
  navy: "#284B7A",
  ochre: "#B07A22",
  neutral: "#1C1B18",
};

const TONE_BG_CLASS: Record<VisualTone, string> = {
  emerald: "bg-[#E6F0EB] border-[#14533C]/40 text-[#14533C]",
  vermilion: "bg-[#F8E9E6] border-[#B8432E]/40 text-[#9C3522]",
  navy: "bg-[#E8EEF6] border-[#284B7A]/40 text-[#1F3C63]",
  ochre: "bg-[#F6EEDC] border-[#B07A22]/40 text-[#7D5512]",
  neutral: "bg-[#F2ECE0] border-[#CFC6B5] text-[#1C1B18]",
};

function sanitizeSvgMarkupClient(raw: string): string {
  return String(raw ?? "")
    .replace(/<script[\s\S]*?<\/script>/gi, "")
    .replace(/<iframe[\s\S]*?<\/iframe>/gi, "")
    .replace(/<object[\s\S]*?<\/object>/gi, "")
    .replace(/<embed[\s\S]*?>/gi, "")
    .replace(/<foreignObject[\s\S]*?<\/foreignObject>/gi, "")
    .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, "")
    .replace(/javascript\s*:/gi, "")
    .replace(/data\s*:\s*text\/html/gi, "");
}

function formatTick(v: number): string {
  if (Math.abs(v) < 1e-9) return "0";
  if (Math.abs(v) >= 1000 || (Math.abs(v) > 0 && Math.abs(v) < 0.01)) {
    return v.toExponential(1);
  }
  const rounded = Math.round(v * 100) / 100;
  return Number.isInteger(rounded) ? String(rounded) : String(rounded);
}

const GraphView: React.FC<{ spec: GraphVisualSpec }> = ({ spec }) => {
  const W = 480;
  const H = 280;
  const padL = 56;
  const padR = 24;
  const padT = 24;
  const padB = 46;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;

  const [xMin, xMax] = spec.xDomain;
  const [yMin, yMax] = spec.yDomain;
  const xSpan = xMax - xMin || 1;
  const ySpan = yMax - yMin || 1;

  const mapX = (x: number) => padL + ((x - xMin) / xSpan) * plotW;
  const mapY = (y: number) => padT + plotH - ((y - yMin) / ySpan) * plotH;

  const ticks = 4;
  const xTicks = Array.from({ length: ticks + 1 }, (_, i) => xMin + (i / ticks) * xSpan);
  const yTicks = Array.from({ length: ticks + 1 }, (_, i) => yMin + (i / ticks) * ySpan);

  const zeroX = xMin <= 0 && xMax >= 0 ? mapX(0) : padL;
  const zeroY = yMin <= 0 && yMax >= 0 ? mapY(0) : padT + plotH;

  return (
    <div className="space-y-2">
      <svg
        viewBox={`0 0 ${W} ${H}`}
        preserveAspectRatio="xMidYMid meet"
        className="w-full h-auto max-h-[320px] rounded-lg bg-[#FCF9F2] border border-[#E2DAC8]"
        role="img"
        aria-label={spec.title || "Graph"}
      >
        {/* Gridlines */}
        {spec.grid !== false && (
          <g stroke="#E6DFD1" strokeWidth="1">
            {xTicks.map((xt, i) => (
              <line key={`gx-${i}`} x1={mapX(xt)} y1={padT} x2={mapX(xt)} y2={padT + plotH} />
            ))}
            {yTicks.map((yt, i) => (
              <line key={`gy-${i}`} x1={padL} y1={mapY(yt)} x2={padL + plotW} y2={mapY(yt)} />
            ))}
          </g>
        )}

        {/* Axes */}
        <line x1={padL} y1={zeroY} x2={padL + plotW} y2={zeroY} stroke="#1C1B18" strokeWidth="1.5" />
        <line x1={zeroX} y1={padT} x2={zeroX} y2={padT + plotH} stroke="#1C1B18" strokeWidth="1.5" />

        {/* Tick labels */}
        {xTicks.map((xt, i) => (
          <text
            key={`xt-${i}`}
            x={mapX(xt)}
            y={padT + plotH + 16}
            textAnchor="middle"
            fontSize="10.5"
            fill="#545047"
            fontFamily="JetBrains Mono, monospace"
          >
            {formatTick(xt)}
          </text>
        ))}
        {yTicks.map((yt, i) => (
          <text
            key={`yt-${i}`}
            x={padL - 8}
            y={mapY(yt) + 3.5}
            textAnchor="end"
            fontSize="10.5"
            fill="#545047"
            fontFamily="JetBrains Mono, monospace"
          >
            {formatTick(yt)}
          </text>
        ))}

        {/* Axis labels */}
        <text
          x={padL + plotW / 2}
          y={H - 8}
          textAnchor="middle"
          fontSize="11.5"
          fontWeight="600"
          fill="#1C1B18"
        >
          {spec.xLabel}
        </text>
        <text
          x={16}
          y={padT + plotH / 2}
          textAnchor="middle"
          fontSize="11.5"
          fontWeight="600"
          fill="#1C1B18"
          transform={`rotate(-90 16 ${padT + plotH / 2})`}
        >
          {spec.yLabel}
        </text>

        {/* Data Series */}
        {spec.series.map((s, sIdx) => {
          const stroke = TONE_HEX[s.color ?? "emerald"] ?? TONE_HEX.emerald;
          const ptsStr = s.points.map(([x, y]) => `${mapX(x).toFixed(1)},${mapY(y).toFixed(1)}`).join(" ");
          return (
            <g key={`series-${sIdx}`}>
              <polyline
                fill="none"
                stroke={stroke}
                strokeWidth="2.4"
                strokeDasharray={s.style === "dashed" ? "6 4" : undefined}
                strokeLinejoin="round"
                strokeLinecap="round"
                points={ptsStr}
              />
              {(s.showDots || s.points.length <= 8) &&
                s.points.map(([x, y], pIdx) => (
                  <circle
                    key={`pt-${sIdx}-${pIdx}`}
                    cx={mapX(x)}
                    cy={mapY(y)}
                    r="3.2"
                    fill="#FCF9F2"
                    stroke={stroke}
                    strokeWidth="2"
                  />
                ))}
            </g>
          );
        })}

        {/* Markers */}
        {(spec.markers ?? []).map((m, idx) => {
          const stroke = TONE_HEX[m.color ?? "vermilion"] ?? TONE_HEX.vermilion;
          const cx = mapX(m.x);
          const cy = mapY(m.y);
          return (
            <g key={`mk-${idx}`}>
              <circle cx={cx} cy={cy} r="4.5" fill={stroke} />
              {m.label && (
                <text
                  x={Math.min(W - 36, Math.max(padL + 10, cx + 8))}
                  y={Math.max(padT + 12, cy - 8)}
                  fontSize="11"
                  fontWeight="600"
                  fill={stroke}
                >
                  {m.label}
                </text>
              )}
            </g>
          );
        })}
      </svg>

      {spec.series.some((s) => s.label) && (
        <div className="flex flex-wrap gap-3 text-[11.5px] text-[#545047]">
          {spec.series.map((s, idx) =>
            s.label ? (
              <span key={idx} className="inline-flex items-center gap-1.5">
                <span
                  className="h-2.5 w-4 rounded-xs inline-block"
                  style={{ backgroundColor: TONE_HEX[s.color ?? "emerald"] }}
                />
                <span>{s.label}</span>
              </span>
            ) : null
          )}
        </div>
      )}
    </div>
  );
};

const GeometryView: React.FC<{ spec: GeometryVisualSpec }> = ({ spec }) => {
  const W = 480;
  const H = 280;
  const pad = 32;
  const { minX, maxX, minY, maxY } = spec.bounds;
  const xSpan = maxX - minX || 1;
  const ySpan = maxY - minY || 1;
  const scale = Math.min((W - 2 * pad) / xSpan, (H - 2 * pad) / ySpan);
  const offsetX = (W - xSpan * scale) / 2;
  const offsetY = (H - ySpan * scale) / 2;

  const mapX = (x: number) => offsetX + (x - minX) * scale;
  const mapY = (y: number) => H - offsetY - (y - minY) * scale;

  return (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      preserveAspectRatio="xMidYMid meet"
      className="w-full h-auto max-h-[320px] rounded-lg bg-[#FCF9F2] border border-[#E2DAC8]"
      role="img"
      aria-label={spec.title || "Geometry Diagram"}
    >
      <defs>
        {(Object.keys(TONE_HEX) as VisualTone[]).map((tone) => (
          <marker
            key={tone}
            id={`arrow-${tone}`}
            markerWidth="8"
            markerHeight="8"
            refX="7"
            refY="4"
            orient="auto"
          >
            <path d="M0,1 L7,4 L0,7 Z" fill={TONE_HEX[tone]} />
          </marker>
        ))}
      </defs>

      {spec.showAxes && (
        <g stroke="#D8D0BF" strokeWidth="1">
          {minY <= 0 && maxY >= 0 && (
            <line x1={pad / 2} y1={mapY(0)} x2={W - pad / 2} y2={mapY(0)} />
          )}
          {minX <= 0 && maxX >= 0 && (
            <line x1={mapX(0)} y1={pad / 2} x2={mapX(0)} y2={H - pad / 2} />
          )}
        </g>
      )}

      {spec.elements.map((el, idx) => {
        if (el.type === "line") {
          const color = TONE_HEX[el.color ?? "neutral"] ?? TONE_HEX.neutral;
          const x1 = mapX(el.x1);
          const y1 = mapY(el.y1);
          const x2 = mapX(el.x2);
          const y2 = mapY(el.y2);
          return (
            <g key={idx}>
              <line
                x1={x1}
                y1={y1}
                x2={x2}
                y2={y2}
                stroke={color}
                strokeWidth="2"
                strokeDasharray={el.dashed ? "5 4" : undefined}
              />
              {el.label && (
                <text
                  x={(x1 + x2) / 2 + 6}
                  y={(y1 + y2) / 2 - 6}
                  fontSize="11.5"
                  fontWeight="600"
                  fill={color}
                >
                  {el.label}
                </text>
              )}
            </g>
          );
        }

        if (el.type === "arrow") {
          const tone = el.color ?? "emerald";
          const color = TONE_HEX[tone] ?? TONE_HEX.emerald;
          const x1 = mapX(el.x1);
          const y1 = mapY(el.y1);
          const x2 = mapX(el.x2);
          const y2 = mapY(el.y2);
          return (
            <g key={idx}>
              <line
                x1={x1}
                y1={y1}
                x2={x2}
                y2={y2}
                stroke={color}
                strokeWidth="2.3"
                markerEnd={`url(#arrow-${tone})`}
              />
              {el.label && (
                <text
                  x={(x1 + x2) / 2 + 7}
                  y={(y1 + y2) / 2 - 7}
                  fontSize="11.5"
                  fontWeight="600"
                  fill={color}
                >
                  {el.label}
                </text>
              )}
            </g>
          );
        }

        if (el.type === "polygon") {
          const stroke = TONE_HEX[el.stroke ?? "neutral"] ?? TONE_HEX.neutral;
          const pts = el.points.map(([x, y]) => `${mapX(x).toFixed(1)},${mapY(y).toFixed(1)}`).join(" ");
          const cx =
            el.points.reduce((a, p) => a + mapX(p[0]), 0) / Math.max(1, el.points.length);
          const cy =
            el.points.reduce((a, p) => a + mapY(p[1]), 0) / Math.max(1, el.points.length);
          return (
            <g key={idx}>
              <polygon
                points={pts}
                fill={el.fill || "rgba(20, 83, 60, 0.06)"}
                stroke={stroke}
                strokeWidth="2"
                strokeLinejoin="round"
              />
              {el.label && (
                <text x={cx} y={cy} textAnchor="middle" fontSize="11.5" fontWeight="600" fill={stroke}>
                  {el.label}
                </text>
              )}
            </g>
          );
        }

        if (el.type === "circle") {
          const stroke = TONE_HEX[el.stroke ?? "navy"] ?? TONE_HEX.navy;
          const cx = mapX(el.cx);
          const cy = mapY(el.cy);
          const rPx = Math.max(4, el.r * scale);
          return (
            <g key={idx}>
              <circle
                cx={cx}
                cy={cy}
                r={rPx}
                fill={el.fill || "rgba(40, 75, 122, 0.06)"}
                stroke={stroke}
                strokeWidth="2"
              />
              {el.label && (
                <text x={cx} y={cy - rPx - 6} textAnchor="middle" fontSize="11.5" fontWeight="600" fill={stroke}>
                  {el.label}
                </text>
              )}
            </g>
          );
        }

        if (el.type === "arc") {
          const color = TONE_HEX[el.color ?? "ochre"] ?? TONE_HEX.ochre;
          const cx = mapX(el.cx);
          const cy = mapY(el.cy);
          const rPx = Math.max(10, el.r * scale);
          const a1 = (el.startDeg * Math.PI) / 180;
          const a2 = (el.endDeg * Math.PI) / 180;
          const sx = cx + rPx * Math.cos(a1);
          const sy = cy - rPx * Math.sin(a1);
          const ex = cx + rPx * Math.cos(a2);
          const ey = cy - rPx * Math.sin(a2);
          const midA = (a1 + a2) / 2;
          const lx = cx + (rPx + 14) * Math.cos(midA);
          const ly = cy - (rPx + 14) * Math.sin(midA);
          const largeArc = Math.abs(el.endDeg - el.startDeg) > 180 ? 1 : 0;
          const sweep = el.endDeg >= el.startDeg ? 0 : 1;
          return (
            <g key={idx}>
              <path
                d={`M ${sx.toFixed(1)} ${sy.toFixed(1)} A ${rPx.toFixed(1)} ${rPx.toFixed(1)} 0 ${largeArc} ${sweep} ${ex.toFixed(1)} ${ey.toFixed(1)}`}
                fill="none"
                stroke={color}
                strokeWidth="1.8"
              />
              {el.label && (
                <text x={lx} y={ly} textAnchor="middle" fontSize="11" fontWeight="600" fill={color}>
                  {el.label}
                </text>
              )}
            </g>
          );
        }

        if (el.type === "point") {
          const color = TONE_HEX[el.color ?? "vermilion"] ?? TONE_HEX.vermilion;
          const x = mapX(el.x);
          const y = mapY(el.y);
          return (
            <g key={idx}>
              <circle cx={x} cy={y} r="3.8" fill={color} />
              {el.label && (
                <text x={x + 7} y={y - 6} fontSize="11.5" fontWeight="600" fill={color}>
                  {el.label}
                </text>
              )}
            </g>
          );
        }

        if (el.type === "text") {
          const color = TONE_HEX[el.color ?? "neutral"] ?? TONE_HEX.neutral;
          return (
            <text
              key={idx}
              x={mapX(el.x)}
              y={mapY(el.y)}
              fontSize="12"
              fontWeight="600"
              fill={color}
            >
              {el.text}
            </text>
          );
        }

        return null;
      })}
    </svg>
  );
};

const FlowchartView: React.FC<{ spec: FlowchartVisualSpec }> = ({ spec }) => {
  const isVertical = spec.direction === "vertical";
  const edgeMap = new Map<string, string>();
  for (const e of spec.edges) {
    if (e.label) edgeMap.set(`${e.from}->${e.to}`, e.label);
  }

  return (
    <div
      className={`flex ${
        isVertical ? "flex-col items-stretch" : "flex-col sm:flex-row sm:flex-wrap sm:items-center"
      } gap-2`}
    >
      {spec.nodes.map((node, idx) => {
        const nextNode = spec.nodes[idx + 1];
        const edgeLabel = nextNode ? edgeMap.get(`${node.id}->${nextNode.id}`) : undefined;
        const toneCls = TONE_BG_CLASS[node.tone ?? "emerald"] ?? TONE_BG_CLASS.emerald;

        return (
          <React.Fragment key={node.id}>
            <div className={`rounded-xl border px-3.5 py-2.5 text-center sm:min-w-[120px] ${toneCls}`}>
              <div className="text-[13px] font-semibold leading-snug">
                <MathText text={node.label} inlineOnly />
              </div>
              {node.sublabel && (
                <div className="text-[11px] opacity-85 mt-0.5 leading-snug">
                  <MathText text={node.sublabel} inlineOnly />
                </div>
              )}
            </div>
            {nextNode && (
              <div className="flex items-center justify-center gap-1 text-[#545047] px-1">
                {isVertical ? (
                  <ArrowDown className="h-4 w-4 shrink-0" />
                ) : (
                  <>
                    <ArrowDown className="h-4 w-4 sm:hidden shrink-0" />
                    <ArrowRight className="h-4 w-4 hidden sm:block shrink-0" />
                  </>
                )}
                {edgeLabel && (
                  <span className="text-[11px] font-medium bg-[#EFEAE0] px-1.5 py-0.5 rounded">
                    <MathText text={edgeLabel} inlineOnly />
                  </span>
                )}
              </div>
            )}
          </React.Fragment>
        );
      })}
    </div>
  );
};

const TableView: React.FC<{ spec: TableVisualSpec }> = ({ spec }) => (
  <div className="overflow-x-auto rounded-lg border border-[#DCD4C4] bg-[#FCF9F2]">
    <table className="w-full text-left border-collapse text-[13px]">
      <thead>
        <tr className="bg-[#EFEAE0] border-b border-[#DCD4C4]">
          {spec.headers.map((h, i) => (
            <th key={i} className="px-3 py-2 font-semibold text-[#1C1B18] whitespace-nowrap">
              <MathText text={h} inlineOnly />
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {spec.rows.map((row, rIdx) => (
          <tr key={rIdx} className="border-b border-[#ECE6D9] last:border-none">
            {row.map((cell, cIdx) => (
              <td key={cIdx} className="px-3 py-2 text-[#282621]">
                <MathText text={cell} inlineOnly />
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  </div>
);

const SvgView: React.FC<{ spec: SvgVisualSpec }> = ({ spec }) => {
  const safeInner = sanitizeSvgMarkupClient(spec.svgContent);
  const vb = spec.viewBox || "0 0 460 260";
  return (
    <svg
      viewBox={vb}
      preserveAspectRatio="xMidYMid meet"
      className="w-full h-auto max-h-[320px] rounded-lg bg-[#FCF9F2] border border-[#E2DAC8]"
      role="img"
      aria-label={spec.title || "Educational Diagram"}
      dangerouslySetInnerHTML={{ __html: safeInner }}
    />
  );
};

interface BoundaryState {
  hasError: boolean;
}

class DiagramErrorBoundary extends React.Component<
  { children: React.ReactNode; fallbackCaption?: string },
  BoundaryState
> {
  constructor(props: { children: React.ReactNode; fallbackCaption?: string }) {
    super(props);
    this.state = { hasError: false };
  }
  static getDerivedStateFromError(): BoundaryState {
    return { hasError: true };
  }
  render() {
    if (this.state.hasError) {
      return (
        <div className="rounded-xl border border-[#DCD4C4] bg-[#F6F2E9] p-3 text-[12px] text-[#545047] flex items-center gap-2">
          <AlertTriangle className="h-4 w-4 text-[#B07A22] shrink-0" />
          <span>
            {this.props.fallbackCaption ||
              "ডায়াগ্রামটি প্রদর্শনে সাময়িক সমস্যা হয়েছে, তবে মূল প্রশ্ন/নোট অক্ষত আছে।"}
          </span>
        </div>
      );
    }
    return this.props.children;
  }
}

export const DiagramRenderer: React.FC<{
  spec: VisualSpec;
  className?: string;
}> = ({ spec, className = "" }) => {
  if (!spec || !spec.kind) return null;

  return (
    <DiagramErrorBoundary fallbackCaption={spec.caption || spec.title}>
      <figure
        className={`rounded-xl border border-[#DCD4C4] bg-[#F8F4EC] p-3.5 space-y-2 ${className}`}
      >
        {spec.title && (
          <figcaption className="text-[12.5px] font-semibold text-[#14533C]">
            <MathText text={spec.title} inlineOnly />
          </figcaption>
        )}

        {spec.kind === "graph" && <GraphView spec={spec} />}
        {spec.kind === "geometry" && <GeometryView spec={spec} />}
        {spec.kind === "flowchart" && <FlowchartView spec={spec} />}
        {spec.kind === "table" && <TableView spec={spec} />}
        {spec.kind === "svg" && <SvgView spec={spec} />}

        {spec.caption && (
          <div className="text-[11.5px] text-[#545047] leading-relaxed">
            <MathText text={spec.caption} inlineOnly />
          </div>
        )}
      </figure>
    </DiagramErrorBoundary>
  );
};
