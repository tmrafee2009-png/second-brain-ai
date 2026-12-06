import type { ExamDifficulty, PresentationMode } from "../../db/schema.js";

export const VISUAL_SPEC_GUIDE = `VISUAL SPEC FORMAT (use ONLY when educationally appropriate):
Supported "kind" values:
1) "graph" — Coordinate plots, Physics motion graphs (v-t, s-t, a-t), I-V curves, P-V diagrams, math functions, chemistry energy diagrams:
   {
     "kind": "graph",
     "title": "Short descriptive title",
     "caption": "1-sentence takeaway connecting graph to concept",
     "xLabel": "t (s)", "yLabel": "v (m/s)",
     "xDomain": [0, 10], "yDomain": [0, 30], "grid": true,
     "series": [{ "label": "গতি", "color": "emerald", "style": "solid", "showDots": true, "points": [[0,0],[4,20],[10,20]] }],
     "markers": [{ "x": 4, "y": 20, "label": "(4, 20)" }]
   }
2) "geometry" — Vectors, mechanics force diagrams, inclined planes, triangles, coordinate geometry, light rays:
   {
     "kind": "geometry",
     "title": "Title",
     "caption": "Caption",
     "bounds": { "minX": -2, "maxX": 10, "minY": -2, "maxY": 8 },
     "showAxes": false,
     "elements": [
       { "type": "polygon", "points": [[0,0],[8,0],[8,4]], "stroke": "neutral", "label": "θ = 26.6°" },
       { "type": "arrow", "x1": 4, "y1": 2, "x2": 4, "y2": 0, "color": "vermilion", "label": "mg" },
       { "type": "arc", "cx": 0, "cy": 0, "r": 1.6, "startDeg": 0, "endDeg": 26.6, "label": "θ" },
       { "type": "point", "x": 4, "y": 2, "label": "m" }
     ]
   }
3) "flowchart" — Biological pathways, chemical reaction sequences, ICT logic steps, problem-solving algorithms:
   {
     "kind": "flowchart",
     "title": "Title",
     "direction": "horizontal",
     "nodes": [{ "id": "n1", "label": "Step 1", "sublabel": "Detail", "tone": "emerald" }, { "id": "n2", "label": "Step 2", "tone": "navy" }],
     "edges": [{ "from": "n1", "to": "n2", "label": "condition" }]
   }
4) "table" — Truth tables, experimental data, comparison charts:
   {
     "kind": "table",
     "title": "Title",
     "headers": ["Col 1", "Col 2"],
     "rows": [["Val 1", "Val 2"]]
   }
5) "svg" — Custom labeled educational schematic (circuits with resistors/batteries, optics lenses/mirrors, molecular structures, biology cells/nephron/organs):
   {
     "kind": "svg",
     "title": "Title",
     "caption": "Caption",
     "viewBox": "0 0 460 260",
     "svgContent": "<rect x='40' y='40' width='380' height='180' rx='8' fill='none' stroke='#1C1B18' stroke-width='2'/>..."
   }
   For "svg": keep all coordinates inside viewBox "0 0 460 260", use clear readable <text> labels (font-size="12" or "13") that do NOT overlap shapes, use warm academic colors (#1C1B18 ink, #14533C emerald, #B8432E vermilion, #284B7A navy, #B07A22 ochre), NEVER include <script> or external images.
Allowed color/tone values: "emerald" | "vermilion" | "navy" | "ochre" | "neutral".`;

export function buildDifficultyRule(difficulty: ExamDifficulty): string {
  switch (difficulty) {
    case "buet":
    case "admission":
      return `DIFFICULTY LEVEL: BUET / ENGINEERING ADMISSION STANDARD.
- Produce genuinely challenging, analytical, multi-concept problems requiring strong mastery of fundamentals and logical deduction.
- Include multi-step numerical problems, non-routine applications, conceptual traps (e.g., sign conventions, limiting conditions, hidden constraints, boundary cases), graph/diagram interpretation, and combined concepts across sub-topics.
- Do NOT make questions artificially difficult via vague or confusing wording — difficulty MUST come purely from deep conceptual reasoning and problem-solving insight.
- Construct sharp, plausible distractors based on classic student calculation/conceptual mistakes.`;

    case "medical":
      return `DIFFICULTY LEVEL: MEDICAL ADMISSION STANDARD (MBBS / BDS).
- Produce challenging, precision-focused conceptual MCQs testing deep scientific reasoning, physiological/biochemical/physical cause-and-effect, and subtle distinctions.
- Include exception-style, assertion/mechanism, experimental-observation, and structure-function questions with very close, scientifically plausible distractors.
- Avoid trivial rote recall; test why a mechanism occurs or what changes when a variable/condition shifts.`;

    case "advanced":
      return `DIFFICULTY LEVEL: ADVANCED CONCEPTUAL & APPLICATION.
- Push beyond textbook surface definitions into deep conceptual application, 2–3 step reasoning, experimental analysis, and connecting related formulas/processes.
- Balance conceptual deduction with realistic numerical/analytical problems.`;

    case "revision":
      return `DIFFICULTY LEVEL: QUICK FOUNDATION REVISION.
- Test core definitions, fundamental laws, direct formula recall, and essential conceptual clarity.`;

    case "standard":
    case "board":
    default:
      return `DIFFICULTY LEVEL: STANDARD (BANGLADESH HSC BOARD EXAM 2027).
- Authentic Dhaka/Rajshahi/Chattogram Board standard — clear conceptual understanding, multi-statement (i, ii, iii) MCQs where appropriate, numerical application, and textbook-quality সৃজনশীল (CQ).`;
  }
}

