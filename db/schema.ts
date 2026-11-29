import {
  pgTable,
  serial,
  text,
  timestamp,
  integer,
  boolean,
  real,
  jsonb,
  index,
} from "drizzle-orm/pg-core";

export interface CqPart {
  label: "ক" | "খ" | "গ" | "ঘ";
  question: string;
  marks: number;
  modelAnswer: string;
}

export interface CqPartScore {
  marks: number;
  maxMarks: number;
  feedback: string;
}

export const subjects = pgTable("subjects", {
  id: serial("id").primaryKey(),
  slug: text("slug").notNull().unique(),
  nameBn: text("name_bn").notNull(),
  nameEn: text("name_en").notNull(),
  paper: text("paper").notNull(), // "১ম পত্র" | "২য় পত্র" | "একক পত্র"
  code: text("code").notNull(), // HSC board subject code e.g. "174", "175"
  accent: text("accent").notNull(), // hex accent color
  sortOrder: integer("sort_order").notNull().default(0),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const notes = pgTable("notes", {
  id: serial("id").primaryKey(),
  subjectId: integer("subject_id")
    .notNull()
    .references(() => subjects.id, { onDelete: "cascade" }),
  chapter: text("chapter").notNull(),
  title: text("title").notNull(),
  content: text("content").notNull(),
  keyPoints: jsonb("key_points").$type<string[]>().notNull().default([]),
  tags: jsonb("tags").$type<string[]>().notNull().default([]),
  sourceType: text("source_type").notNull().default("text"), // "text" | "image" | "pdf" | "files" | "mistake_review"
  isPinned: boolean("is_pinned").notNull().default(false),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const noteAttachments = pgTable(
  "note_attachments",
  {
    id: serial("id").primaryKey(),
    noteId: integer("note_id")
      .notNull()
      .references(() => notes.id, { onDelete: "cascade" }),
    blobKey: text("blob_key").notNull().unique(),
    fileName: text("file_name").notNull(),
    mimeType: text("mime_type").notNull(),
    fileType: text("file_type").notNull(), // "image" | "pdf"
    fileSize: integer("file_size").notNull(),
    sortOrder: integer("sort_order").notNull().default(0),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (table) => [index("note_attachments_note_id_idx").on(table.noteId)]
);

export const exams = pgTable("exams", {
  id: serial("id").primaryKey(),
  title: text("title").notNull(),
  subjectId: integer("subject_id").references(() => subjects.id, {
    onDelete: "set null",
  }),
  examType: text("exam_type").notNull(), // "mcq" | "cq" | "combined"
  difficulty: text("difficulty").notNull().default("board"), // "board" | "admission" | "revision"
  language: text("language").notNull().default("bn"), // "bn" | "en"
  durationMinutes: integer("duration_minutes").notNull().default(25),
  totalMarks: integer("total_marks").notNull().default(20),
  obtainedMarks: real("obtained_marks"),
  status: text("status").notNull().default("in_progress"), // "in_progress" | "completed"
  sourceNoteIds: jsonb("source_note_ids").$type<number[]>().notNull().default([]),
  aiSummary: text("ai_summary"),
  startedAt: timestamp("started_at").defaultNow().notNull(),
  completedAt: timestamp("completed_at"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const examQuestions = pgTable("exam_questions", {
  id: serial("id").primaryKey(),
  examId: integer("exam_id")
    .notNull()
    .references(() => exams.id, { onDelete: "cascade" }),
  questionNumber: integer("question_number").notNull(),
  questionType: text("question_type").notNull(), // "mcq" | "cq"
  prompt: text("prompt").notNull(), // MCQ question text OR CQ উদ্দীপক (stem)
  options: jsonb("options").$type<string[]>(), // 4 options for MCQ
  correctOptionIndex: integer("correct_option_index"), // 0..3 for MCQ
  cqParts: jsonb("cq_parts").$type<CqPart[]>(), // 4 parts ক,খ,গ,ঘ for CQ
  explanation: text("explanation").notNull().default(""),
  topic: text("topic").notNull().default(""),
  marks: integer("marks").notNull().default(1),
  userOptionIndex: integer("user_option_index"),
  userCqAnswers: jsonb("user_cq_answers").$type<Record<string, string>>(),
  earnedMarks: real("earned_marks"),
  aiFeedback: text("ai_feedback"),
  cqPartScores: jsonb("cq_part_scores").$type<Record<string, CqPartScore>>(),
});

export const flashcards = pgTable("flashcards", {
  id: serial("id").primaryKey(),
  subjectId: integer("subject_id")
    .notNull()
    .references(() => subjects.id, { onDelete: "cascade" }),
  noteId: integer("note_id").references(() => notes.id, { onDelete: "set null" }),
  cardType: text("card_type").notNull().default("gyanmulok"), // "gyanmulok" | "onudhabon" | "formula"
  front: text("front").notNull(),
  back: text("back").notNull(),
  masteryLevel: text("mastery_level").notNull().default("new"), // "new" | "learning" | "mastered"
  reviewCount: integer("review_count").notNull().default(0),
  lastReviewedAt: timestamp("last_reviewed_at"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const chatMessages = pgTable("chat_messages", {
  id: serial("id").primaryKey(),
  sessionId: text("session_id").notNull(),
  role: text("role").notNull(), // "user" | "assistant"
  content: text("content").notNull(),
  citedNoteIds: jsonb("cited_note_ids").$type<number[]>().notNull().default([]),
  subjectId: integer("subject_id").references(() => subjects.id, {
    onDelete: "set null",
  }),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const studySettings = pgTable("study_settings", {
  id: serial("id").primaryKey(),
  studentName: text("student_name").notNull().default("Rafee"),
  hscYear: integer("hsc_year").notNull().default(2027),
  groupName: text("group_name").notNull().default("Science"),
  targetExamDate: text("target_exam_date").notNull().default("2027-04-01"),
  dailyGoalQuestions: integer("daily_goal_questions").notNull().default(20),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});
