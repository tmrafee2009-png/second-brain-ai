import { GoogleGenAI } from "@google/genai";
import type { CqPart, CqPartScore } from "../../db/schema.js";

const ai = new GoogleGenAI({});
export const AI_MODEL = "gemini-3-flash-preview";

function parseJsonSafe<T>(raw: string): T {
  const cleaned = raw
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();
  try {
    return JSON.parse(cleaned) as T;
  } catch {
    const startObj = cleaned.indexOf("{");
    const startArr = cleaned.indexOf("[");
    const start =
      startObj === -1
        ? startArr
        : startArr === -1
          ? startObj
          : Math.min(startObj, startArr);
    const end = Math.max(cleaned.lastIndexOf("}"), cleaned.lastIndexOf("]"));
    if (start !== -1 && end > start) {
      return JSON.parse(cleaned.slice(start, end + 1)) as T;
    }
    throw new Error("AI returned malformed JSON");
  }
}

export interface NoteInput {
  id: number;
  title: string;
  chapter: string;
  content: string;
  keyPoints: string[];
  subjectNameBn?: string;
}

export interface GeneratedQuestion {
  questionType: "mcq" | "cq";
  prompt: string;
  options?: string[];
  correctOptionIndex?: number;
  cqParts?: CqPart[];
  explanation: string;
  topic: string;
  marks: number;
}

export interface GeneratedExamPayload {
  title: string;
  questions: GeneratedQuestion[];
}

