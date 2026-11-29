export interface StudySettings {
  id: number;
  studentName: string;
  hscYear: number;
  groupName: string;
  targetExamDate: string;
  dailyGoalQuestions: number;
}

export interface SubjectWithStats {
  id: number;
  slug: string;
  nameBn: string;
  nameEn: string;
  paper: string;
  code: string;
  accent: string;
  sortOrder: number;
  noteCount: number;
  cardCount: number;
  masteredCards: number;
  examCount: number;
  avgPercent: number | null;
}

export interface NoteAttachment {
  id: number;
  noteId: number;
  fileName: string;
  mimeType: string;
  fileType: "image" | "pdf";
  fileSize: number;
  sortOrder: number;
  createdAt: string;
  url: string;
}

export type NoteSourceType = "text" | "image" | "pdf" | "files" | "mistake_review";

export interface NoteItem {
  id: number;
  subjectId: number;
  chapter: string;
  title: string;
  content: string;
  keyPoints: string[];
  tags: string[];
  sourceType: NoteSourceType;
  isPinned: boolean;
  createdAt: string;
  updatedAt: string;
  attachments?: NoteAttachment[];
}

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

export interface ExamItem {
  id: number;
  title: string;
  subjectId: number | null;
  examType: "mcq" | "cq" | "combined";
  difficulty: "board" | "admission" | "revision";
  language: "bn" | "en";
  durationMinutes: number;
  totalMarks: number;
  obtainedMarks: number | null;
  status: "in_progress" | "completed";
  sourceNoteIds: number[];
  aiSummary: string | null;
  startedAt: string;
  completedAt: string | null;
  createdAt: string;
}

export interface ExamQuestionItem {
  id: number;
  examId: number;
  questionNumber: number;
  questionType: "mcq" | "cq";
  prompt: string;
  options: string[] | null;
  correctOptionIndex: number | null;
  cqParts: CqPart[] | null;
  explanation: string;
  topic: string;
  marks: number;
  userOptionIndex: number | null;
  userCqAnswers: Record<string, string> | null;
  earnedMarks: number | null;
  aiFeedback: string | null;
  cqPartScores: Record<string, CqPartScore> | null;
}

export interface FlashcardItem {
  id: number;
  subjectId: number;
  noteId: number | null;
  cardType: "gyanmulok" | "onudhabon" | "formula";
  front: string;
  back: string;
  masteryLevel: "new" | "learning" | "mastered";
  reviewCount: number;
  lastReviewedAt: string | null;
  createdAt: string;
}

export interface ChatMessageItem {
  id: number;
  sessionId: string;
  role: "user" | "assistant";
  content: string;
  citedNoteIds: number[];
  subjectId: number | null;
  createdAt: string;
}

export interface WeakTopic {
  topic: string;
  subjectNameBn: string;
  subjectId: number | null;
  misses: number;
}

export interface BootstrapData {
  settings: StudySettings;
  subjects: SubjectWithStats[];
  stats: {
    totalNotes: number;
    totalExams: number;
    completedExams: number;
    totalQuestionsAnswered: number;
    avgScorePercent: number | null;
    totalFlashcards: number;
    masteredFlashcards: number;
  };
  recentExams: ExamItem[];
  weakTopics: WeakTopic[];
}

export type ActiveTab = "desk" | "vault" | "exams" | "tutor" | "flashcards";
