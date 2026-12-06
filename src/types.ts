export type VisualTone = "emerald" | "vermilion" | "navy" | "ochre" | "neutral";

export interface GraphSeries {
  label?: string;
  color?: VisualTone;
  style?: "solid" | "dashed";
  points: Array<[number, number]>;
  showDots?: boolean;
}

export interface GraphVisualSpec {
  kind: "graph";
  title?: string;
  caption?: string;
  xLabel: string;
  yLabel: string;
  xDomain: [number, number];
  yDomain: [number, number];
  grid?: boolean;
  series: GraphSeries[];
  markers?: Array<{ x: number; y: number; label: string; color?: VisualTone }>;
}

export type GeometryElement =
  | {
      type: "line";
      x1: number;
      y1: number;
      x2: number;
      y2: number;
      dashed?: boolean;
      color?: VisualTone;
      label?: string;
    }
  | {
      type: "arrow";
      x1: number;
      y1: number;
      x2: number;
      y2: number;
      color?: VisualTone;
      label?: string;
    }
  | {
      type: "polygon";
      points: Array<[number, number]>;
      fill?: string;
      stroke?: VisualTone;
      label?: string;
    }
  | {
      type: "circle";
      cx: number;
      cy: number;
      r: number;
      fill?: string;
      stroke?: VisualTone;
      label?: string;
    }
  | {
      type: "arc";
      cx: number;
      cy: number;
      r: number;
      startDeg: number;
      endDeg: number;
      color?: VisualTone;
      label?: string;
    }
  | {
      type: "point";
      x: number;
      y: number;
      label?: string;
      color?: VisualTone;
    }
  | {
      type: "text";
      x: number;
      y: number;
      text: string;
      color?: VisualTone;
    };

export interface GeometryVisualSpec {
  kind: "geometry";
  title?: string;
  caption?: string;
  bounds: { minX: number; maxX: number; minY: number; maxY: number };
  showAxes?: boolean;
  elements: GeometryElement[];
}

export interface FlowchartVisualSpec {
  kind: "flowchart";
  title?: string;
  caption?: string;
  direction?: "horizontal" | "vertical";
  nodes: Array<{
    id: string;
    label: string;
    sublabel?: string;
    tone?: VisualTone;
  }>;
  edges: Array<{
    from: string;
    to: string;
    label?: string;
  }>;
}

export interface TableVisualSpec {
  kind: "table";
  title?: string;
  caption?: string;
  headers: string[];
  rows: string[][];
}

export interface SvgVisualSpec {
  kind: "svg";
  title?: string;
  caption?: string;
  viewBox?: string;
  svgContent: string;
}

export type VisualSpec =
  | GraphVisualSpec
  | GeometryVisualSpec
  | FlowchartVisualSpec
  | TableVisualSpec
  | SvgVisualSpec;

export type PresentationFormat =
  | "text"
  | "diagram"
  | "graph"
  | "equation"
  | "mixed";

export type PresentationMode = "auto" | "text_only" | "visual_priority";

export type ExamDifficulty =
  | "standard"
  | "advanced"
  | "buet"
  | "medical"
  | "board"
  | "admission"
  | "revision";

export interface ExplanationDetails {
  stepByStepSolution: string;
  whyCorrect: string;
  distractorAnalysis?: Array<{
    optionIndex: number;
    reason: string;
  }>;
  formulaUsed?: string;
  commonMistake?: string;
  explanationVisual?: VisualSpec | null;
}

export interface VerificationMeta {
  method: "programmatic_and_ai" | "ai_independent" | "structural_only";
  programmaticCheck?: {
    checked: boolean;
    passed?: boolean;
    computedValue?: number;
    expectedValue?: number;
    expression?: string;
    unit?: string;
  };
  issues?: string[];
  regenerationAttempts?: number;
}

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

export interface NoteItem {
  id: number;
  subjectId: number;
  chapter: string;
  title: string;
  content: string;
  keyPoints: string[];
  tags: string[];
  sourceType: "text" | "image" | "pdf" | "mistake_review";
  visuals?: VisualSpec[];
  uncertainties?: string[];
  isPinned: boolean;
  createdAt: string;
  updatedAt: string;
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
  difficulty: ExamDifficulty;
  presentationMode?: PresentationMode;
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
  explanationDetails?: ExplanationDetails | null;
  presentationFormat?: PresentationFormat;
  visualSpec?: VisualSpec | null;
  verificationStatus?: "verified" | "unverified" | "legacy";
  verificationMeta?: VerificationMeta | null;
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