export async function generateExamWithAI(params: {
  subjectName: string;
  notes: NoteInput[];
  examType: "mcq" | "cq" | "combined";
  mcqCount: number;
  cqCount: number;
  difficulty: "board" | "admission" | "revision";
  language: "bn" | "en";
  customFocus?: string;
}): Promise<GeneratedExamPayload> {
  const {
    subjectName,
    notes,
    examType,
    mcqCount,
    cqCount,
    difficulty,
    language,
    customFocus,
  } = params;

  const langRule =
    language === "en"
      ? "Write all questions, options, stems, model answers, and explanations in clear academic English (Bangladesh HSC English standard)."
      : "Write all questions, উদ্দীপক (stems), options, model answers, and explanations in crisp, standard Bangladesh NCTB HSC Bangla (প্রমিত বাংলা). Keep mathematical symbols, chemical formulas, SI units, and standard scientific terms crisp and accurate (e.g., √, ², α, ∇, H₂SO₄, m/s).";

  const diffRule =
    difficulty === "admission"
      ? "Difficulty: BUET / Medical / DU Admission test level — tricky conceptual traps, multi-step numericals, and deep analytical higher-order questions."
      : difficulty === "revision"
        ? "Difficulty: Quick Revision / Foundation level — test core definitions, direct formulas, and fundamental clarity."
        : "Difficulty: Authentic Bangladesh HSC 2027 Board Exam standard (Dhaka/Rajshahi/Chattogram Board style) — include a realistic mix of conceptual, numerical, and multi-statement (i, ii, iii) MCQs and textbook-quality সৃজনশীল (CQ).";

  const notesText = notes
    .map(
      (n) =>
        `--- [নোট #${n.id}] (${n.subjectNameBn ?? subjectName} | ${n.chapter}) ---\nশিরোনাম: ${n.title}\nমূল পয়েন্ট: ${n.keyPoints.join(" ; ")}\nবিস্তারিত তথ্য:\n${n.content.slice(0, 3500)}`
    )
    .join("\n\n");

  const actualMcq = examType === "cq" ? 0 : mcqCount;
  const actualCq = examType === "mcq" ? 0 : cqCount;

  const prompt = `You are an expert Bangladesh NCTB HSC 2027 Science question setter preparing a personalized exam for a student named Rafee from his Second Brain notes.

SUBJECT: ${subjectName}
${langRule}
${diffRule}
${customFocus ? `STUDENT'S EXTRA FOCUS REQUEST: ${customFocus}` : ""}

REQUIRED QUESTIONS:
- Generate EXACTLY ${actualMcq} MCQ questions (questionType: "mcq", marks: 1 each)
- Generate EXACTLY ${actualCq} CQ (সৃজনশীল) questions (questionType: "cq", marks: 10 each)
- Every question MUST be grounded directly in Rafee's notes below (you may create fresh numerical values or realistic scenarios/উদ্দীপক applying the exact concepts/formulas in his notes).

FOR EACH MCQ:
- "questionType": "mcq"
- "prompt": Clear HSC question (include 1-2 বহুপদী সমাপ্তিসূচক i, ii, iii style questions if there are 4+ MCQs)
- "options": Array of EXACTLY 4 option strings (do NOT prefix with ক/খ/গ/ঘ, the UI adds the OMR bubble labels)
- "correctOptionIndex": integer 0, 1, 2, or 3
- "explanation": Clear 2-4 sentence explanation of why the answer is right (with step-by-step calculation if numerical)
- "topic": Short chapter/subtopic label (3-6 words)
- "marks": 1

FOR EACH CQ (সৃজনশীল - ১০ নম্বর):
- "questionType": "cq"
- "prompt": A rich, realistic HSC উদ্দীপক (stem/scenario with specific numbers, equations, or biological/ICT case)
- "cqParts": Array of EXACTLY 4 objects in order:
  1. { "label": "ক", "question": "জ্ঞানমূলক প্রশ্ন", "marks": 1, "modelAnswer": "সঠিক ১-২ বাক্যের আদর্শ উত্তর" }
  2. { "label": "খ", "question": "অনুধাবনমূলক প্রশ্ন", "marks": 2, "modelAnswer": "২ প্যারায় জ্ঞান + ব্যাখ্যাসহ আদর্শ উত্তর" }
  3. { "label": "গ", "question": "প্রয়োগমূলক প্রশ্ন (উদ্দীপক নির্ভর)", "marks": 3, "modelAnswer": "ধাপে ধাপে সূত্র, মান বসানো ও এককসহ সম্পূর্ণ আদর্শ উত্তর" }
  4. { "label": "ঘ", "question": "উচ্চতর দক্ষতামূলক প্রশ্ন (উদ্দীপক বিশ্লেষণ ও মতামত)", "marks": 4, "modelAnswer": "গাণিতিক/তাত্ত্বিক বিশ্লেষণ ও সুস্পষ্ট সিদ্ধান্তসহ সম্পূর্ণ আদর্শ উত্তর" }
- "explanation": Concise marking rubric for the examiner
- "topic": Short chapter/subtopic label
- "marks": 10

Return ONLY a valid JSON object matching this exact structure:
{
  "title": "Concise exam title in ${language === "en" ? "English" : "Bangla"}",
  "questions": [ ... ]
}

RAFEE'S SAVED NOTES:
${notesText}`;

  const response = await ai.models.generateContent({
    model: AI_MODEL,
    contents: prompt,
    config: {
      responseMimeType: "application/json",
      temperature: 0.4,
    },
  });

  const text = response.text ?? "";
  const parsed = parseJsonSafe<GeneratedExamPayload>(text);
  if (!parsed?.questions || !Array.isArray(parsed.questions) || parsed.questions.length === 0) {
    throw new Error("Could not generate valid exam questions from the provided notes.");
  }

  // Normalize questions strictly
  const normalized: GeneratedQuestion[] = parsed.questions.map((q) => {
    if (q.questionType === "cq") {
      const labels: Array<"ক" | "খ" | "গ" | "ঘ"> = ["ক", "খ", "গ", "ঘ"];
      const defaultMarks = [1, 2, 3, 4];
      const parts: CqPart[] = (q.cqParts ?? []).slice(0, 4).map((p, idx) => ({
        label: labels[idx] ?? p.label ?? "ক",
        question: String(p.question ?? ""),
        marks: Number(p.marks) || defaultMarks[idx] || 1,
        modelAnswer: String(p.modelAnswer ?? ""),
      }));
      return {
        questionType: "cq",
        prompt: String(q.prompt ?? ""),
        cqParts: parts,
        explanation: String(q.explanation ?? ""),
        topic: String(q.topic ?? subjectName),
        marks: parts.reduce((acc, p) => acc + p.marks, 0) || 10,
      };
    }
    const opts = Array.isArray(q.options) ? q.options.slice(0, 4).map(String) : ["", "", "", ""];
    while (opts.length < 4) opts.push("—");
    const idx =
      typeof q.correctOptionIndex === "number" &&
      q.correctOptionIndex >= 0 &&
      q.correctOptionIndex <= 3
        ? q.correctOptionIndex
        : 0;
    return {
      questionType: "mcq",
      prompt: String(q.prompt ?? ""),
      options: opts,
      correctOptionIndex: idx,
      explanation: String(q.explanation ?? ""),
      topic: String(q.topic ?? subjectName),
      marks: 1,
    };
  });

  return {
    title: parsed.title || `${subjectName} — মডেল টেস্ট`,
    questions: normalized,
  };
}

export interface CqGradeResult {
  questionId: number;
  earnedMarks: number;
  aiFeedback: string;
  cqPartScores: Record<string, CqPartScore>;
}

export async function gradeExamWithAI(params: {
  subjectName: string;
  language: "bn" | "en";
  mcqSummary: { total: number; correct: number; wrongTopics: string[] };
  cqSubmissions: Array<{
    questionId: number;
    prompt: string;
    cqParts: CqPart[];
    userAnswers: Record<string, string>;
  }>;
}): Promise<{ cqGrades: CqGradeResult[]; overallSummary: string }> {
  const { subjectName, language, mcqSummary, cqSubmissions } = params;

  const langInstruction =
    language === "en"
      ? "Write all feedback and summary in clear, encouraging English."
      : "Write all feedback and overall summary in warm, encouraging, precise Bangladesh HSC examiner Bangla (প্রমিত বাংলা), addressing the student as রাফি (Rafee).";

  const prompt = `You are a strict yet supportive Dhaka Education Board HSC 2027 Science examiner grading Rafee's exam script for "${subjectName}".
${langInstruction}

MCQ PERFORMANCE:
- Total MCQs: ${mcqSummary.total}
- Correct MCQs: ${mcqSummary.correct}
- Topics missed in MCQ: ${mcqSummary.wrongTopics.length > 0 ? mcqSummary.wrongTopics.join(", ") : "None"}

CQ (সৃজনশীল) SUBMISSIONS TO GRADE:
${
  cqSubmissions.length === 0
    ? "No CQ questions in this exam."
    : JSON.stringify(
        cqSubmissions.map((c) => ({
          questionId: c.questionId,
          stem: c.prompt,
          parts: c.cqParts.map((p) => ({
            label: p.label,
            question: p.question,
            maxMarks: p.marks,
            modelAnswer: p.modelAnswer,
            studentAnswer: (c.userAnswers?.[p.label] ?? "").trim() || "(উত্তর লেখা হয়নি / Blank)",
          })),
        })),
        null,
        2
      )
}

GRADING RULES FOR CQ:
- If a part is blank or says "(উত্তর লেখা হয়নি / Blank)", award 0 marks and briefly tell Rafee what key concept/formula to write next time.
- Award fair partial credit (in 0.5 increments, e.g., 0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4) strictly within [0, maxMarks] based on HSC board marking standards (formula, steps, units, conceptual clarity).
- Sum the 4 parts accurately into earnedMarks.
- Write a helpful overallSummary (3-4 sentences) praising strengths and listing the exact weak topics Rafee should revise in his Second Brain.

Return ONLY valid JSON:
{
  "cqGrades": [
    {
      "questionId": 123,
      "earnedMarks": 7.5,
      "aiFeedback": "Overall concise remark for this CQ",
      "cqPartScores": {
        "ক": { "marks": 1, "maxMarks": 1, "feedback": "..." },
        "খ": { "marks": 1.5, "maxMarks": 2, "feedback": "..." },
        "গ": { "marks": 2.5, "maxMarks": 3, "feedback": "..." },
        "ঘ": { "marks": 2.5, "maxMarks": 4, "feedback": "..." }
      }
    }
  ],
  "overallSummary": "..."
}`;

  const response = await ai.models.generateContent({
    model: AI_MODEL,
    contents: prompt,
    config: {
      responseMimeType: "application/json",
      temperature: 0.25,
    },
  });

  const parsed = parseJsonSafe<{
    cqGrades: CqGradeResult[];
    overallSummary: string;
  }>(response.text ?? "{}");

  return {
    cqGrades: Array.isArray(parsed.cqGrades) ? parsed.cqGrades : [],
    overallSummary:
      parsed.overallSummary ||
      "পরীক্ষা সম্পন্ন হয়েছে! ভুল উত্তরগুলোর ব্যাখ্যা দেখে আবার অনুশীলন করো।",
  };
}

export interface FileExtractionInput {
  base64Data: string;
  mimeType: string;
  fileName: string;
}

export interface ExtractedNoteResult {
  title: string;
  chapter: string;
  content: string;
  keyPoints: string[];
  tags: string[];
}

async function extractBatchWithAI(params: {
  files: FileExtractionInput[];
  subjectName: string;
  batchLabel?: string;
}): Promise<ExtractedNoteResult> {
  const fileListDesc = params.files
    .map((f, i) => `${i + 1}. ${f.fileName} (${f.mimeType})`)
    .join("\n");

  const prompt = `You are helping Rafee, a Bangladesh HSC 2027 Science (Bangla Version) student, digitize ${params.files.length} uploaded study file(s) (photos of notebooks/textbooks/whiteboards and/or PDF documents) into his Second Brain.
Subject context: ${params.subjectName}
${params.batchLabel ? `Batch: ${params.batchLabel}` : ""}
Uploaded files in order:
${fileListDesc}

Extract ALL text, definitions, equations, chemical formulas, biological terms, tables, and diagrams described across ALL provided images and PDFs accurately in Bangla (keep standard math/science symbols & English scientific terms as written).
Combine and organize the extracted information cleanly into one cohesive, exam-ready structured study note preserving page/document flow.

Return ONLY valid JSON:
{
  "title": "Concise Bangla note title covering these files",
  "chapter": "Detected chapter name in Bangla (or 'সাধারণ অধ্যায়')",
  "content": "Complete, cleanly formatted study note content with numbered sections, headings, and formulas",
  "keyPoints": ["4 to 6 high-yield bullet takeaways in Bangla"],
  "tags": ["2 to 5 short Bangla tags like সূত্র, সংজ্ঞা, বোর্ড গুরুত্বপূর্ণ, PDF নোট, গাণিতিক সমস্যা"]
}`;

  const parts: Array<
    | { inlineData: { data: string; mimeType: string } }
    | { text: string }
  > = [];

  for (const file of params.files) {
    parts.push({
      inlineData: {
        data: file.base64Data,
        mimeType: file.mimeType,
      },
    });
  }
  parts.push({ text: prompt });

  const response = await ai.models.generateContent({
    model: AI_MODEL,
    contents: [
      {
        role: "user",
        parts,
      },
    ],
    config: {
      responseMimeType: "application/json",
      temperature: 0.2,
    },
  });

  const parsed = parseJsonSafe<ExtractedNoteResult>(response.text ?? "{}");

  const hasPdf = params.files.some((f) => f.mimeType === "application/pdf");
  const defaultTag = hasPdf ? "PDF নোট" : "ছবি থেকে নোট";

  return {
    title: parsed.title || (hasPdf ? "PDF স্টাডি নোট" : "স্ক্যান করা নোট"),
    chapter: parsed.chapter || "সাধারণ অধ্যায়",
    content: parsed.content || "",
    keyPoints: Array.isArray(parsed.keyPoints)
      ? parsed.keyPoints.map(String).filter(Boolean).slice(0, 6)
      : [],
    tags: Array.isArray(parsed.tags) && parsed.tags.length > 0
      ? parsed.tags.map(String).filter(Boolean).slice(0, 5)
      : [defaultTag],
  };
}

export async function extractNoteFromFilesWithAI(params: {
  files: FileExtractionInput[];
  subjectName: string;
  onProgress?: (message: string) => void;
}): Promise<ExtractedNoteResult> {
  const { files, subjectName, onProgress } = params;
  if (files.length === 0) {
    throw new Error("কোনো ফাইল পাওয়া যায়নি।");
  }

  // Group into batches of up to 4 files and ~12MB of base64 payload (~9MB binary) per request
  const MAX_BATCH_FILES = 4;
  const MAX_BATCH_B64_BYTES = 16 * 1024 * 1024;
  const batches: FileExtractionInput[][] = [];
  let current: FileExtractionInput[] = [];
  let currentBytes = 0;

  for (const file of files) {
    const b64Len = file.base64Data.length;
    if (
      current.length > 0 &&
      (current.length >= MAX_BATCH_FILES || currentBytes + b64Len > MAX_BATCH_B64_BYTES)
    ) {
      batches.push(current);
      current = [];
      currentBytes = 0;
    }
    current.push(file);
    currentBytes += b64Len;
  }
  if (current.length > 0) batches.push(current);

  if (batches.length === 1) {
    onProgress?.(
      files.length === 1
        ? `"${files[0].fileName}" থেকে লেখা ও সূত্র পড়া হচ্ছে...`
        : `${files.length}টি ফাইল (PDF/ছবি) একসাথে বিশ্লেষণ করে নোট তৈরি হচ্ছে...`
    );
    return extractBatchWithAI({ files: batches[0], subjectName });
  }

  const results: ExtractedNoteResult[] = [];
  for (let i = 0; i < batches.length; i++) {
    onProgress?.(
      `ধাপ ${i + 1}/${batches.length}: ${batches[i].length}টি ফাইল বিশ্লেষণ হচ্ছে...`
    );
    const res = await extractBatchWithAI({
      files: batches[i],
      subjectName,
      batchLabel: `Part ${i + 1} of ${batches.length}`,
    });
    results.push(res);
  }

  const mergedKeyPoints = Array.from(
    new Set(results.flatMap((r) => r.keyPoints))
  ).slice(0, 8);
  const mergedTags = Array.from(
    new Set(results.flatMap((r) => r.tags))
  ).slice(0, 6);
  const mergedContent = results
    .map((r, idx) =>
      results.length > 1
        ? `### অংশ ${idx + 1}: ${r.title}\n\n${r.content}`
        : r.content
    )
    .filter(Boolean)
    .join("\n\n---\n\n");

  return {
    title: results[0]?.title || "সংযুক্ত ফাইল নোট",
    chapter: results[0]?.chapter || "সাধারণ অধ্যায়",
    content: mergedContent,
    keyPoints: mergedKeyPoints,
    tags: mergedTags,
  };
}

