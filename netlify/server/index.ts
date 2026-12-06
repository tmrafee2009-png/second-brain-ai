import type { Config } from "@netlify/server";
import { Hono, type Context } from "hono";
import { and, asc, desc, eq, inArray } from "drizzle-orm";
import { db } from "../../db/index.js";
import {
  subjects,
  notes,
  exams,
  examQuestions,
  flashcards,
  chatMessages,
  studySettings,
  type ExamDifficulty,
  type PresentationMode,
  type VisualSpec,
} from "../../db/schema.js";
import { ensureSeeded } from "./seed.js";
import {
  createTutorStream,
  extractNoteFromFilesWithAI,
  generateExamWithAI,
  generateFlashcardsWithAI,
  gradeExamWithAI,
  polishNoteWithAI,
  synthesizeCombinedNoteWithAI,
  type ExtractableFileInput,
  type ExtractedNotePayload,
} from "./ai.js";
import { validateVisualSpec } from "./questionValidator.js";

const app = new Hono();

// Ensure HSC subjects & initial workspace data are seeded before handling requests
app.use("/api/*", async (_c, next) => {
  await ensureSeeded();
  await next();
});

// Helper to create an SSE Response so headers flush immediately (well under Netlify Server's 20s header timeout)
function sseResponse(
  worker: (send: (event: string, data: unknown) => void) => Promise<void>
): Response {
  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const send = (event: string, data: unknown) => {
        controller.enqueue(
          encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`)
        );
      };
      try {
        await worker(send);
      } catch (err) {
        console.error("SSE worker error:", err);
        send("error", {
          message:
            err instanceof Error
              ? err.message
              : "অপ্রত্যাশিত ত্রুটি ঘটেছে। আবার চেষ্টা করো।",
        });
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
    },
  });
}

// ============================================================
// BOOTSTRAP & SETTINGS
// ============================================================

app.get("/api/bootstrap", async (c) => {
  const [allSubjects, allNotes, allExams, allCards, allQuestions, settingsRows] =
    await Promise.all([
      db.select().from(subjects).orderBy(asc(subjects.sortOrder)),
      db.select().from(notes).orderBy(desc(notes.isPinned), desc(notes.updatedAt)),
      db.select().from(exams).orderBy(desc(exams.createdAt)),
      db.select().from(flashcards).orderBy(desc(flashcards.createdAt)),
      db.select().from(examQuestions),
      db.select().from(studySettings).limit(1),
    ]);

  const settings = settingsRows[0] ?? {
    id: 1,
    studentName: "Rafee",
    hscYear: 2027,
    groupName: "Science",
    targetExamDate: "2027-04-01",
    dailyGoalQuestions: 20,
  };

  // Compute per-subject stats
  const noteCounts = new Map<number, number>();
  for (const n of allNotes) {
    noteCounts.set(n.subjectId, (noteCounts.get(n.subjectId) ?? 0) + 1);
  }

  const cardCounts = new Map<number, { total: number; mastered: number }>();
  for (const card of allCards) {
    const cur = cardCounts.get(card.subjectId) ?? { total: 0, mastered: 0 };
    cur.total += 1;
    if (card.masteryLevel === "mastered") cur.mastered += 1;
    cardCounts.set(card.subjectId, cur);
  }

  const subjectExamStats = new Map<
    number,
    { count: number; totalObtained: number; totalPossible: number }
  >();
  for (const ex of allExams) {
    if (ex.status === "completed" && ex.subjectId && ex.obtainedMarks !== null) {
      const cur = subjectExamStats.get(ex.subjectId) ?? {
        count: 0,
        totalObtained: 0,
        totalPossible: 0,
      };
      cur.count += 1;
      cur.totalObtained += ex.obtainedMarks;
      cur.totalPossible += ex.totalMarks;
      subjectExamStats.set(ex.subjectId, cur);
    }
  }

  // Weak topics from completed exam questions where earnedMarks < 70%
  const examById = new Map(allExams.map((e) => [e.id, e]));
  const subjectById = new Map(allSubjects.map((s) => [s.id, s]));
  const topicMap = new Map<
    string,
    { topic: string; subjectNameBn: string; subjectId: number | null; misses: number }
  >();

  for (const q of allQuestions) {
    const ex = examById.get(q.examId);
    if (!ex || ex.status !== "completed" || q.earnedMarks === null) continue;
    const ratio = q.marks > 0 ? q.earnedMarks / q.marks : 1;
    if (ratio < 0.7 && q.topic) {
      const key = `${ex.subjectId ?? 0}::${q.topic}`;
      const sub = ex.subjectId ? subjectById.get(ex.subjectId) : undefined;
      const existing = topicMap.get(key) ?? {
        topic: q.topic,
        subjectNameBn: sub?.nameBn ?? "সমন্বিত",
        subjectId: ex.subjectId ?? null,
        misses: 0,
      };
      existing.misses += 1;
      topicMap.set(key, existing);
    }
  }

  const weakTopics = Array.from(topicMap.values())
    .sort((a, b) => b.misses - a.misses)
    .slice(0, 6);

  const completedExams = allExams.filter(
    (e) => e.status === "completed" && e.obtainedMarks !== null
  );
  const totalObtained = completedExams.reduce(
    (acc, e) => acc + (e.obtainedMarks ?? 0),
    0
  );
  const totalPossible = completedExams.reduce((acc, e) => acc + e.totalMarks, 0);
  const avgScorePercent =
    totalPossible > 0 ? Math.round((totalObtained / totalPossible) * 1000) / 10 : null;

  const subjectsWithStats = allSubjects.map((s) => {
    const exStat = subjectExamStats.get(s.id);
    const cStat = cardCounts.get(s.id) ?? { total: 0, mastered: 0 };
    return {
      ...s,
      noteCount: noteCounts.get(s.id) ?? 0,
      cardCount: cStat.total,
      masteredCards: cStat.mastered,
      examCount: exStat?.count ?? 0,
      avgPercent:
        exStat && exStat.totalPossible > 0
          ? Math.round((exStat.totalObtained / exStat.totalPossible) * 100)
          : null,
    };
  });

  return c.json({
    settings,
    subjects: subjectsWithStats,
    stats: {
      totalNotes: allNotes.length,
      totalExams: allExams.length,
      completedExams: completedExams.length,
      totalQuestionsAnswered: allQuestions.filter((q) => q.earnedMarks !== null).length,
      avgScorePercent,
      totalFlashcards: allCards.length,
      masteredFlashcards: allCards.filter((f) => f.masteryLevel === "mastered").length,
    },
    recentExams: allExams.slice(0, 6),
    weakTopics,
  });
});

app.patch("/api/settings", async (c) => {
  const body = await c.req.json();
  const existing = await db.select().from(studySettings).limit(1);
  const targetId = existing[0]?.id;

  const updates: Partial<typeof studySettings.$inferInsert> = {
    updatedAt: new Date(),
  };
  if (typeof body.studentName === "string" && body.studentName.trim()) {
    updates.studentName = body.studentName.trim();
  }
  if (typeof body.targetExamDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(body.targetExamDate)) {
    updates.targetExamDate = body.targetExamDate;
  }
  if (typeof body.dailyGoalQuestions === "number" && body.dailyGoalQuestions >= 5) {
    updates.dailyGoalQuestions = Math.min(200, Math.round(body.dailyGoalQuestions));
  }

  if (targetId) {
    const [updated] = await db
      .update(studySettings)
      .set(updates)
      .where(eq(studySettings.id, targetId))
      .returning();
    return c.json(updated);
  }
  const [created] = await db.insert(studySettings).values(updates).returning();
  return c.json(created);
});

// ============================================================
// NOTES (KNOWLEDGE VAULT)
// ============================================================

app.get("/api/notes", async (c) => {
  const subjectIdParam = c.req.query("subjectId");
  const search = (c.req.query("search") ?? "").trim().toLowerCase();
  const tag = (c.req.query("tag") ?? "").trim();

  const rows = subjectIdParam
    ? await db
        .select()
        .from(notes)
        .where(eq(notes.subjectId, Number(subjectIdParam)))
        .orderBy(desc(notes.isPinned), desc(notes.updatedAt))
    : await db
        .select()
        .from(notes)
        .orderBy(desc(notes.isPinned), desc(notes.updatedAt));

  const filtered = rows.filter((n) => {
    if (tag && !(n.tags ?? []).includes(tag)) return false;
    if (search) {
      const hay = `${n.title} ${n.chapter} ${n.content} ${(n.keyPoints ?? []).join(" ")} ${(n.tags ?? []).join(" ")}`.toLowerCase();
      return hay.includes(search);
    }
    return true;
  });

  return c.json(filtered);
});

app.post("/api/notes", async (c) => {
  const body = await c.req.json();
  const subjectId = Number(body.subjectId);
  const title = String(body.title ?? "").trim();
  const chapter = String(body.chapter ?? "সাধারণ অধ্যায়").trim() || "সাধারণ অধ্যায়";
  const content = String(body.content ?? "").trim();

  if (!subjectId || !title || !content) {
    return c.json({ error: "বিষয়, শিরোনাম এবং নোটের তথ্য দেওয়া আবশ্যক।" }, 400);
  }

  const keyPoints = Array.isArray(body.keyPoints)
    ? body.keyPoints.map(String).filter(Boolean)
    : [];
  const tags = Array.isArray(body.tags)
    ? body.tags.map(String).filter(Boolean)
    : [];
  const uncertainties = Array.isArray(body.uncertainties)
    ? body.uncertainties.map(String).filter(Boolean)
    : [];
  const visuals: VisualSpec[] = Array.isArray(body.visuals)
    ? body.visuals
        .map((v: unknown) => validateVisualSpec(v))
        .filter((r: ReturnType<typeof validateVisualSpec>) => r.valid && r.sanitized)
        .map((r: ReturnType<typeof validateVisualSpec>) => r.sanitized!)
    : [];
  const sourceType =
    body.sourceType === "image" ||
    body.sourceType === "pdf" ||
    body.sourceType === "mistake_review"
      ? body.sourceType
      : "text";

  const [created] = await db
    .insert(notes)
    .values({
      subjectId,
      chapter,
      title,
      content,
      keyPoints,
      tags,
      visuals,
      uncertainties,
      sourceType,
      isPinned: Boolean(body.isPinned),
    })
    .returning();

  return c.json(created, 201);
});

app.patch("/api/notes/:id", async (c) => {
  const id = Number(c.req.param("id"));
  const body = await c.req.json();

  const updates: Partial<typeof notes.$inferInsert> = {
    updatedAt: new Date(),
  };
  if (body.subjectId !== undefined) updates.subjectId = Number(body.subjectId);
  if (body.chapter !== undefined) updates.chapter = String(body.chapter).trim();
  if (body.title !== undefined) updates.title = String(body.title).trim();
  if (body.content !== undefined) updates.content = String(body.content).trim();
  if (Array.isArray(body.keyPoints)) updates.keyPoints = body.keyPoints.map(String).filter(Boolean);
  if (Array.isArray(body.tags)) updates.tags = body.tags.map(String).filter(Boolean);
  if (Array.isArray(body.uncertainties)) {
    updates.uncertainties = body.uncertainties.map(String).filter(Boolean);
  }
  if (Array.isArray(body.visuals)) {
    updates.visuals = body.visuals
      .map((v: unknown) => validateVisualSpec(v))
      .filter((r: ReturnType<typeof validateVisualSpec>) => r.valid && r.sanitized)
      .map((r: ReturnType<typeof validateVisualSpec>) => r.sanitized!);
  }
  if (typeof body.isPinned === "boolean") updates.isPinned = body.isPinned;

  const [updated] = await db
    .update(notes)
    .set(updates)
    .where(eq(notes.id, id))
    .returning();

  if (!updated) return c.json({ error: "নোট পাওয়া যায়নি।" }, 404);
  return c.json(updated);
});

app.delete("/api/notes/:id", async (c) => {
  const id = Number(c.req.param("id"));
  await db.delete(notes).where(eq(notes.id, id));
  return c.json({ ok: true });
});

function normalizeExtractableFiles(body: Record<string, unknown>): ExtractableFileInput[] {
  const rawList: Array<Record<string, unknown>> = Array.isArray(body.files)
    ? body.files.filter((item): item is Record<string, unknown> => Boolean(item && typeof item === "object"))
    : body.base64Data
      ? [body]
      : [];

  const normalized: ExtractableFileInput[] = [];
  for (const item of rawList) {
    const rawBase64 = String(item.base64Data ?? "");
    const dataUrlMimeMatch = rawBase64.match(/^data:([^;]+);base64,/i);
    const base64Data = rawBase64.replace(/^data:[^;]+;base64,/i, "").trim();
    if (!base64Data) continue;

    const fileName = typeof item.fileName === "string" ? item.fileName.trim() : undefined;
    let mimeType = String(item.mimeType ?? dataUrlMimeMatch?.[1] ?? "").trim().toLowerCase();
    if ((!mimeType || mimeType === "application/octet-stream") && fileName?.toLowerCase().endsWith(".pdf")) {
      mimeType = "application/pdf";
    }
    if (!mimeType) mimeType = "image/jpeg";

    if (!mimeType.startsWith("image/") && mimeType !== "application/pdf") {
      throw new Error("শুধুমাত্র ছবি (JPG, PNG, WebP) অথবা PDF ফাইল আপলোড করা যাবে।");
    }

    normalized.push({ base64Data, mimeType, fileName });
  }
  return normalized;
}

async function handleExtractFilesRequest(c: Context) {
  const body = (await c.req.json()) as Record<string, unknown>;
  const subjectName = String(body.subjectName ?? "HSC বিজ্ঞান");

  let files: ExtractableFileInput[];
  try {
    files = normalizeExtractableFiles(body);
  } catch (err) {
    return c.json(
      { error: err instanceof Error ? err.message : "ফাইল ফরম্যাট সঠিক নয়।" },
      400
    );
  }

  if (files.length === 0) {
    return c.json({ error: "কোনো ছবি বা PDF আপলোড করা হয়নি।" }, 400);
  }

  const totalBase64Chars = files.reduce((sum, f) => sum + f.base64Data.length, 0);
  if (totalBase64Chars > 5.8 * 1024 * 1024) {
    return c.json(
      { error: "ফাইলগুলোর মোট সাইজ বেশি হয়ে গেছে। কম ফাইল বা ছোট PDF দিয়ে চেষ্টা করো।" },
      413
    );
  }

  const pdfCount = files.filter((f) => f.mimeType === "application/pdf").length;
  const imageCount = files.length - pdfCount;
  const statusMsg =
    pdfCount > 0 && imageCount > 0
      ? `${imageCount}টি ছবি ও ${pdfCount}টি PDF থেকে লেখা ও সূত্র পড়া হচ্ছে...`
      : pdfCount > 0
        ? `${pdfCount}টি PDF ডকুমেন্ট থেকে লেখা ও সূত্র পড়া হচ্ছে...`
        : imageCount > 1
          ? `${imageCount}টি ছবি থেকে লেখা ও সূত্র পড়া হচ্ছে...`
          : "ছবি থেকে লেখা ও সূত্র পড়া হচ্ছে...";

  return sseResponse(async (send) => {
    send("status", { message: statusMsg });
    const extracted = await extractNoteFromFilesWithAI({
      files,
      subjectName,
    });
    send("done", extracted);
  });
}

app.post("/api/notes/extract-files", handleExtractFilesRequest);
app.post("/api/notes/extract-image", handleExtractFilesRequest);

app.post("/api/notes/synthesize", async (c) => {
  const body = await c.req.json();
  const subjectName = String(body.subjectName ?? "HSC বিজ্ঞান");
  const parts: ExtractedNotePayload[] = Array.isArray(body.parts) ? body.parts : [];
  if (parts.length === 0) {
    return c.json({ error: "সমন্বয় করার মতো কোনো নোট অংশ নেই।" }, 400);
  }
  return sseResponse(async (send) => {
    send("status", { message: "সব পৃষ্ঠার তথ্য একত্রিত ও ডুপ্লিকেট বাদ দেওয়া হচ্ছে..." });
    const merged = await synthesizeCombinedNoteWithAI({ subjectName, parts });
    send("done", merged);
  });
});

app.post("/api/notes/polish", async (c) => {
  const body = await c.req.json();
  const title = String(body.title ?? "").trim();
  const content = String(body.content ?? "").trim();
  const subjectName = String(body.subjectName ?? "HSC বিজ্ঞান");

  if (!content) return c.json({ error: "নোটের লেখা খালি।" }, 400);

  return sseResponse(async (send) => {
    send("status", { message: "AI তোমার নোট গুছিয়ে মূল পয়েন্ট বের করছে..." });
    const result = await polishNoteWithAI({ subjectName, title, content });
    send("done", result);
  });
});

// ============================================================
// EXAMS & AI GRADING
// ============================================================

app.get("/api/exams", async (c) => {
  const allExams = await db.select().from(exams).orderBy(desc(exams.createdAt));
  return c.json(allExams);
});

app.get("/api/exams/:id", async (c) => {
  const id = Number(c.req.param("id"));
  const [exam] = await db.select().from(exams).where(eq(exams.id, id));
  if (!exam) return c.json({ error: "পরীক্ষা পাওয়া যায়নি।" }, 404);

  const questions = await db
    .select()
    .from(examQuestions)
    .where(eq(examQuestions.examId, id))
    .orderBy(asc(examQuestions.questionNumber));

  return c.json({ exam, questions });
});

app.delete("/api/exams/:id", async (c) => {
  const id = Number(c.req.param("id"));
  await db.delete(exams).where(eq(exams.id, id));
  return c.json({ ok: true });
});

app.post("/api/exams/generate", async (c) => {
  const body = await c.req.json();
  const subjectId = body.subjectId ? Number(body.subjectId) : null;
  const noteIds: number[] = Array.isArray(body.noteIds)
    ? body.noteIds.map(Number).filter((n: number) => Number.isFinite(n) && n > 0)
    : [];
  const examType: "mcq" | "cq" | "combined" =
    body.examType === "cq" || body.examType === "combined" ? body.examType : "mcq";
  const ALLOWED_DIFFICULTIES = new Set<ExamDifficulty>([
    "standard",
    "advanced",
    "buet",
    "medical",
    "board",
    "admission",
    "revision",
  ]);
  const difficulty: ExamDifficulty = ALLOWED_DIFFICULTIES.has(body.difficulty)
    ? body.difficulty
    : "standard";
  const presentationMode: PresentationMode =
    body.presentationMode === "text_only" || body.presentationMode === "visual_priority"
      ? body.presentationMode
      : "auto";
  const language: "bn" | "en" = body.language === "en" ? "en" : "bn";
  const mcqCount = Math.min(25, Math.max(0, Number(body.mcqCount ?? (examType === "cq" ? 0 : 10))));
  const cqCount = Math.min(4, Math.max(0, Number(body.cqCount ?? (examType === "mcq" ? 0 : 2))));
  const customFocus = typeof body.customFocus === "string" ? body.customFocus.trim() : undefined;

  return sseResponse(async (send) => {
    send("status", { message: "তোমার সেকেন্ড ব্রেইন থেকে নোট সংগ্রহ করা হচ্ছে..." });

    const allSubjects = await db.select().from(subjects);
    const subjectById = new Map(allSubjects.map((s) => [s.id, s]));

    let selectedNotes =
      noteIds.length > 0
        ? await db.select().from(notes).where(inArray(notes.id, noteIds))
        : subjectId
          ? await db.select().from(notes).where(eq(notes.subjectId, subjectId))
          : await db.select().from(notes).orderBy(desc(notes.updatedAt)).limit(8);

    if (selectedNotes.length === 0) {
      send("error", {
        message:
          "এই বিষয়ে এখনো কোনো নোট সংরক্ষিত নেই। আগে 'তথ্য ভাণ্ডার'-এ অন্তত একটি নোট যোগ করো!",
      });
      return;
    }

    const effectiveSubjectId = subjectId ?? selectedNotes[0].subjectId;
    const subjectObj = subjectById.get(effectiveSubjectId);
    const subjectName = subjectObj
      ? language === "en"
        ? subjectObj.nameEn
        : subjectObj.nameBn
      : "HSC বিজ্ঞান";

    send("status", {
      message: `${selectedNotes.length}টি নোট বিশ্লেষণ করে প্রশ্ন তৈরি ও যাচাই শুরু হচ্ছে...`,
    });

    const generated = await generateExamWithAI({
      subjectName,
      notes: selectedNotes.map((n) => ({
        id: n.id,
        title: n.title,
        chapter: n.chapter,
        content: n.content,
        keyPoints: n.keyPoints ?? [],
        subjectNameBn: subjectById.get(n.subjectId)?.nameBn,
      })),
      examType,
      mcqCount,
      cqCount,
      difficulty,
      presentationMode,
      language,
      customFocus,
      onStatus: (msg) => send("status", { message: msg }),
    });

    send("status", { message: "যাচাইকৃত প্রশ্নপত্র সংরক্ষণ করা হচ্ছে..." });

    const totalMarks = generated.questions.reduce((acc, q) => acc + q.marks, 0);
    const defaultDuration =
      Number(body.durationMinutes) ||
      Math.max(10, mcqCount * 1 + cqCount * 22);

    const [createdExam] = await db
      .insert(exams)
      .values({
        title: generated.title,
        subjectId: effectiveSubjectId,
        examType,
        difficulty,
        presentationMode,
        language,
        durationMinutes: defaultDuration,
        totalMarks,
        status: "in_progress",
        sourceNoteIds: selectedNotes.map((n) => n.id),
      })
      .returning();

    const insertedQuestions = await db
      .insert(examQuestions)
      .values(
        generated.questions.map((q, idx) => ({
          examId: createdExam.id,
          questionNumber: idx + 1,
          questionType: q.questionType,
          prompt: q.prompt,
          options: q.options ?? null,
          correctOptionIndex: q.correctOptionIndex ?? null,
          cqParts: q.cqParts ?? null,
          explanation: q.explanation,
          explanationDetails: q.explanationDetails ?? null,
          presentationFormat: q.presentationFormat,
          visualSpec: q.visualSpec ?? null,
          verificationStatus: q.verificationStatus,
          verificationMeta: q.verificationMeta ?? null,
          topic: q.topic,
          marks: q.marks,
        }))
      )
      .returning();

    send("done", { exam: createdExam, questions: insertedQuestions });
  });
});

app.patch("/api/exams/:id/save-progress", async (c) => {
  const examId = Number(c.req.param("id"));
  const body = await c.req.json();
  const answers: Array<{
    questionId: number;
    userOptionIndex?: number | null;
    userCqAnswers?: Record<string, string> | null;
  }> = Array.isArray(body.answers) ? body.answers : [];

  for (const ans of answers) {
    const updates: Partial<typeof examQuestions.$inferInsert> = {};
    if (ans.userOptionIndex !== undefined) updates.userOptionIndex = ans.userOptionIndex;
    if (ans.userCqAnswers !== undefined) updates.userCqAnswers = ans.userCqAnswers;
    if (Object.keys(updates).length > 0) {
      await db
        .update(examQuestions)
        .set(updates)
        .where(
          and(
            eq(examQuestions.id, Number(ans.questionId)),
            eq(examQuestions.examId, examId)
          )
        );
    }
  }

  return c.json({ ok: true });
});

app.post("/api/exams/:id/submit", async (c) => {
  const examId = Number(c.req.param("id"));
  const body = await c.req.json();
  const answers: Array<{
    questionId: number;
    userOptionIndex?: number | null;
    userCqAnswers?: Record<string, string> | null;
  }> = Array.isArray(body.answers) ? body.answers : [];

  return sseResponse(async (send) => {
    send("status", { message: "তোমার উত্তরপত্র জমা নেওয়া হচ্ছে..." });

    const [exam] = await db.select().from(exams).where(eq(exams.id, examId));
    if (!exam) {
      send("error", { message: "পরীক্ষা পাওয়া যায়নি।" });
      return;
    }

    const questions = await db
      .select()
      .from(examQuestions)
      .where(eq(examQuestions.examId, examId))
      .orderBy(asc(examQuestions.questionNumber));

    const answerMap = new Map(answers.map((a) => [Number(a.questionId), a]));

    let mcqTotal = 0;
    let mcqCorrect = 0;
    const wrongTopics: string[] = [];

    const cqSubmissions: Array<{
      questionId: number;
      prompt: string;
      cqParts: NonNullable<(typeof questions)[number]["cqParts"]>;
      userAnswers: Record<string, string>;
    }> = [];

    // Grade MCQs immediately and prepare CQ batch
    for (const q of questions) {
      const submitted = answerMap.get(q.id);
      if (q.questionType === "mcq") {
        mcqTotal += 1;
        const chosen =
          submitted?.userOptionIndex !== undefined
            ? submitted.userOptionIndex
            : q.userOptionIndex;
        const isCorrect =
          chosen !== null &&
          chosen !== undefined &&
          chosen === q.correctOptionIndex;
        const earned = isCorrect ? q.marks : 0;
        if (isCorrect) mcqCorrect += 1;
        else if (q.topic) wrongTopics.push(q.topic);

        await db
          .update(examQuestions)
          .set({
            userOptionIndex: chosen ?? null,
            earnedMarks: earned,
            aiFeedback: isCorrect
              ? "সঠিক উত্তর!"
              : "ভুল হয়েছে — নিচের ব্যাখ্যাটি মনোযোগ দিয়ে দেখো।",
          })
          .where(eq(examQuestions.id, q.id));
      } else {
        const cqAns =
          submitted?.userCqAnswers !== undefined
            ? submitted.userCqAnswers ?? {}
            : q.userCqAnswers ?? {};
        await db
          .update(examQuestions)
          .set({ userCqAnswers: cqAns })
          .where(eq(examQuestions.id, q.id));

        cqSubmissions.push({
          questionId: q.id,
          prompt: q.prompt,
          cqParts: q.cqParts ?? [],
          userAnswers: cqAns,
        });
      }
    }

    const subRows = exam.subjectId
      ? await db.select().from(subjects).where(eq(subjects.id, exam.subjectId))
      : [];
    const subjectName = subRows[0]?.nameBn ?? "HSC বিজ্ঞান";

    let overallSummary = "";

    if (cqSubmissions.length > 0 || mcqTotal > 0) {
      send("status", {
        message:
          cqSubmissions.length > 0
            ? "AI পরীক্ষক তোমার সৃজনশীল (ক, খ, গ, ঘ) খাতা মূল্যায়ন করছে..."
            : "ফলাফল ও দুর্বল অধ্যায় বিশ্লেষণ করা হচ্ছে...",
      });

      const graded = await gradeExamWithAI({
        subjectName,
        language: exam.language === "en" ? "en" : "bn",
        mcqSummary: { total: mcqTotal, correct: mcqCorrect, wrongTopics },
        cqSubmissions,
      });

      overallSummary = graded.overallSummary;

      for (const cg of graded.cqGrades) {
        const qObj = questions.find((q) => q.id === Number(cg.questionId));
        const maxM = qObj?.marks ?? 10;
        const clampedMarks = Math.max(0, Math.min(maxM, Number(cg.earnedMarks) || 0));
        await db
          .update(examQuestions)
          .set({
            earnedMarks: clampedMarks,
            aiFeedback: cg.aiFeedback,
            cqPartScores: cg.cqPartScores,
          })
          .where(eq(examQuestions.id, Number(cg.questionId)));
      }
    }

    const updatedQuestions = await db
      .select()
      .from(examQuestions)
      .where(eq(examQuestions.examId, examId))
      .orderBy(asc(examQuestions.questionNumber));

    const totalObtained =
      Math.round(
        updatedQuestions.reduce((acc, q) => acc + (q.earnedMarks ?? 0), 0) * 10
      ) / 10;

    const [updatedExam] = await db
      .update(exams)
      .set({
        status: "completed",
        obtainedMarks: totalObtained,
        aiSummary: overallSummary,
        completedAt: new Date(),
      })
      .where(eq(exams.id, examId))
      .returning();

    send("done", { exam: updatedExam, questions: updatedQuestions });
  });
});

// ============================================================
// FLASHCARDS (দ্রুত রিভিশন)
// ============================================================

app.get("/api/flashcards", async (c) => {
  const subjectId = c.req.query("subjectId");
  const rows = subjectId
    ? await db
        .select()
        .from(flashcards)
        .where(eq(flashcards.subjectId, Number(subjectId)))
        .orderBy(desc(flashcards.createdAt))
    : await db.select().from(flashcards).orderBy(desc(flashcards.createdAt));

  return c.json(rows);
});

app.post("/api/flashcards", async (c) => {
  const body = await c.req.json();
  const subjectId = Number(body.subjectId);
  const front = String(body.front ?? "").trim();
  const back = String(body.back ?? "").trim();
  if (!subjectId || !front || !back) {
    return c.json({ error: "প্রশ্ন ও উত্তর দুটিই লিখতে হবে।" }, 400);
  }
  const [created] = await db
    .insert(flashcards)
    .values({
      subjectId,
      noteId: body.noteId ? Number(body.noteId) : null,
      cardType:
        body.cardType === "onudhabon" || body.cardType === "formula"
          ? body.cardType
          : "gyanmulok",
      front,
      back,
    })
    .returning();
  return c.json(created, 201);
});

app.post("/api/flashcards/generate", async (c) => {
  const body = await c.req.json();
  const subjectId = Number(body.subjectId);
  const noteIds: number[] = Array.isArray(body.noteIds)
    ? body.noteIds.map(Number).filter(Boolean)
    : [];
  const countNum = Math.min(12, Math.max(3, Number(body.count ?? 6)));

  return sseResponse(async (send) => {
    send("status", { message: "নোট থেকে জ্ঞানমূলক ও সূত্র কার্ড তৈরি হচ্ছে..." });

    const selectedNotes =
      noteIds.length > 0
        ? await db.select().from(notes).where(inArray(notes.id, noteIds))
        : subjectId
          ? await db.select().from(notes).where(eq(notes.subjectId, subjectId))
          : await db.select().from(notes).limit(6);

    if (selectedNotes.length === 0) {
      send("error", { message: "ফ্ল্যাশকার্ড তৈরির জন্য কোনো নোট পাওয়া যায়নি।" });
      return;
    }

    const effectiveSubId = subjectId || selectedNotes[0].subjectId;
    const [sub] = await db
      .select()
      .from(subjects)
      .where(eq(subjects.id, effectiveSubId));

    const generated = await generateFlashcardsWithAI({
      subjectName: sub?.nameBn ?? "HSC বিজ্ঞান",
      notes: selectedNotes.map((n) => ({
        id: n.id,
        title: n.title,
        chapter: n.chapter,
        content: n.content,
        keyPoints: n.keyPoints ?? [],
      })),
      count: countNum,
    });

    const inserted = await db
      .insert(flashcards)
      .values(
        generated.map((card) => ({
          subjectId: effectiveSubId,
          noteId: selectedNotes.length === 1 ? selectedNotes[0].id : null,
          cardType: card.cardType,
          front: card.front,
          back: card.back,
        }))
      )
      .returning();

    send("done", { cards: inserted });
  });
});

app.patch("/api/flashcards/:id", async (c) => {
  const id = Number(c.req.param("id"));
  const body = await c.req.json();
  const [existing] = await db.select().from(flashcards).where(eq(flashcards.id, id));
  if (!existing) return c.json({ error: "কার্ড পাওয়া যায়নি।" }, 404);

  const masteryLevel =
    body.masteryLevel === "mastered" ||
    body.masteryLevel === "learning" ||
    body.masteryLevel === "new"
      ? body.masteryLevel
      : existing.masteryLevel;

  const [updated] = await db
    .update(flashcards)
    .set({
      masteryLevel,
      reviewCount: existing.reviewCount + 1,
      lastReviewedAt: new Date(),
    })
    .where(eq(flashcards.id, id))
    .returning();

  return c.json(updated);
});

app.delete("/api/flashcards/:id", async (c) => {
  const id = Number(c.req.param("id"));
  await db.delete(flashcards).where(eq(flashcards.id, id));
  return c.json({ ok: true });
});

// ============================================================
// SECOND BRAIN AI TUTOR CHAT
// ============================================================

app.get("/api/chat", async (c) => {
  const sessionId = c.req.query("sessionId") || "default";
  const rows = await db
    .select()
    .from(chatMessages)
    .where(eq(chatMessages.sessionId, sessionId))
    .orderBy(asc(chatMessages.createdAt));
  return c.json(rows);
});

app.delete("/api/chat", async (c) => {
  const sessionId = c.req.query("sessionId") || "default";
  await db.delete(chatMessages).where(eq(chatMessages.sessionId, sessionId));
  return c.json({ ok: true });
});

app.post("/api/chat", async (c) => {
  const body = await c.req.json();
  const message = String(body.message ?? "").trim();
  const sessionId = String(body.sessionId ?? "default");
  const subjectId = body.subjectId ? Number(body.subjectId) : null;
  const noteIds: number[] = Array.isArray(body.noteIds)
    ? body.noteIds.map(Number).filter(Boolean)
    : [];

  if (!message) return c.json({ error: "প্রশ্ন খালি রাখা যাবে না।" }, 400);

  return sseResponse(async (send) => {
    const allSubjects = await db.select().from(subjects);
    const subjectById = new Map(allSubjects.map((s) => [s.id, s]));

    // Select context notes: explicit noteIds -> subject notes -> keyword-matched/recent notes
    let contextNotes =
      noteIds.length > 0
        ? await db.select().from(notes).where(inArray(notes.id, noteIds))
        : subjectId
          ? await db
              .select()
              .from(notes)
              .where(eq(notes.subjectId, subjectId))
              .orderBy(desc(notes.updatedAt))
              .limit(8)
          : await db.select().from(notes).orderBy(desc(notes.updatedAt)).limit(20);

    // Lightweight relevance ranking if searching across all notes
    if (noteIds.length === 0 && !subjectId && contextNotes.length > 6) {
      const tokens = message
        .toLowerCase()
        .split(/[\s,?.!।]+/)
        .filter((t) => t.length >= 2);
      contextNotes = contextNotes
        .map((n) => {
          const hay = `${n.title} ${n.chapter} ${n.content}`.toLowerCase();
          const score = tokens.reduce(
            (acc, tok) => acc + (hay.includes(tok) ? 1 : 0),
            0
          );
          return { n, score };
        })
        .sort((a, b) => b.score - a.score)
        .slice(0, 6)
        .map((x) => x.n);
    }

    const citedNoteIds = contextNotes.map((n) => n.id);

    const historyRows = await db
      .select()
      .from(chatMessages)
      .where(eq(chatMessages.sessionId, sessionId))
      .orderBy(asc(chatMessages.createdAt));

    await db.insert(chatMessages).values({
      sessionId,
      role: "user",
      content: message,
      citedNoteIds: [],
      subjectId,
    });

    send("meta", {
      citedNotes: contextNotes.map((n) => ({
        id: n.id,
        title: n.title,
        chapter: n.chapter,
        subjectNameBn: subjectById.get(n.subjectId)?.nameBn ?? "",
      })),
    });

    const stream = await createTutorStream({
      history: historyRows.map((h) => ({
        role: h.role === "assistant" ? "assistant" : "user",
        content: h.content,
      })),
      userMessage: message,
      notes: contextNotes.map((n) => ({
        id: n.id,
        title: n.title,
        chapter: n.chapter,
        content: n.content,
        keyPoints: n.keyPoints ?? [],
        subjectNameBn: subjectById.get(n.subjectId)?.nameBn,
      })),
      subjectName: subjectId ? subjectById.get(subjectId)?.nameBn : undefined,
    });

    let fullReply = "";
    for await (const chunk of stream) {
      const text = chunk.text;
      if (text) {
        fullReply += text;
        send("chunk", { text });
      }
    }

    const [savedAssistant] = await db
      .insert(chatMessages)
      .values({
        sessionId,
        role: "assistant",
        content: fullReply || "দুঃখিত, এই মুহূর্তে উত্তর তৈরি করা যায়নি।",
        citedNoteIds,
        subjectId,
      })
      .returning();

    send("done", { message: savedAssistant });
  });
});

export const config: Config = {
  path: "/api/*",
};

export default app;
