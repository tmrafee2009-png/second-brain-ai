import type {
  BootstrapData,
  ChatMessageItem,
  ExamDifficulty,
  ExamItem,
  ExamQuestionItem,
  FlashcardItem,
  NoteItem,
  PresentationMode,
  StudySettings,
  VisualSpec,
} from "./types";

async function jsonFetch<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...(init?.headers ?? {}),
    },
  });
  if (!res.ok) {
    const errBody = await res.json().catch(() => ({}));
    throw new Error(errBody.error || `Request failed (${res.status})`);
  }
  return res.json() as Promise<T>;
}

async function consumeSSE<TDone>(
  url: string,
  body: unknown,
  handlers: {
    onStatus?: (message: string) => void;
    onChunk?: (text: string) => void;
    onMeta?: (meta: unknown) => void;
  } = {}
): Promise<TDone> {
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    const errBody = await res.json().catch(() => ({}));
    throw new Error(errBody.error || `Request failed (${res.status})`);
  }

  if (!res.body) {
    throw new Error("Empty response stream");
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let donePayload: TDone | undefined;
  let streamError: string | null = null;

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    const blocks = buffer.split("\n\n");
    buffer = blocks.pop() ?? "";

    for (const block of blocks) {
      let eventName = "message";
      const dataLines: string[] = [];
      for (const line of block.split("\n")) {
        if (line.startsWith("event:")) {
          eventName = line.slice(6).trim();
        } else if (line.startsWith("data:")) {
          dataLines.push(line.slice(5).trim());
        }
      }
      if (dataLines.length === 0) continue;
      const rawData = dataLines.join("\n");
      let parsed: any;
      try {
        parsed = JSON.parse(rawData);
      } catch {
        continue;
      }

      if (eventName === "status" && parsed?.message) {
        handlers.onStatus?.(parsed.message);
      } else if (eventName === "chunk" && parsed?.text) {
        handlers.onChunk?.(parsed.text);
      } else if (eventName === "meta") {
        handlers.onMeta?.(parsed);
      } else if (eventName === "done") {
        donePayload = parsed as TDone;
      } else if (eventName === "error") {
        streamError = parsed?.message || "প্রক্রিয়ায় সমস্যা হয়েছে।";
      }
    }
  }

  if (streamError) throw new Error(streamError);
  if (donePayload === undefined) {
    throw new Error("সার্ভার থেকে সম্পূর্ণ উত্তর পাওয়া যায়নি। আবার চেষ্টা করো।");
  }
  return donePayload;
}