export async function extractNoteFromImageWithAI(params: {
  base64Data: string;
  mimeType: string;
  subjectName: string;
}): Promise<ExtractedNoteResult> {
  return extractNoteFromFilesWithAI({
    files: [
      {
        base64Data: params.base64Data,
        mimeType: params.mimeType,
        fileName: "scanned-image",
      },
    ],
    subjectName: params.subjectName,
  });
}

export async function polishNoteWithAI(params: {
  subjectName: string;
  title: string;
  content: string;
}): Promise<{ keyPoints: string[]; tags: string[]; polishedContent: string }> {
  const prompt = `You are Rafee's HSC 2027 Science (Bangla Version) Second Brain AI organizer.
Subject: ${params.subjectName}
Title: ${params.title}
Raw Note:
${params.content}

Clean up and structure this note cleanly for HSC board exam revision (do NOT remove any facts, formulas, or details — only improve clarity, formatting, and organization in Bangla), and extract the 3-5 most exam-important keyPoints and 2-4 concise Bangla tags.

Return ONLY valid JSON:
{
  "polishedContent": "...",
  "keyPoints": ["..."],
  "tags": ["..."]
}`;

  const response = await ai.models.generateContent({
    model: AI_MODEL,
    contents: prompt,
    config: {
      responseMimeType: "application/json",
      temperature: 0.3,
    },
  });

  const parsed = parseJsonSafe<{
    polishedContent: string;
    keyPoints: string[];
    tags: string[];
  }>(response.text ?? "{}");

  return {
    polishedContent: parsed.polishedContent || params.content,
    keyPoints: Array.isArray(parsed.keyPoints) ? parsed.keyPoints.slice(0, 6) : [],
    tags: Array.isArray(parsed.tags) ? parsed.tags.slice(0, 5) : [],
  };
}

