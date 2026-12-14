import React, { useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  BookPlus,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  FileText,
  Loader2,
  Play,
  Save,
  ShieldCheck,
  Sparkles,
  Trash2,
  XCircle,
} from "lucide-react";
import type {
  ExamDifficulty,
  ExamItem,
  ExamQuestionItem,
  NoteItem,
  PresentationFormat,
  PresentationMode,
  SubjectWithStats,
} from "../types";
import { api } from "../api";
import {
  formatShortDateBn,
  formatTimer,
  getHscGrade,
  OPTION_LABELS_BN,
  OPTION_LABELS_EN,
  toBnDigits,
} from "../utils/format";
import { RichText } from "./RichText";
import { MathText } from "./MathText";
import { DiagramRenderer } from "./DiagramRenderer";

const FORMAT_LABELS_BN: Record<PresentationFormat, string> = {
  text: "টেক্সট",
  diagram: "ডায়াগ্রাম",
  graph: "গ্রাফ",
  equation: "সমীকরণ",
  mixed: "মিশ্রিত (টেক্সট + চিত্র)",
};

const DIFFICULTY_LABELS_BN: Record<ExamDifficulty, string> = {
  standard: "Standard (HSC বোর্ড)",
  advanced: "Advanced (গভীর বিশ্লেষণ)",
  buet: "BUET অ্যাডমিশন",
  medical: "Medical অ্যাডমিশন",
  board: "HSC বোর্ড",
  admission: "অ্যাডমিশন",
  revision: "দ্রুত রিভিশন",
};

interface ExamStudioViewProps {
  subjects: SubjectWithStats[];
  studentName: string;
  initialSubjectId?: number;
  initialNoteIds?: number[];
  initialFocus?: string;
  initialExamId?: number | null;
  onRefreshBootstrap: () => Promise<void>;
  onExamRouteChange?: (examId: number | null) => void;
}