export const api = {
  getBootstrap: () => jsonFetch<BootstrapData>("/api/bootstrap"),

  updateSettings: (payload: Partial<StudySettings>) =>
    jsonFetch<StudySettings>("/api/settings", {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),

  getNotes: (params?: { subjectId?: number; search?: string; tag?: string }) => {
    const qs = new URLSearchParams();
    if (params?.subjectId) qs.set("subjectId", String(params.subjectId));
    if (params?.search) qs.set("search", params.search);
    if (params?.tag) qs.set("tag", params.tag);
    const query = qs.toString();
    return jsonFetch<NoteItem[]>(`/api/notes${query ? `?${query}` : ""}`);
  },

  createNote: (payload: {
    subjectId: number;
    chapter: string;
    title: string;
    content: string;
    keyPoints?: string[];
    tags?: string[];
    visuals?: VisualSpec[];
    uncertainties?: string[];
    sourceType?: "text" | "image" | "pdf" | "mistake_review";
    isPinned?: boolean;
  }) =>
    jsonFetch<NoteItem>("/api/notes", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  updateNote: (id: number, payload: Partial<NoteItem>) =>
    jsonFetch<NoteItem>(`/api/notes/${id}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),

  deleteNote: (id: number) =>
    jsonFetch<{ ok: boolean }>(`/api/notes/${id}`, { method: "DELETE" }),

  extractNoteFromFiles: (
    payload: {
      files: Array<{ base64Data: string; mimeType: string; fileName?: string }>;
      subjectName: string;
    },
    onStatus?: (msg: string) => void
  ) =>
    consumeSSE<{
      title: string;
      chapter: string;
      content: string;
      keyPoints: string[];
      tags: string[];
      uncertainties: string[];
      visuals: VisualSpec[];
    }>("/api/notes/extract-files", payload, { onStatus }),

  synthesizeNotes: (
    payload: {
      subjectName: string;
      parts: Array<{
        title: string;
        chapter: string;
        content: string;
        keyPoints: string[];
        tags: string[];
        uncertainties: string[];
        visuals: VisualSpec[];
      }>;
    },
    onStatus?: (msg: string) => void
  ) =>
    consumeSSE<{
      title: string;
      chapter: string;
      content: string;
      keyPoints: string[];
      tags: string[];
      uncertainties: string[];
      visuals: VisualSpec[];
    }>("/api/notes/synthesize", payload, { onStatus }),

  extractNoteFromImage: (
    payload: { base64Data: string; mimeType: string; subjectName: string },
    onStatus?: (msg: string) => void
  ) =>
    consumeSSE<{
      title: string;
      chapter: string;
      content: string;
      keyPoints: string[];
      tags: string[];
      uncertainties: string[];
      visuals: VisualSpec[];
    }>("/api/notes/extract-image", payload, { onStatus }),

  polishNote: (
    payload: { subjectName: string; title: string; content: string },
    onStatus?: (msg: string) => void
  ) =>
    consumeSSE<{
      polishedContent: string;
      keyPoints: string[];
      tags: string[];
      visuals?: VisualSpec[];
    }>("/api/notes/polish", payload, { onStatus }),

  getExams: () => jsonFetch<ExamItem[]>("/api/exams"),

  getExamDetail: (id: number) =>
    jsonFetch<{ exam: ExamItem; questions: ExamQuestionItem[] }>(`/api/exams/${id}`),

  deleteExam: (id: number) =>
    jsonFetch<{ ok: boolean }>(`/api/exams/${id}`, { method: "DELETE" }),

  generateExam: (
    payload: {
      subjectId?: number | null;
      noteIds?: number[];
      examType: "mcq" | "cq" | "combined";
      mcqCount: number;
      cqCount: number;
      difficulty: ExamDifficulty;
      presentationMode?: PresentationMode;
      language: "bn" | "en";
      durationMinutes?: number;
      customFocus?: string;
    },
    onStatus?: (msg: string) => void
  ) =>
    consumeSSE<{ exam: ExamItem; questions: ExamQuestionItem[] }>(
      "/api/exams/generate",
      payload,
      { onStatus }
    ),

  saveExamProgress: (
    examId: number,
    answers: Array<{
      questionId: number;
      userOptionIndex?: number | null;
      userCqAnswers?: Record<string, string> | null;
    }>
  ) =>
    jsonFetch<{ ok: boolean }>(`/api/exams/${examId}/save-progress`, {
      method: "PATCH",
      body: JSON.stringify({ answers }),
    }),

  submitExam: (
    examId: number,
    answers: Array<{
      questionId: number;
      userOptionIndex?: number | null;
      userCqAnswers?: Record<string, string> | null;
    }>,
    onStatus?: (msg: string) => void
  ) =>
    consumeSSE<{ exam: ExamItem; questions: ExamQuestionItem[] }>(
      `/api/exams/${examId}/submit`,
      { answers },
      { onStatus }
    ),

  getFlashcards: (subjectId?: number) =>
    jsonFetch<FlashcardItem[]>(
      `/api/flashcards${subjectId ? `?subjectId=${subjectId}` : ""}`
    ),

  createFlashcard: (payload: {
    subjectId: number;
    noteId?: number | null;
    cardType: "gyanmulok" | "onudhabon" | "formula";
    front: string;
    back: string;
  }) =>
    jsonFetch<FlashcardItem>("/api/flashcards", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  generateFlashcards: (
    payload: { subjectId: number; noteIds?: number[]; count?: number },
    onStatus?: (msg: string) => void
  ) =>
    consumeSSE<{ cards: FlashcardItem[] }>("/api/flashcards/generate", payload, {
      onStatus,
    }),

  updateFlashcard: (id: number, masteryLevel: "new" | "learning" | "mastered") =>
    jsonFetch<FlashcardItem>(`/api/flashcards/${id}`, {
      method: "PATCH",
      body: JSON.stringify({ masteryLevel }),
    }),

  deleteFlashcard: (id: number) =>
    jsonFetch<{ ok: boolean }>(`/api/flashcards/${id}`, { method: "DELETE" }),

  getChat: (sessionId = "default") =>
    jsonFetch<ChatMessageItem[]>(`/api/chat?sessionId=${encodeURIComponent(sessionId)}`),

  clearChat: (sessionId = "default") =>
    jsonFetch<{ ok: boolean }>(`/api/chat?sessionId=${encodeURIComponent(sessionId)}`, {
      method: "DELETE",
    }),

  streamChat: (
    payload: {
      message: string;
      sessionId?: string;
      subjectId?: number | null;
      noteIds?: number[];
    },
    handlers: {
      onChunk: (text: string) => void;
      onMeta?: (meta: {
        citedNotes: Array<{
          id: number;
          title: string;
          chapter: string;
          subjectNameBn: string;
        }>;
      }) => void;
    }
  ) =>
    consumeSSE<{ message: ChatMessageItem }>("/api/chat", payload, {
      onChunk: handlers.onChunk,
      onMeta: handlers.onMeta as (meta: unknown) => void,
    }),
};