export async function generateFlashcardsWithAI(params: {
  subjectName: string;
  notes: NoteInput[];
  count: number;
}): Promise<
  Array<{ cardType: "gyanmulok" | "onudhabon" | "formula"; front: string; back: string }>
> {
  const notesText = params.notes
    .map((n) => `[${n.chapter}] ${n.title}\n${n.content.slice(0, 2500)}`)
    .join("\n\n");

  const prompt = `Generate EXACTLY ${params.count} high-yield HSC 2027 Science Bangla Version revision flashcards strictly from Rafee's notes below.
Subject: ${params.subjectName}
Mix these 3 card types:
- "gyanmulok" (১ নম্বরের জ্ঞানমূলক প্রশ্ন ও সংক্ষিপ্ত উত্তর)
- "onudhabon" (২ নম্বরের অনুধাবনমূলক প্রশ্ন ও ২-৩ বাক্যের স্পষ্ট উত্তর)
- "formula" (গুরুত্বপূর্ণ সূত্র, শর্ত বা সমীকরণ)

Return ONLY valid JSON:
{
  "cards": [
    { "cardType": "gyanmulok", "front": "প্রশ্ন", "back": "উত্তর" }
  ]
}

NOTES:
${notesText}`;

  const response = await ai.models.generateContent({
    model: AI_MODEL,
    contents: prompt,
    config: {
      responseMimeType: "application/json",
      temperature: 0.4,
    },
  });

  const parsed = parseJsonSafe<{
    cards: Array<{ cardType: string; front: string; back: string }>;
  }>(response.text ?? "{}");

  return (parsed.cards ?? []).map((c) => ({
    cardType:
      c.cardType === "onudhabon" || c.cardType === "formula"
        ? c.cardType
        : "gyanmulok",
    front: String(c.front ?? ""),
    back: String(c.back ?? ""),
  }));
}