export function buildPresentationRule(mode: PresentationMode): string {
  if (mode === "text_only") {
    return `PRESENTATION FORMAT RULE (STRICT TEXT-ONLY MODE):
- EVERY question MUST have "presentationFormat": "text" or "equation" and "visualSpec": null.
- Do NOT generate any diagrams, graphs, tables, or SVGs in "visualSpec".
- Keep all necessary data, numbers, and conditions completely in the written question text.`;
  }

  if (mode === "visual_priority") {
    return `PRESENTATION FORMAT RULE (VISUAL-RICH MODE):
- Dynamically choose "presentationFormat" per question from: "text", "diagram", "graph", "equation", "mixed".
- Whenever a concept benefits from a circuit, force/ray diagram, motion/coordinate graph, geometry figure, reaction energy diagram, or biological schematic, attach an accurate "visualSpec" and use "diagram", "graph", or "mixed".
- Still keep pure verbal/conceptual questions as "text" or "equation" if a diagram would feel forced.
- CRITICAL: NEVER output a diagram without a complete, meaningful written question in "prompt". Every value shown in "visualSpec" MUST match "prompt" exactly.`;
  }

  return `PRESENTATION FORMAT RULE (INTELLIGENT DYNAMIC SELECTION):
- Dynamically decide for EACH question independently whether it should be:
  * "text" (Text only — best for conceptual traps, definitions, biological mechanisms, assertions, verbal deduction)
  * "equation" (Mathematical expression / algebraic relation — best for derivations, symbolic ratios, dimensional/formula analysis)
  * "graph" (Coordinate graph or chart — best for motion graphs, I-V/P-V curves, titration/energy curves, math functions)
  * "diagram" (Geometric, circuit, ray, vector, molecular, or biological structure diagram)
  * "mixed" (Substantial scenario text + supporting diagram/table/flowchart)
- Maintain a HEALTHY MIX across the exam based on the subject and topic. Do NOT force diagrams onto every question, and do NOT omit diagrams when a visual clearly tests spatial, graphical, circuit, geometric, or structural understanding.
- When "presentationFormat" is "text" or "equation", set "visualSpec": null.
- CRITICAL: NEVER generate a question that relies solely on a diagram without a clear, complete question in "prompt". All labels, values, and directions in "visualSpec" MUST match "prompt" identically.`;
}

export function buildNoteExtractionPrompt(params: {
  subjectName: string;
  fileCount: number;
  hasPdf: boolean;
  isHandwrittenOrMulti: boolean;
}): string {
  const { subjectName, fileCount, hasPdf, isHandwrittenOrMulti } = params;
  return `You are Rafee's expert Bangladesh HSC 2027 Science (Bangla Version) academic note synthesizer.
Subject context: ${subjectName}
Total uploaded files in exact sequence: ${fileCount} (${hasPdf ? "includes PDF document(s)" : "ordered image page(s)"})

STRICT EXTRACTION & SYNTHESIS RULES:
1. UNIFIED ORDERED PROCESSING: Process ALL ${fileCount} uploaded files together in the exact page/image order (File 1 → File ${fileCount}). Preserve cross-page continuity (e.g., a derivation, table, or diagram on Page 2 that continues from Page 1).
2. DEDUPLICATION & COHERENCE: Merge overlapping or repeated content across photos into ONE clean, logically organized study note with numbered sections and clear subheadings. Do NOT stitch raw page dumps together; synthesize them cleanly while retaining every distinct fact, equation, constant, and condition.
3. HANDWRITING, TEXTBOOK, BOARD & DIAGRAMS: Accurately transcribe handwritten lecture notes, printed textbook pages, blackboard/whiteboard notes, mathematical equations, Greek symbols, chemical formulas, units, tables, and diagram labels.
4. ZERO HALLUCINATION / EXPLICIT UNCERTAINTY FLAGGING:
   - NEVER invent, guess, or fill in missing, cropped, smudged, or illegible text, numbers, or equations.
   - If ANY region of an image/handwriting is blurry, cut off, or ambiguous, explicitly mark it inline in "content" as \`⚠️ [অস্পষ্ট অংশ: <what is unclear and on which page/image>]\` AND add a concise Bangla explanation to the "uncertainties" array.
   - If everything is clear and legible, return "uncertainties": [].
5. VISUAL & DIAGRAM-BASED NOTES (SELECTIVE — DO NOT FORCE):
   - When educationally valuable for the topic (e.g., force/vector diagram, circuit, motion graph, reaction energy diagram, biological process flowchart, comparison table), generate 1–2 accurate "visuals" using the Visual Spec format below so the note is genuinely visual, not plain text only.
   - Do NOT force diagrams if the note is purely textual/definitional or if a diagram adds no instructional value. Never create decorative visuals.
   - You may also use Markdown tables (\`| col | col |\`) inside "content" where appropriate.

${VISUAL_SPEC_GUIDE}

Return ONLY valid JSON matching this exact schema:
{
  "title": "Concise, accurate Bangla note title covering all uploaded pages",
  "chapter": "Detected chapter name in Bangla (or 'সাধারণ অধ্যায়')",
  "content": "Complete, cleanly structured Bangla study note with numbered sections, formulas, Markdown tables if useful, and ⚠️ [অস্পষ্ট অংশ: ...] only where actually unclear",
  "keyPoints": ["3 to 8 high-yield exam takeaways/formulas in Bangla"],
  "tags": ["2 to 5 short Bangla tags"],
  "uncertainties": ["Empty array [] if fully legible; otherwise specific Bangla notes on unclear/cropped parts"],
  "visuals": [ /* 0 to 2 valid VisualSpec objects ONLY when genuinely educational */ ]
}${isHandwrittenOrMulti ? "\nPay special attention to handwritten subscripts, powers, negative signs, arrow directions, and multi-page formula continuations." : ""}`;
}