export const ExamStudioView: React.FC<ExamStudioViewProps> = ({
  subjects,
  studentName,
  initialSubjectId,
  initialNoteIds,
  initialFocus,
  initialExamId,
  onRefreshBootstrap,
  onExamRouteChange,
}) => {
  const subjectMap = useMemo(
    () => new Map(subjects.map((s) => [s.id, s])),
    [subjects]
  );

  // Archive & Active Exam State
  const [exams, setExams] = useState<ExamItem[]>([]);
  const [loadingExams, setLoadingExams] = useState(true);
  const [activeExam, setActiveExam] = useState<ExamItem | null>(null);
  const [questions, setQuestions] = useState<ExamQuestionItem[]>([]);
  const [loadingExamDetail, setLoadingExamDetail] = useState(false);

  // Builder form state
  const [subjectId, setSubjectId] = useState<number>(
    initialSubjectId ?? subjects.find((s) => s.noteCount > 0)?.id ?? subjects[0]?.id ?? 1
  );
  const [subjectNotes, setSubjectNotes] = useState<NoteItem[]>([]);
  const [selectedNoteIds, setSelectedNoteIds] = useState<number[]>(initialNoteIds ?? []);
  const [examType, setExamType] = useState<"mcq" | "cq" | "combined">("combined");
  const [difficulty, setDifficulty] = useState<ExamDifficulty>("standard");
  const [presentationMode, setPresentationMode] = useState<PresentationMode>("auto");
  const [language, setLanguage] = useState<"bn" | "en">("bn");
  const [mcqCount, setMcqCount] = useState<number>(8);
  const [cqCount, setCqCount] = useState<number>(1);
  const [customFocus, setCustomFocus] = useState<string>(initialFocus ?? "");
  const [generating, setGenerating] = useState(false);
  const [genStatus, setGenStatus] = useState<string | null>(null);
  const [genError, setGenError] = useState<string | null>(null);

  // Live exam hall answers & timer
  const [mcqAnswers, setMcqAnswers] = useState<Record<number, number>>({});
  const [cqAnswers, setCqAnswers] = useState<Record<number, Record<string, string>>>({});
  const [secondsLeft, setSecondsLeft] = useState<number>(0);
  const [submitting, setSubmitting] = useState(false);
  const [submitStatus, setSubmitStatus] = useState<string | null>(null);
  const [savingDraft, setSavingDraft] = useState(false);
  const [draftSavedAt, setDraftSavedAt] = useState<string | null>(null);
  const [savingMistakes, setSavingMistakes] = useState(false);
  const [mistakesSaved, setMistakesSaved] = useState(false);

  // Sync incoming initial props
  useEffect(() => {
    if (initialSubjectId) setSubjectId(initialSubjectId);
  }, [initialSubjectId]);

  useEffect(() => {
    if (initialNoteIds && initialNoteIds.length > 0) {
      setSelectedNoteIds(initialNoteIds);
    }
  }, [initialNoteIds]);

  useEffect(() => {
    if (initialFocus !== undefined) setCustomFocus(initialFocus);
  }, [initialFocus]);

  // Auto-switch exam language when English 1st/2nd paper is selected
  useEffect(() => {
    const sub = subjectMap.get(subjectId);
    if (sub && sub.slug.startsWith("english")) {
      setLanguage("en");
    } else {
      setLanguage("bn");
    }
  }, [subjectId, subjectMap]);

  // Load past exams
  async function loadExamsList() {
    setLoadingExams(true);
    try {
      const list = await api.getExams();
      setExams(list);
    } finally {
      setLoadingExams(false);
    }
  }

  useEffect(() => {
    loadExamsList();
  }, []);

  // Load notes for selected subject in builder
  useEffect(() => {
    let cancelled = false;
    api.getNotes({ subjectId }).then((list) => {
      if (cancelled) return;
      setSubjectNotes(list);
      if (!initialNoteIds || initialNoteIds.length === 0) {
        setSelectedNoteIds(list.map((n) => n.id));
      }
    });
    return () => {
      cancelled = true;
    };
  }, [subjectId]);

  // Open exam if initialExamId is passed
  useEffect(() => {
    if (initialExamId) {
      openExamById(initialExamId);
    }
  }, [initialExamId]);

  async function openExamById(id: number) {
    setLoadingExamDetail(true);
    setMistakesSaved(false);
    try {
      const { exam, questions: qs } = await api.getExamDetail(id);
      setActiveExam(exam);
      setQuestions(qs);
      hydrateAnswerState(exam, qs);
      onExamRouteChange?.(exam.id);
    } finally {
      setLoadingExamDetail(false);
    }
  }

  function hydrateAnswerState(exam: ExamItem, qs: ExamQuestionItem[]) {
    const initMcq: Record<number, number> = {};
    const initCq: Record<number, Record<string, string>> = {};
    for (const q of qs) {
      if (q.questionType === "mcq" && q.userOptionIndex !== null) {
        initMcq[q.id] = q.userOptionIndex;
      }
      if (q.questionType === "cq") {
        initCq[q.id] = q.userCqAnswers ?? { ক: "", খ: "", গ: "", ঘ: "" };
      }
    }
    setMcqAnswers(initMcq);
    setCqAnswers(initCq);
    setSecondsLeft(exam.durationMinutes * 60);
  }

  // Live exam countdown timer
  useEffect(() => {
    if (!activeExam || activeExam.status !== "in_progress") return;
    const interval = setInterval(() => {
      setSecondsLeft((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(interval);
  }, [activeExam?.id, activeExam?.status]);

  function toggleNoteSelection(id: number) {
    setSelectedNoteIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  }

  async function handleGenerateExam(e: React.FormEvent) {
    e.preventDefault();
    setGenError(null);
    if (subjectNotes.length === 0) {
      setGenError(
        "এই বিষয়ে এখনো কোনো নোট নেই। আগে 'তথ্য ভাণ্ডার'-এ গিয়ে অন্তত একটি নোট যোগ করো!"
      );
      return;
    }
    const effectiveNotes =
      selectedNoteIds.length > 0 ? selectedNoteIds : subjectNotes.map((n) => n.id);
    const effMcq = examType === "cq" ? 0 : mcqCount;
    const effCq = examType === "mcq" ? 0 : cqCount;
    if (effMcq === 0 && effCq === 0) {
      setGenError("অন্তত ১টি MCQ অথবা ১টি সৃজনশীল (CQ) প্রশ্ন নির্বাচন করো।");
      return;
    }

    setGenerating(true);
    setGenStatus("প্রশ্নপত্র তৈরির কাজ শুরু হচ্ছে...");
    try {
      const { exam, questions: qs } = await api.generateExam(
        {
          subjectId,
          noteIds: effectiveNotes,
          examType,
          mcqCount: effMcq,
          cqCount: effCq,
          difficulty,
          presentationMode,
          language,
          durationMinutes: Math.max(10, effMcq * 1 + effCq * 22),
          customFocus: customFocus.trim() || undefined,
        },
        (msg) => setGenStatus(msg)
      );
      setActiveExam(exam);
      setQuestions(qs);
      hydrateAnswerState(exam, qs);
      onExamRouteChange?.(exam.id);
      await loadExamsList();
      await onRefreshBootstrap();
    } catch (err) {
      setGenError(
        err instanceof Error ? err.message : "পরীক্ষা তৈরি করতে সমস্যা হয়েছে।"
      );
    } finally {
      setGenerating(false);
      setGenStatus(null);
    }
  }

  function buildAnswerPayload() {
    return questions.map((q) =>
      q.questionType === "mcq"
        ? {
            questionId: q.id,
            userOptionIndex: mcqAnswers[q.id] ?? null,
          }
        : {
            questionId: q.id,
            userCqAnswers: cqAnswers[q.id] ?? { ক: "", খ: "", গ: "", ঘ: "" },
          }
    );
  }

  async function handleSaveDraft() {
    if (!activeExam) return;
    setSavingDraft(true);
    try {
      await api.saveExamProgress(activeExam.id, buildAnswerPayload());
      setDraftSavedAt(new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }));
    } finally {
      setSavingDraft(false);
    }
  }

  async function handleSubmitExam() {
    if (!activeExam) return;
    setSubmitting(true);
    setSubmitStatus("উত্তরপত্র জমা দেওয়া হচ্ছে...");
    try {
      const { exam: gradedExam, questions: gradedQuestions } = await api.submitExam(
        activeExam.id,
        buildAnswerPayload(),
        (msg) => setSubmitStatus(msg)
      );
      setActiveExam(gradedExam);
      setQuestions(gradedQuestions);
      await loadExamsList();
      await onRefreshBootstrap();
    } catch (err) {
      setGenError(err instanceof Error ? err.message : "খাতা মূল্যায়নে সমস্যা হয়েছে।");
    } finally {
      setSubmitting(false);
      setSubmitStatus(null);
    }
  }

  async function handleDeleteExam(id: number, e: React.MouseEvent) {
    e.stopPropagation();
    await api.deleteExam(id);
    if (activeExam?.id === id) {
      setActiveExam(null);
      setQuestions([]);
      onExamRouteChange?.(null);
    }
    await loadExamsList();
    await onRefreshBootstrap();
  }

  async function handleSaveMistakesToVault() {
    if (!activeExam) return;
    const missed = questions.filter((q) => {
      if (q.earnedMarks === null) return false;
      return q.earnedMarks < q.marks * 0.8;
    });
    if (missed.length === 0) return;

    setSavingMistakes(true);
    try {
      const lines: string[] = [];
      for (const q of missed) {
        if (q.questionType === "mcq") {
          const correctText =
            q.options && q.correctOptionIndex !== null
              ? q.options[q.correctOptionIndex]
              : "";
          const detailedSol =
            q.explanationDetails?.stepByStepSolution || q.explanation;
          lines.push(
            `প্রশ্ন ${toBnDigits(q.questionNumber)} (MCQ - ${q.topic}):\n${q.prompt}\nসঠিক উত্তর: ${correctText}\nসমাধান ও ব্যাখ্যা: ${detailedSol}`
          );
        } else {
          const partSummaries = (q.cqParts ?? [])
            .map((p) => `${p.label}) ${p.question}\nআদর্শ উত্তর: ${p.modelAnswer}`)
            .join("\n\n");
          lines.push(
            `প্রশ্ন ${toBnDigits(q.questionNumber)} (সৃজনশীল - ${q.topic}):\nউদ্দীপক: ${q.prompt}\n\n${partSummaries}`
          );
        }
      }

      await api.createNote({
        subjectId: activeExam.subjectId ?? subjects[0]?.id ?? 1,
        chapter: "পরীক্ষার ভুল সংশোধন",
        title: `ভুল ও রিভিশন নোট: ${activeExam.title}`,
        content: lines.join("\n\n────────────────\n\n"),
        keyPoints: missed
          .map((m) => m.topic)
          .filter(Boolean)
          .slice(0, 5),
        tags: ["ভুল সংশোধন", "রিভিশন", "বোর্ড গুরুত্বপূর্ণ"],
        sourceType: "mistake_review",
      });
      setMistakesSaved(true);
      await onRefreshBootstrap();
    } finally {
      setSavingMistakes(false);
    }
  }

  // ========================================================
  // RENDER: LOADING EXAM DETAIL
  // ========================================================
  if (loadingExamDetail) {
    return (
      <div className="rounded-2xl border border-[#DCD4C4] bg-[#FCF9F2] p-12 text-center">
        <Loader2 className="h-7 w-7 animate-spin text-[#14533C] mx-auto" />
        <p className="text-[14px] text-[#545047] mt-3">প্রশ্নপত্র লোড হচ্ছে...</p>
      </div>
    );
  }

  // ========================================================
  // RENDER: ACTIVE EXAM HALL OR GRADED SCRIPT
  // ========================================================
  if (activeExam) {
    const sub = activeExam.subjectId ? subjectMap.get(activeExam.subjectId) : undefined;
    const isCompleted = activeExam.status === "completed";
    const labels = activeExam.language === "en" ? OPTION_LABELS_EN : OPTION_LABELS_BN;
    const scorePct =
      isCompleted && activeExam.obtainedMarks !== null && activeExam.totalMarks > 0
        ? Math.round((activeExam.obtainedMarks / activeExam.totalMarks) * 100)
        : 0;
    const gradeInfo = getHscGrade(scorePct);

    const answeredCount = questions.filter((q) => {
      if (q.questionType === "mcq") return mcqAnswers[q.id] !== undefined;
      const ans = cqAnswers[q.id];
      return ans && Object.values(ans).some((v) => v.trim().length > 0);
    }).length;

    return (
      <div className="space-y-6 pb-24 lg:pb-12">
        {/* Top Action Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => {
              setActiveExam(null);
              setQuestions([]);
              onExamRouteChange?.(null);
            }}
            className="inline-flex items-center gap-1.5 text-[14px] font-semibold text-[#545047] hover:text-[#1C1B18] cursor-pointer"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>পরীক্ষাগারে ফিরে যাও</span>
          </button>

          {!isCompleted ? (
            <div className="flex flex-wrap items-center gap-2.5">
              <div
                className={`inline-flex items-center gap-2 px-3.5 py-1.5 rounded-xl border font-mono-tech text-[14px] font-semibold ${
                  secondsLeft < 180
                    ? "bg-[#F8E9E6] border-[#B8432E] text-[#B8432E] animate-pulse"
                    : "bg-[#FCF9F2] border-[#DCD4C4] text-[#1C1B18]"
                }`}
              >
                <Clock className="h-4 w-4" />
                <span>{formatTimer(secondsLeft)}</span>
              </div>
              <button
                type="button"
                disabled={savingDraft}
                onClick={handleSaveDraft}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl border border-[#DCD4C4] bg-[#FCF9F2] text-[13px] font-semibold text-[#545047] hover:bg-[#EFEAE0] cursor-pointer"
              >
                <Save className="h-3.5 w-3.5" />
                <span>{draftSavedAt ? `সেভড (${draftSavedAt})` : "ড্রাফট সেভ"}</span>
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={handleSubmitExam}
                className="inline-flex items-center gap-2 px-5 py-2 rounded-xl bg-[#14533C] text-[#FCF9F2] text-[13px] font-semibold hover:bg-[#0F412E] disabled:opacity-60 shadow-sm cursor-pointer"
              >
                {submitting ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <CheckCircle2 className="h-4 w-4" />
                )}
                <span>{submitting ? "মূল্যায়ন হচ্ছে..." : "খাতা জমা দাও"}</span>
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                disabled={savingMistakes || mistakesSaved}
                onClick={handleSaveMistakesToVault}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#F6EEDC] border border-[#B07A22]/35 text-[#7D5512] text-[13px] font-semibold hover:bg-[#EFE2C2] disabled:opacity-60 cursor-pointer"
              >
                {mistakesSaved ? (
                  <Check className="h-4 w-4 text-[#14533C]" />
                ) : (
                  <BookPlus className="h-4 w-4" />
                )}
                <span>
                  {mistakesSaved
                    ? "ভুলের রিভিশন নোটে সেভ হয়েছে!"
                    : savingMistakes
                      ? "সেভ হচ্ছে..."
                      : "ভুল ও আদর্শ উত্তর নোটে সেভ করো"}
                </span>
              </button>
            </div>
          )}
        </div>

        {/* Live AI Grading Banner */}
        {submitting && submitStatus && (
          <div className="rounded-xl bg-[#E6F0EB] border border-[#14533C]/25 px-5 py-3.5 flex items-center gap-3 text-[#14533C] font-medium text-[14px]">
            <Loader2 className="h-5 w-5 animate-spin shrink-0" />
            <span>{submitStatus}</span>
          </div>
        )}

        {/* Authentic Bangladesh HSC Board Question Paper Header */}
        <div className="rounded-2xl border-2 border-[#D4CBB9] bg-[#FCF9F2] p-6 sm:p-8 exam-sheet-border">
          <div className="text-center border-b-2 border-double border-[#CFC6B5] pb-5 relative">
            <div className="text-[11px] font-mono-tech uppercase tracking-[0.2em] text-[#847E72]">
              HIGHER SECONDARY CERTIFICATE (HSC 2027) · MODEL EXAMINATION
            </div>
            <h1 className="font-bangla-serif text-2xl sm:text-3xl font-bold text-[#1C1B18] mt-1.5">
              {activeExam.title}
            </h1>
            <div className="mt-3 flex flex-wrap items-center justify-center gap-x-6 gap-y-1.5 text-[13px] text-[#545047]">
              <span>
                বিষয়: <strong className="text-[#1C1B18]">{sub?.nameBn ?? "বিজ্ঞান"}</strong>
              </span>
              {sub?.code && (
                <span>
                  বিষয় কোড: <strong className="font-mono-tech text-[#1C1B18]">{sub.code}</strong>
                </span>
              )}
              <span>
                পরীক্ষার্থী: <strong className="text-[#1C1B18]">{studentName}</strong>
              </span>
              <span>
                সময়: <strong className="text-[#1C1B18]">{toBnDigits(activeExam.durationMinutes)} মিনিট</strong>
              </span>
              <span>
                পূর্ণমান: <strong className="text-[#1C1B18]">{toBnDigits(activeExam.totalMarks)}</strong>
              </span>
            </div>

            {/* Graded Red-Ink Teacher Stamp */}
            {isCompleted && activeExam.obtainedMarks !== null && (
              <div className="mt-5 sm:mt-0 sm:absolute sm:right-0 sm:top-0 inline-flex flex-col items-center px-4 py-2 rounded-xl grade-stamp bg-[#FCF9F2]">
                <span className="text-[10px] font-mono-tech uppercase tracking-widest text-[#B8432E] font-bold">
                  EXAMINER GRADE
                </span>
                <div className="font-mono-tech text-2xl font-bold text-[#B8432E] leading-tight">
                  {toBnDigits(activeExam.obtainedMarks)}/{toBnDigits(activeExam.totalMarks)}
                </div>
                <div className="text-[12px] font-semibold text-[#1C1B18]">
                  {gradeInfo.grade} · GPA {gradeInfo.gpa} ({toBnDigits(scorePct)}%)
                </div>
              </div>
            )}
          </div>

          {/* Examiner Overall Feedback (when completed) */}
          {isCompleted && activeExam.aiSummary && (
            <div className="mt-5 rounded-xl bg-[#E6F0EB]/65 border border-[#14533C]/20 p-4 sm:p-5">
              <div className="flex items-center gap-2 text-[13px] font-semibold text-[#14533C] mb-1.5">
                <Sparkles className="h-4 w-4" />
                <span>AI বোর্ড পরীক্ষকের সার্বিক মূল্যায়ন</span>
              </div>
              <RichText text={activeExam.aiSummary} className="text-[14px] text-[#1C1B18]" />
            </div>
          )}

          {/* Progress Bar (when in progress) */}
          {!isCompleted && (
            <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-[12px] text-[#545047]">
              <span>
                উত্তর দেওয়া হয়েছে: <strong className="text-[#14533C]">{toBnDigits(answeredCount)}</strong> / {toBnDigits(questions.length)}টি প্রশ্ন
              </span>
              <div className="flex flex-wrap gap-1.5">
                {questions.map((q) => {
                  const done =
                    q.questionType === "mcq"
                      ? mcqAnswers[q.id] !== undefined
                      : Boolean(
                          cqAnswers[q.id] &&
                            Object.values(cqAnswers[q.id]).some((v) => v.trim())
                        );
                  return (
                    <a
                      key={q.id}
                      href={`#q-${q.questionNumber}`}
                      className={`h-6 w-6 rounded-md font-mono-tech text-[11px] font-semibold flex items-center justify-center transition-colors ${
                        done
                          ? "bg-[#14533C] text-[#FCF9F2]"
                          : "bg-[#EFEAE0] text-[#545047] hover:bg-[#E2DAC8]"
                      }`}
                    >
                      {q.questionNumber}
                    </a>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Questions List */}
        <div className="space-y-5">
          {questions.map((q) => {
            if (q.questionType === "mcq") {
              const selected = isCompleted ? q.userOptionIndex : mcqAnswers[q.id] ?? null;
              const isCorrect =
                isCompleted && selected !== null && selected === q.correctOptionIndex;

              return (
                <div
                  key={q.id}
                  id={`q-${q.questionNumber}`}
                  className="rounded-2xl border border-[#DCD4C4] bg-[#FCF9F2] p-5 sm:p-6"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-start gap-3 min-w-0 flex-1">
                      <span className="h-7 w-7 rounded-lg bg-[#EFEAE0] text-[#1C1B18] font-mono-tech text-[13px] font-bold flex items-center justify-center shrink-0 mt-0.5">
                        {toBnDigits(q.questionNumber)}
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-[#847E72] font-medium mb-1">
                          <span>
                            বহুনির্বাচনি (MCQ) · {q.topic} · মান: {toBnDigits(q.marks)}
                          </span>
                          {q.presentationFormat && q.presentationFormat !== "text" && (
                            <span className="px-1.5 py-0.5 rounded bg-[#EFEAE0] text-[#545047]">
                              {FORMAT_LABELS_BN[q.presentationFormat] ?? q.presentationFormat}
                            </span>
                          )}
                          {q.verificationStatus === "verified" && (
                            <span
                              title={
                                q.verificationMeta?.programmaticCheck?.checked
                                  ? "প্রোগ্রাম্যাটিক গাণিতিক হিসাব ও স্বাধীন যাচাই উত্তীর্ণ"
                                  : "স্বাধীন বৈজ্ঞানিক ও যৌক্তিক যাচাই উত্তীর্ণ"
                              }
                              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#E6F0EB] text-[#14533C] font-semibold"
                            >
                              <ShieldCheck className="h-3 w-3" />
                              <span>যাচাইকৃত</span>
                            </span>
                          )}
                          {q.verificationStatus === "unverified" && (
                            <span
                              title={(q.verificationMeta?.issues ?? []).join(" | ")}
                              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#F6EEDC] text-[#7D5512] font-semibold"
                            >
                              <AlertTriangle className="h-3 w-3" />
                              <span>যাচাই অসম্পূর্ণ</span>
                            </span>
                          )}
                        </div>
                        <div className="text-[16px] font-medium text-[#1C1B18] leading-relaxed">
                          <RichText text={q.prompt} />
                        </div>
                        {q.visualSpec && (
                          <div className="mt-3">
                            <DiagramRenderer spec={q.visualSpec} />
                          </div>
                        )}
                      </div>
                    </div>

                    {isCompleted && (
                      <span
                        className={`shrink-0 inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[12px] font-semibold ${
                          isCorrect
                            ? "bg-[#E6F0EB] text-[#14533C]"
                            : "bg-[#F8E9E6] text-[#B8432E]"
                        }`}
                      >
                        {isCorrect ? (
                          <CheckCircle2 className="h-3.5 w-3.5" />
                        ) : (
                          <XCircle className="h-3.5 w-3.5" />
                        )}
                        {toBnDigits(q.earnedMarks ?? 0)}/{toBnDigits(q.marks)}
                      </span>
                    )}
                  </div>

                  {/* Tactile OMR Option Grid */}
                  <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-2.5 pl-0 sm:pl-10">
                    {(q.options ?? []).map((opt, idx) => {
                      const chosen = selected === idx;
                      const correctOpt = isCompleted && q.correctOptionIndex === idx;
                      const wrongChosen = isCompleted && chosen && !correctOpt;

                      let btnStyle =
                        "border-[#DCD4C4] bg-[#F6F2E9]/70 hover:bg-[#EFEAE0] text-[#1C1B18]";
                      let bubbleStyle =
                        "border-[#8C8577] text-[#545047] bg-[#FCF9F2]";

                      if (!isCompleted && chosen) {
                        btnStyle =
                          "border-[#14533C] bg-[#E6F0EB] text-[#14533C] ring-1 ring-[#14533C]/20";
                        bubbleStyle =
                          "border-[#14533C] bg-[#14533C] text-[#FCF9F2]";
                      } else if (correctOpt) {
                        btnStyle =
                          "border-[#14533C] bg-[#E6F0EB] text-[#14533C]";
                        bubbleStyle =
                          "border-[#14533C] bg-[#14533C] text-[#FCF9F2]";
                      } else if (wrongChosen) {
                        btnStyle =
                          "border-[#B8432E] bg-[#F8E9E6] text-[#9C3522]";
                        bubbleStyle =
                          "border-[#B8432E] bg-[#B8432E] text-[#FCF9F2]";
                      }

                      return (
                        <button
                          key={idx}
                          type="button"
                          disabled={isCompleted}
                          onClick={() =>
                            setMcqAnswers((prev) => ({ ...prev, [q.id]: idx }))
                          }
                          className={`flex items-center gap-3 px-3.5 py-2.5 rounded-xl border text-left transition-all ${btnStyle} ${
                            isCompleted ? "cursor-default" : "cursor-pointer"
                          }`}
                        >
                          <span
                            className={`h-7 w-7 rounded-full border-2 flex items-center justify-center text-[13px] font-bold shrink-0 transition-colors ${bubbleStyle}`}
                          >
                            {labels[idx]}
                          </span>
                          <MathText
                            text={opt}
                            inlineOnly
                            className="text-[14px] leading-snug min-w-0"
                          />
                        </button>
                      );
                    })}
                  </div>

                  {/* Detailed Step-by-Step Explanation after grading */}
                  {isCompleted && (q.explanationDetails || q.explanation) && (
                    <div className="mt-4 sm:ml-10 rounded-xl bg-[#F6F2E9] border border-[#E2DAC8] p-4 text-[13px] text-[#282621] space-y-2.5">
                      {q.explanationDetails?.formulaUsed && (
                        <div className="rounded-lg bg-[#FCF9F2] border border-[#DCD4C4] px-3 py-1.5 text-[12.5px]">
                          <span className="font-semibold text-[#14533C]">প্রয়োজনীয় সূত্র/নীতি: </span>
                          <MathText text={q.explanationDetails.formulaUsed} className="text-[13px]" />
                        </div>
                      )}

                      <div>
                        <div className="font-semibold text-[#14533C] mb-1">
                          ধাপে ধাপে সমাধান:
                        </div>
                        <RichText
                          text={
                            q.explanationDetails?.stepByStepSolution || q.explanation
                          }
                        />
                      </div>

                      {q.explanationDetails?.whyCorrect &&
                        q.explanationDetails.whyCorrect !==
                          q.explanationDetails.stepByStepSolution && (
                          <div>
                            <span className="font-semibold text-[#14533C]">
                              কেন এটি সঠিক:{" "}
                            </span>
                            <MathText text={q.explanationDetails.whyCorrect} />
                          </div>
                        )}

                      {q.explanationDetails?.distractorAnalysis &&
                        q.explanationDetails.distractorAnalysis.length > 0 && (
                          <div className="pt-1 border-t border-[#E2DAC8]">
                            <div className="font-semibold text-[#545047] mb-1">
                              অন্যান্য অপশন কেন সঠিক নয়:
                            </div>
                            <ul className="space-y-1 text-[12.5px] text-[#3D3A33]">
                              {q.explanationDetails.distractorAnalysis.map((d, dIdx) => (
                                <li key={dIdx}>
                                  <span className="font-semibold text-[#9C3522]">
                                    ({labels[d.optionIndex] ?? d.optionIndex})
                                  </span>{" "}
                                  <MathText text={d.reason} inlineOnly />
                                </li>
                              ))}
                            </ul>
                          </div>
                        )}

                      {q.explanationDetails?.commonMistake && (
                        <div className="rounded-lg bg-[#F6EEDC]/80 border border-[#B07A22]/25 px-3 py-2 text-[12.5px] text-[#7D5512]">
                          <strong>সাধারণ ভুল সতর্কতা:</strong>{" "}
                          <MathText text={q.explanationDetails.commonMistake} inlineOnly />
                        </div>
                      )}

                      {q.explanationDetails?.explanationVisual && (
                        <DiagramRenderer spec={q.explanationDetails.explanationVisual} />
                      )}
                    </div>
                  )}
                </div>
              );
            }

            // ================================================
            // CQ (সৃজনশীল প্রশ্ন - ১০ নম্বর)
            // ================================================
            const userParts = isCompleted
              ? q.userCqAnswers ?? {}
              : cqAnswers[q.id] ?? {};

            return (
              <div
                key={q.id}
                id={`q-${q.questionNumber}`}
                className="rounded-2xl border-2 border-[#D4CBB9] bg-[#FCF9F2] p-5 sm:p-7 space-y-5"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md bg-[#14533C] text-[#FCF9F2] text-[12px] font-semibold">
                      সৃজনশীল প্রশ্ন {toBnDigits(q.questionNumber)} · মান: {toBnDigits(q.marks)}
                    </span>
                    <span className="text-[12px] text-[#847E72]">{q.topic}</span>
                    {q.verificationStatus === "verified" && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#E6F0EB] text-[#14533C] text-[11px] font-semibold">
                        <ShieldCheck className="h-3 w-3" />
                        <span>যাচাইকৃত</span>
                      </span>
                    )}
                    {q.verificationStatus === "unverified" && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#F6EEDC] text-[#7D5512] text-[11px] font-semibold">
                        <AlertTriangle className="h-3 w-3" />
                        <span>যাচাই অসম্পূর্ণ</span>
                      </span>
                    )}
                  </div>
                  {isCompleted && (
                    <span className="font-mono-tech text-[14px] font-bold px-3 py-1 rounded-lg bg-[#F8E9E6] text-[#B8432E] border border-[#B8432E]/25">
                      প্রাপ্ত নম্বর: {toBnDigits(q.earnedMarks ?? 0)} / {toBnDigits(q.marks)}
                    </span>
                  )}
                </div>

                {/* উদ্দীপক (Stem Box) */}
                <div className="rounded-xl bg-[#F2ECE0] border-l-4 border-[#14533C] p-4 sm:p-5 space-y-3">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-[#14533C]">
                    উদ্দীপক (Stimulus)
                  </div>
                  <RichText
                    text={q.prompt}
                    className="font-bangla-serif text-[15px] text-[#1C1B18] leading-relaxed"
                  />
                  {q.visualSpec && <DiagramRenderer spec={q.visualSpec} />}
                </div>

                {/* 4 CQ Sub-parts (ক, খ, গ, ঘ) */}
                <div className="space-y-4">
                  {(q.cqParts ?? []).map((part) => {
                    const partScore = q.cqPartScores?.[part.label];
                    const studentAns = userParts[part.label] ?? "";

                    return (
                      <div
                        key={part.label}
                        className="rounded-xl border border-[#E2DAC8] bg-[#FAF7F0] p-4 space-y-2.5"
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="flex items-start gap-2.5">
                            <span className="h-6 w-6 rounded-md bg-[#1C1B18] text-[#FCF9F2] text-[12px] font-bold flex items-center justify-center shrink-0 mt-0.5">
                              {part.label}
                            </span>
                            <p className="text-[15px] font-medium text-[#1C1B18] leading-snug">
                              <MathText text={part.question} />
                            </p>
                          </div>
                          <span className="shrink-0 font-mono-tech text-[12px] px-2 py-0.5 rounded bg-[#EFEAE0] text-[#545047]">
                            {partScore
                              ? `${toBnDigits(partScore.marks)}/${toBnDigits(part.marks)}`
                              : `${toBnDigits(part.marks)} নম্বর`}
                          </span>
                        </div>

                        {!isCompleted ? (
                          <textarea
                            rows={part.marks >= 3 ? 5 : 2}
                            value={studentAns}
                            onChange={(e) =>
                              setCqAnswers((prev) => ({
                                ...prev,
                                [q.id]: {
                                  ...(prev[q.id] ?? {}),
                                  [part.label]: e.target.value,
                                },
                              }))
                            }
                            placeholder={`(${part.label}) এর উত্তর এখানে লেখো (সূত্র, ধাপ ও এককসহ)...`}
                            className="w-full rounded-xl border border-[#D4CBB9] bg-[#FCF9F2] px-3.5 py-2.5 text-[14px] text-[#1C1B18] placeholder:text-[#968E80] focus:outline-none focus:border-[#14533C] resize-y"
                          />
                        ) : (
                          <div className="space-y-2.5 pt-1">
                            <div className="rounded-lg bg-[#FCF9F2] border border-[#E5DEC9] p-3">
                              <div className="text-[11px] font-semibold text-[#847E72] mb-1">
                                তোমার লেখা উত্তর:
                              </div>
                              <p className="text-[13.5px] text-[#1C1B18] whitespace-pre-wrap">
                                {studentAns.trim() || "(উত্তর লেখা হয়নি)"}
                              </p>
                            </div>

                            {partScore?.feedback && (
                              <div className="rounded-lg bg-[#F8E9E6]/65 border border-[#B8432E]/20 px-3 py-2 text-[13px] text-[#7D2B1B]">
                                <strong>পরীক্ষকের মন্তব্য:</strong>{" "}
                                <MathText text={partScore.feedback} inlineOnly />
                              </div>
                            )}

                            <div className="rounded-lg bg-[#E6F0EB]/65 border border-[#14533C]/20 p-3">
                              <div className="text-[11px] font-semibold text-[#14533C] mb-1">
                                বোর্ড আদর্শ উত্তর (Model Answer):
                              </div>
                              <RichText
                                text={part.modelAnswer}
                                className="text-[13.5px] text-[#1C1B18]"
                              />
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>

        {/* Bottom Submit CTA when in progress */}
        {!isCompleted && (
          <div className="rounded-2xl border border-[#DCD4C4] bg-[#FCF9F2] p-5 flex flex-col sm:flex-row items-center justify-between gap-4">
            <div className="text-[14px] text-[#545047]">
              সব প্রশ্নের উত্তর যাচাই করে খাতা জমা দাও — AI পরীক্ষক সাথে সাথে তোমার খাতা দেখে দেবে।
            </div>
            <button
              type="button"
              disabled={submitting}
              onClick={handleSubmitExam}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl bg-[#14533C] text-[#FCF9F2] font-semibold text-[15px] hover:bg-[#0F412E] disabled:opacity-60 shadow-sm cursor-pointer"
            >
              {submitting ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <CheckCircle2 className="h-4 w-4" />
              )}
              <span>{submitting ? "খাতা মূল্যায়ন চলছে..." : "খাতা জমা দাও ও রেজাল্ট দেখো"}</span>
            </button>
          </div>
        )}
      </div>
    );
  }

  // ========================================================
  // RENDER: EXAM GENERATOR STUDIO + ARCHIVE
  // ========================================================
  return (
    <div className="space-y-7 pb-20 lg:pb-10">
      <div>
        <div className="text-[12px] font-mono-tech uppercase tracking-wider text-[#14533C] font-semibold">
          HSC 2027 AI EXAM STUDIO
        </div>
        <h1 className="font-display text-3xl font-semibold text-[#1C1B18] mt-1">
          পরীক্ষাগার (মডেল টেস্ট ও মূল্যায়ন)
        </h1>
        <p className="text-[14px] text-[#545047] mt-1">
          তোমার সংরক্ষিত নোট বেছে নাও — AI সাথে সাথে বোর্ড স্ট্যান্ডার্ড MCQ ও সৃজনশীল (CQ) প্রশ্নপত্র তৈরি করে পরীক্ষা নেবে।
        </p>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-7 items-start">
        {/* Left: Exam Builder Form (7 cols) */}
        <form
          onSubmit={handleGenerateExam}
          className="xl:col-span-7 rounded-2xl border border-[#DCD4C4] bg-[#FCF9F2] p-6 space-y-5 exam-sheet-border"
        >
          <div className="flex items-center justify-between border-b border-[#ECE6D9] pb-4">
            <div className="flex items-center gap-2.5">
              <div className="h-9 w-9 rounded-xl bg-[#14533C] text-[#FCF9F2] flex items-center justify-center">
                <ClipboardCheck className="h-5 w-5" />
              </div>
              <div>
                <h2 className="font-display text-xl font-semibold text-[#1C1B18]">
                  নতুন পরীক্ষা তৈরি করো
                </h2>
                <p className="text-[12px] text-[#545047]">
                  নোট থেকে প্রশ্ন ও আদর্শ উত্তর তৈরি হবে
                </p>
              </div>
            </div>
          </div>

          {genError && (
            <div className="rounded-xl bg-[#F8E9E6] border border-[#B8432E]/30 px-4 py-3 text-[13px] text-[#9C3522] flex items-start gap-2">
              <AlertCircle className="h-4 w-4 mt-0.5 shrink-0" />
              <span>{genError}</span>
            </div>
          )}

          {/* Subject Picker */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-[12px] font-semibold text-[#545047] mb-1.5">
                বিষয় নির্বাচন করো
              </label>
              <select
                value={subjectId}
                onChange={(e) => {
                  setSubjectId(Number(e.target.value));
                  setSelectedNoteIds([]);
                }}
                className="w-full rounded-xl border border-[#D4CBB9] bg-[#F6F2E9] px-3.5 py-2.5 text-[14px] focus:outline-none focus:border-[#14533C]"
              >
                {subjects.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.nameBn} ({toBnDigits(s.noteCount)}টি নোট)
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[12px] font-semibold text-[#545047] mb-1.5">
                প্রশ্নের মান (Difficulty)
              </label>
              <select
                value={difficulty}
                onChange={(e) => setDifficulty(e.target.value as ExamDifficulty)}
                className="w-full rounded-xl border border-[#D4CBB9] bg-[#F6F2E9] px-3.5 py-2.5 text-[14px] focus:outline-none focus:border-[#14533C]"
              >
                <option value="standard">Standard · HSC বোর্ড স্ট্যান্ডার্ড (২০২৭)</option>
                <option value="advanced">Advanced · গভীর কনসেপ্ট ও মাল্টি-স্টেপ</option>
                <option value="buet">BUET-level · বুয়েট অ্যাডমিশন স্ট্যান্ডার্ড</option>
                <option value="medical">Medical-level · মেডিকেল অ্যাডমিশন স্ট্যান্ডার্ড</option>
                <option value="revision">বেসিক দ্রুত রিভিশন</option>
              </select>
            </div>
          </div>

          {/* Presentation Mode Selector */}
          <div>
            <label className="block text-[12px] font-semibold text-[#545047] mb-1.5">
              প্রশ্নের উপস্থাপন ধরন (Text / Diagram / Graph Mix)
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              {[
                {
                  id: "auto" as const,
                  title: "বুদ্ধিমান মিশ্রণ (Auto)",
                  desc: "টপিক বুঝে টেক্সট, ডায়াগ্রাম, গ্রাফ ও সমীকরণ",
                },
                {
                  id: "text_only" as const,
                  title: "শুধু টেক্সট ও সমীকরণ",
                  desc: "কোনো ডায়াগ্রাম বা গ্রাফ ছাড়া",
                },
                {
                  id: "visual_priority" as const,
                  title: "ডায়াগ্রাম ও গ্রাফ প্রাধান্য",
                  desc: "প্রয়োজনীয় চিত্র ও গ্রাফসহ সমস্যা",
                },
              ].map((pm) => (
                <button
                  key={pm.id}
                  type="button"
                  onClick={() => setPresentationMode(pm.id)}
                  className={`p-2.5 rounded-xl border text-left transition-all cursor-pointer ${
                    presentationMode === pm.id
                      ? "border-[#14533C] bg-[#E6F0EB] text-[#14533C]"
                      : "border-[#DCD4C4] bg-[#F6F2E9] text-[#545047] hover:bg-[#EFEAE0]"
                  }`}
                >
                  <div className="text-[13px] font-semibold">{pm.title}</div>
                  <div className="text-[11px] opacity-80 mt-0.5">{pm.desc}</div>
                </button>
              ))}
            </div>
          </div>

          {/* Note Multi-Selector */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="text-[12px] font-semibold text-[#545047]">
                কোন কোন নোট থেকে প্রশ্ন হবে? ({toBnDigits(selectedNoteIds.length)}/{toBnDigits(subjectNotes.length)} নির্বাচিত)
              </label>
              {subjectNotes.length > 0 && (
                <button
                  type="button"
                  onClick={() =>
                    setSelectedNoteIds(
                      selectedNoteIds.length === subjectNotes.length
                        ? []
                        : subjectNotes.map((n) => n.id)
                    )
                  }
                  className="text-[12px] font-semibold text-[#14533C] hover:underline cursor-pointer"
                >
                  {selectedNoteIds.length === subjectNotes.length
                    ? "সব বাদ দাও"
                    : "সব নোট বেছে নাও"}
                </button>
              )}
            </div>

            {subjectNotes.length === 0 ? (
              <div className="rounded-xl border border-dashed border-[#D4CBB9] bg-[#F6F2E9] p-4 text-[13px] text-[#7D5512]">
                এই বিষয়ে এখনো কোনো নোট নেই। অন্য একটি বিষয় বেছে নাও অথবা &ldquo;তথ্য ভাণ্ডার&rdquo;-এ নোট যোগ করো।
              </div>
            ) : (
              <div className="max-h-44 overflow-y-auto space-y-1.5 pr-1">
                {subjectNotes.map((n) => {
                  const checked = selectedNoteIds.includes(n.id);
                  return (
                    <label
                      key={n.id}
                      className={`flex items-start gap-2.5 p-2.5 rounded-xl border cursor-pointer transition-colors ${
                        checked
                          ? "bg-[#E6F0EB]/70 border-[#14533C]/40"
                          : "bg-[#F6F2E9] border-[#E2DAC8] hover:bg-[#EFEAE0]"
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleNoteSelection(n.id)}
                        className="mt-1 accent-[#14533C]"
                      />
                      <div className="min-w-0">
                        <div className="text-[13.5px] font-semibold text-[#1C1B18] truncate">
                          {n.title}
                        </div>
                        <div className="text-[11.5px] text-[#545047]">{n.chapter}</div>
                      </div>
                    </label>
                  );
                })}
              </div>
            )}
          </div>

          {/* Exam Format Selector */}
          <div>
            <label className="block text-[12px] font-semibold text-[#545047] mb-1.5">
              পরীক্ষার ধরন
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              {[
                {
                  id: "mcq" as const,
                  title: "শুধু MCQ",
                  desc: "OMR বহুনির্বাচনি",
                },
                {
                  id: "cq" as const,
                  title: "শুধু সৃজনশীল (CQ)",
                  desc: "উদ্দীপক + ক, খ, গ, ঘ",
                },
                {
                  id: "combined" as const,
                  title: "সমন্বিত মডেল টেস্ট",
                  desc: "MCQ + সৃজনশীল একসাথে",
                },
              ].map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setExamType(opt.id)}
                  className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
                    examType === opt.id
                      ? "border-[#14533C] bg-[#E6F0EB] text-[#14533C]"
                      : "border-[#DCD4C4] bg-[#F6F2E9] text-[#545047] hover:bg-[#EFEAE0]"
                  }`}
                >
                  <div className="text-[14px] font-semibold">{opt.title}</div>
                  <div className="text-[11.5px] opacity-80 mt-0.5">{opt.desc}</div>
                </button>
              ))}
            </div>
          </div>

          {/* Counts & Language */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            {examType !== "cq" && (
              <div>
                <label className="block text-[12px] font-semibold text-[#545047] mb-1.5">
                  MCQ সংখ্যা: <strong className="text-[#14533C]">{toBnDigits(mcqCount)}টি</strong>
                </label>
                <input
                  type="range"
                  min={4}
                  max={20}
                  step={1}
                  value={mcqCount}
                  onChange={(e) => setMcqCount(Number(e.target.value))}
                  className="w-full accent-[#14533C]"
                />
              </div>
            )}

            {examType !== "mcq" && (
              <div>
                <label className="block text-[12px] font-semibold text-[#545047] mb-1.5">
                  সৃজনশীল (CQ): <strong className="text-[#14533C]">{toBnDigits(cqCount)}টি</strong>
                </label>
                <input
                  type="range"
                  min={1}
                  max={3}
                  step={1}
                  value={cqCount}
                  onChange={(e) => setCqCount(Number(e.target.value))}
                  className="w-full accent-[#14533C]"
                />
              </div>
            )}

            <div>
              <label className="block text-[12px] font-semibold text-[#545047] mb-1.5">
                প্রশ্নের ভাষা
              </label>
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => setLanguage("bn")}
                  className={`py-2 rounded-lg text-[13px] font-semibold border cursor-pointer ${
                    language === "bn"
                      ? "bg-[#1C1B18] text-[#FCF9F2] border-[#1C1B18]"
                      : "bg-[#F6F2E9] text-[#545047] border-[#DCD4C4]"
                  }`}
                >
                  বাংলা
                </button>
                <button
                  type="button"
                  onClick={() => setLanguage("en")}
                  className={`py-2 rounded-lg text-[13px] font-semibold border cursor-pointer ${
                    language === "en"
                      ? "bg-[#1C1B18] text-[#FCF9F2] border-[#1C1B18]"
                      : "bg-[#F6F2E9] text-[#545047] border-[#DCD4C4]"
                  }`}
                >
                  English
                </button>
              </div>
            </div>
          </div>

          {/* Optional Custom Focus */}
          <div>
            <label className="block text-[12px] font-semibold text-[#545047] mb-1.5">
              বিশেষ নির্দেশনা (ঐচ্ছিক)
            </label>
            <input
              type="text"
              value={customFocus}
              onChange={(e) => setCustomFocus(e.target.value)}
              placeholder="যেমন: গাণিতিক সমস্যা বেশি দাও, অথবা শুধু নদী-নৌকা ও ডট গুণন থেকে প্রশ্ন করো"
              className="w-full rounded-xl border border-[#D4CBB9] bg-[#F6F2E9] px-3.5 py-2.5 text-[14px] placeholder:text-[#8C8577] focus:outline-none focus:border-[#14533C]"
            />
          </div>

          {generating && genStatus && (
            <div className="rounded-xl bg-[#E6F0EB] border border-[#14533C]/25 px-4 py-3 flex items-center gap-3 text-[13.5px] font-medium text-[#14533C]">
              <Loader2 className="h-4 w-4 animate-spin shrink-0" />
              <span>{genStatus}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={generating || subjectNotes.length === 0}
            className="w-full inline-flex items-center justify-center gap-2 px-5 py-3.5 rounded-xl bg-[#14533C] text-[#FCF9F2] font-semibold text-[15px] hover:bg-[#0F412E] disabled:opacity-50 shadow-sm transition-all cursor-pointer"
          >
            {generating ? (
              <Loader2 className="h-5 w-5 animate-spin" />
            ) : (
              <Play className="h-4 w-4 fill-current" />
            )}
            <span>
              {generating ? "প্রশ্নপত্র তৈরি হচ্ছে..." : "প্রশ্নপত্র তৈরি করো ও পরীক্ষা শুরু করো"}
            </span>
          </button>
        </form>

        {/* Right: Exam History Archive (5 cols) */}
        <div className="xl:col-span-5 rounded-2xl border border-[#DCD4C4] bg-[#FCF9F2] p-5 sm:p-6">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-2">
              <FileText className="h-4 w-4 text-[#14533C]" />
              <h2 className="font-display text-lg font-semibold text-[#1C1B18]">
                পূর্ববর্তী পরীক্ষা ও খাতা
              </h2>
            </div>
            <span className="font-mono-tech text-[12px] text-[#847E72]">
              {toBnDigits(exams.length)}টি
            </span>
          </div>

          {loadingExams ? (
            <div className="space-y-3">
              {[1, 2, 3].map((k) => (
                <div key={k} className="h-20 rounded-xl bg-[#ECE6D9]/70 animate-pulse" />
              ))}
            </div>
          ) : exams.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[#CFC6B5] bg-[#F6F2E9] p-8 text-center text-[13px] text-[#545047]">
              বাম পাশ থেকে তোমার প্রথম মডেল টেস্ট তৈরি করো! তোমার সব পরীক্ষার খাতা ও নম্বর এখানে স্থায়ীভাবে সংরক্ষিত থাকবে।
            </div>
          ) : (
            <div className="space-y-3 max-h-[600px] overflow-y-auto pr-1">
              {exams.map((ex) => {
                const sub = ex.subjectId ? subjectMap.get(ex.subjectId) : undefined;
                const pct =
                  ex.status === "completed" && ex.obtainedMarks !== null && ex.totalMarks > 0
                    ? Math.round((ex.obtainedMarks / ex.totalMarks) * 100)
                    : null;
                const grade = pct !== null ? getHscGrade(pct) : null;

                return (
                  <div
                    key={ex.id}
                    onClick={() => openExamById(ex.id)}
                    className="group rounded-xl border border-[#E2DAC8] bg-[#F6F2E9]/70 hover:bg-[#EFEAE0] p-4 transition-colors cursor-pointer"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <h3 className="font-semibold text-[14.5px] text-[#1C1B18] leading-snug">
                          {ex.title}
                        </h3>
                        <div className="text-[12px] text-[#545047] flex flex-wrap items-center gap-1.5 mt-1">
                          <span>{sub?.nameBn ?? "বিজ্ঞান"}</span>
                          <span>·</span>
                          <span className="uppercase font-mono-tech text-[11px]">
                            {ex.examType}
                          </span>
                          <span>·</span>
                          <span>{DIFFICULTY_LABELS_BN[ex.difficulty] ?? ex.difficulty}</span>
                          <span>·</span>
                          <span>{formatShortDateBn(ex.createdAt)}</span>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        {grade && ex.obtainedMarks !== null ? (
                          <div className="text-right">
                            <span
                              className={`inline-block font-mono-tech text-[11px] font-bold px-2 py-0.5 rounded ${
                                grade.tone === "emerald"
                                  ? "bg-[#E6F0EB] text-[#14533C]"
                                  : grade.tone === "ochre"
                                    ? "bg-[#F6EEDC] text-[#9A6818]"
                                    : "bg-[#F8E9E6] text-[#B8432E]"
                              }`}
                            >
                              {grade.grade}
                            </span>
                            <div className="font-mono-tech text-[12px] text-[#1C1B18] mt-0.5">
                              {toBnDigits(ex.obtainedMarks)}/{toBnDigits(ex.totalMarks)}
                            </div>
                          </div>
                        ) : (
                          <span className="text-[11px] font-semibold px-2.5 py-1 rounded-full bg-[#F6EEDC] text-[#9A6818]">
                            চালিয়ে যাও
                          </span>
                        )}
                        <button
                          type="button"
                          onClick={(e) => handleDeleteExam(ex.id, e)}
                          title="মুছে ফেলো"
                          className="p-1.5 rounded-lg text-[#847E72] opacity-0 group-hover:opacity-100 hover:bg-[#F8E9E6] hover:text-[#B8432E] transition-all cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