export async function createTutorStream(params: {
  history: Array<{ role: "user" | "assistant"; content: string }>;
  userMessage: string;
  notes: NoteInput[];
  subjectName?: string;
}) {
  const notesContext =
    params.notes.length > 0
      ? params.notes
          .map(
            (n) =>
              `[নোট #${n.id} | ${n.subjectNameBn ?? params.subjectName ?? "সাধারণ"} | ${n.chapter}] ${n.title}\n${n.content.slice(0, 2200)}`
          )
          .join("\n\n")
      : "এখনও কোনো নোট নির্বাচিত হয়নি — তবে সাধারণ HSC 2027 বিজ্ঞান সিলেবাস অনুসারে সাহায্য করো।";

  const systemInstruction = `তুমি রাফির (Rafee) ব্যক্তিগত "Second Brain AI" টিউটর। রাফি বাংলাদেশের ২০২৭ সালের HSC বিজ্ঞান বিভাগের (বাংলা ভার্সন) একজন পরীক্ষার্থী।

তোমার কাজের ধরন:
১. সবসময় প্রমিত, স্পষ্ট ও সহজবোধ্য বাংলায় উত্তর দাও (তবে রাফি ইংরেজি ১ম/২য় পত্র বা ইংরেজিতে প্রশ্ন করলে ইংরেজিতে উত্তর দাও)।
২. রাফির সংরক্ষিত নোটগুলোকে সর্বোচ্চ অগ্রাধিকার দাও। কোনো নোট থেকে তথ্য নিলে উত্তরে [নোট #ID] উল্লেখ করো।
৩. পদার্থবিজ্ঞান, রসায়ন, উচ্চতর গণিত, জীববিজ্ঞান ও ICT-এর সূত্র, একক, গাণিতিক ধাপ এবং বোর্ড পরীক্ষার কৌশল পরিষ্কারভাবে বুলেট পয়েন্ট ও ধাপ আকারে দেখাও।
৪. রাফি চাইলে সাথে সাথে কুইজ, ২ নম্বরের অনুধাবনমূলক বা ৪ নম্বরের উচ্চতর দক্ষতার ব্যাখ্যা, অথবা মনে রাখার ছন্দ/টেকনিক তৈরি করে দাও।
৫. উত্তর অযথা দীর্ঘ না করে পরীক্ষামুখী, গোছানো ও নির্ভুল রাখো।

রাফির প্রাসঙ্গিক সংরক্ষিত নোটসমূহ:
${notesContext}`;

  const contents = [
    ...params.history.slice(-10).map((m) => ({
      role: m.role === "assistant" ? ("model" as const) : ("user" as const),
      parts: [{ text: m.content }],
    })),
    {
      role: "user" as const,
      parts: [{ text: params.userMessage }],
    },
  ];

  return ai.models.generateContentStream({
    model: AI_MODEL,
    contents,
    config: {
      systemInstruction,
      temperature: 0.45,
    },
  });
}
