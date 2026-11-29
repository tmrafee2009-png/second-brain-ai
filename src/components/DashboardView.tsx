import React, { useState } from "react";
import {
  ArrowRight,
  BookMarked,
  Calendar,
  CheckCircle2,
  ClipboardCheck,
  Flame,
  Plus,
  Sparkles,
  Target,
  TrendingUp,
} from "lucide-react";
import type { BootstrapData, SubjectWithStats } from "../types";
import { api } from "../api";
import {
  daysUntilDate,
  formatShortDateBn,
  getHscGrade,
  toBnDigits,
} from "../utils/format";

interface DashboardViewProps {
  bootstrap: BootstrapData;
  onRefresh: () => Promise<void>;
  onOpenVault: (subjectId?: number) => void;
  onStartExamBuilder: (opts?: { subjectId?: number; focus?: string }) => void;
  onOpenExam: (examId: number) => void;
  onOpenTutor: (subjectId?: number) => void;
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  bootstrap,
  onRefresh,
  onOpenVault,
  onStartExamBuilder,
  onOpenExam,
  onOpenTutor,
}) => {
  const { settings, subjects, stats, recentExams, weakTopics } = bootstrap;
  const daysLeft = daysUntilDate(settings.targetExamDate);

  // Quick capture note state
  const [quickSubjectId, setQuickSubjectId] = useState<number>(subjects[0]?.id ?? 1);
  const [quickChapter, setQuickChapter] = useState("");
  const [quickTitle, setQuickTitle] = useState("");
  const [quickContent, setQuickContent] = useState("");
  const [savingQuick, setSavingQuick] = useState(false);
  const [quickSavedMsg, setQuickSavedMsg] = useState<string | null>(null);

  // Target exam date editor
  const [editingDate, setEditingDate] = useState(false);
  const [dateInput, setDateInput] = useState(settings.targetExamDate);

  const subjectMap = new Map<number, SubjectWithStats>(
    subjects.map((s) => [s.id, s])
  );

  async function handleQuickSave(e: React.FormEvent) {
    e.preventDefault();
    if (!quickTitle.trim() || !quickContent.trim()) return;
    setSavingQuick(true);
    setQuickSavedMsg(null);
    try {
      await api.createNote({
        subjectId: quickSubjectId,
        chapter: quickChapter.trim() || "সাধারণ নোট",
        title: quickTitle.trim(),
        content: quickContent.trim(),
        tags: ["দ্রুত নোট"],
      });
      setQuickTitle("");
      setQuickChapter("");
      setQuickContent("");
      setQuickSavedMsg("নোটটি তোমার সেকেন্ড ব্রেইনে সংরক্ষিত হয়েছে!");
      await onRefresh();
      setTimeout(() => setQuickSavedMsg(null), 4000);
    } finally {
      setSavingQuick(false);
    }
  }

  async function handleSaveDate() {
    if (!dateInput) return;
    await api.updateSettings({ targetExamDate: dateInput });
    setEditingDate(false);
    await onRefresh();
  }

  return (
    <div className="space-y-8 pb-20 lg:pb-10">
      {/* Editorial Hero Masthead */}
      <section className="relative rounded-2xl border border-[#DCD4C4] bg-[#FCF9F2] p-6 sm:p-8 paper-grid overflow-hidden animate-rise">
        <div className="relative z-10 flex flex-col xl:flex-row xl:items-end justify-between gap-6">
          <div className="max-w-2xl">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#E6F0EB] border border-[#14533C]/15 text-[#14533C] text-[12px] font-semibold">
              <Sparkles className="h-3.5 w-3.5" />
              <span>HSC ২০২৭ বিজ্ঞান · বাংলা ভার্সন সেকেন্ড ব্রেইন</span>
            </div>
            <h1 className="font-display text-3xl sm:text-4xl font-semibold text-[#1C1B18] mt-3 tracking-tight leading-[1.15]">
              স্বাগতম, {settings.studentName} — আজকের প্রস্তুতি শুরু হোক।
            </h1>
            <p className="text-[#545047] text-[15px] mt-2.5 leading-relaxed">
              তোমার সব পড়ার তথ্য, সূত্র ও খাতার ছবি এখানে গুছিয়ে রাখো। AI তোমার নিজের নোট থেকেই বোর্ড স্ট্যান্ডার্ড{" "}
              <span className="font-semibold text-[#1C1B18]">সৃজনশীল (CQ)</span> ও{" "}
              <span className="font-semibold text-[#1C1B18]">বহুনির্বাচনি (MCQ)</span>{" "}
              পরীক্ষা নেবে এবং খাতা মূল্যায়ন করে দুর্বল জায়গাগুলো চিহ্নিত করে দেবে।
            </p>

            <div className="flex flex-wrap items-center gap-3 mt-5">
              <button
                type="button"
                onClick={() => onStartExamBuilder()}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#14533C] text-[#FCF9F2] font-semibold text-[14px] hover:bg-[#0F412E] active:scale-[0.99] transition-all shadow-sm cursor-pointer"
              >
                <ClipboardCheck className="h-4 w-4" />
                <span>নতুন পরীক্ষা দাও</span>
              </button>
              <button
                type="button"
                onClick={() => onOpenVault()}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#FCF9F2] border border-[#CFC6B5] text-[#1C1B18] font-semibold text-[14px] hover:bg-[#EFE9DC] transition-colors cursor-pointer"
              >
                <BookMarked className="h-4 w-4 text-[#14533C]" />
                <span>তথ্য ভাণ্ডার দেখো</span>
              </button>
              <button
                type="button"
                onClick={() => onOpenTutor()}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-[#14533C] font-semibold text-[14px] hover:bg-[#E6F0EB]/70 transition-colors cursor-pointer"
              >
                <span>AI টিউটরকে প্রশ্ন করো</span>
                <ArrowRight className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* Right Masthead Metrics Plaque */}
          <div className="grid grid-cols-2 sm:grid-cols-4 xl:grid-cols-2 gap-3 shrink-0 xl:w-[300px]">
            <div className="rounded-xl bg-[#F6F2E9] border border-[#DCD4C4] p-3.5">
              <div className="text-[11px] text-[#847E72] font-medium">সংরক্ষিত নোট</div>
              <div className="font-mono-tech text-2xl font-semibold text-[#1C1B18] mt-1">
                {toBnDigits(stats.totalNotes)}
              </div>
            </div>
            <div className="rounded-xl bg-[#F6F2E9] border border-[#DCD4C4] p-3.5">
              <div className="text-[11px] text-[#847E72] font-medium">সম্পন্ন পরীক্ষা</div>
              <div className="font-mono-tech text-2xl font-semibold text-[#14533C] mt-1">
                {toBnDigits(stats.completedExams)}
              </div>
            </div>
            <div className="rounded-xl bg-[#F6F2E9] border border-[#DCD4C4] p-3.5">
              <div className="text-[11px] text-[#847E72] font-medium">গড় নম্বর</div>
              <div className="font-mono-tech text-2xl font-semibold text-[#B07A22] mt-1">
                {stats.avgScorePercent !== null
                  ? `${toBnDigits(stats.avgScorePercent)}%`
                  : "—"}
              </div>
            </div>
            <div className="rounded-xl bg-[#F8E9E6]/80 border border-[#B8432E]/25 p-3.5">
              <div className="flex items-center justify-between gap-1">
                <span className="text-[11px] text-[#9C3522] font-medium">HSC বাকি</span>
                <button
                  type="button"
                  onClick={() => setEditingDate((v) => !v)}
                  title="তারিখ পরিবর্তন"
                  className="text-[#9C3522] hover:opacity-75 cursor-pointer"
                >
                  <Calendar className="h-3.5 w-3.5" />
                </button>
              </div>
              {editingDate ? (
                <div className="mt-1 flex items-center gap-1">
                  <input
                    type="date"
                    value={dateInput}
                    onChange={(e) => setDateInput(e.target.value)}
                    className="w-full text-[11px] bg-white border border-[#DCD4C4] rounded px-1 py-0.5"
                  />
                  <button
                    type="button"
                    onClick={handleSaveDate}
                    className="text-[11px] px-1.5 py-0.5 rounded bg-[#B8432E] text-white cursor-pointer"
                  >
                    ✓
                  </button>
                </div>
              ) : (
                <div className="font-mono-tech text-2xl font-semibold text-[#B8432E] mt-1">
                  {toBnDigits(daysLeft)}
                  <span className="text-[12px] font-sans font-normal ml-1">দিন</span>
                </div>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Asymmetric Two-Column Workspace */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-7">
        {/* Left Main Column (7 cols) */}
        <div className="xl:col-span-7 space-y-7">
          {/* Quick Capture Into Second Brain */}
          <div className="rounded-2xl border border-[#DCD4C4] bg-[#FCF9F2] p-5 sm:p-6 animate-rise stagger-1">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h2 className="font-display text-xl font-semibold text-[#1C1B18]">
                  দ্রুত তথ্য সংরক্ষণ
                </h2>
                <p className="text-[13px] text-[#545047]">
                  নতুন সূত্র, সংজ্ঞা বা ক্লাস নোট সাথে সাথে সেকেন্ড ব্রেইনে জমা রাখো
                </p>
              </div>
              <span className="text-[11px] font-mono-tech uppercase tracking-wider px-2.5 py-1 rounded-md bg-[#ECE6D9] text-[#545047]">
                Quick Capture
              </span>
            </div>

            <form onSubmit={handleQuickSave} className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <select
                  value={quickSubjectId}
                  onChange={(e) => setQuickSubjectId(Number(e.target.value))}
                  className="rounded-xl border border-[#D4CBB9] bg-[#F6F2E9] px-3.5 py-2.5 text-[14px] text-[#1C1B18] focus:outline-none focus:border-[#14533C]"
                >
                  {subjects.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.nameBn} ({s.code})
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  value={quickChapter}
                  onChange={(e) => setQuickChapter(e.target.value)}
                  placeholder="অধ্যায় (যেমন: অধ্যায় ৩ — গতিবিদ্যা)"
                  className="rounded-xl border border-[#D4CBB9] bg-[#F6F2E9] px-3.5 py-2.5 text-[14px] text-[#1C1B18] placeholder:text-[#8C8577] focus:outline-none focus:border-[#14533C]"
                />
              </div>

              <input
                type="text"
                value={quickTitle}
                onChange={(e) => setQuickTitle(e.target.value)}
                placeholder="নোটের শিরোনাম (যেমন: প্রাসের সর্বোচ্চ উচ্চতা ও পাল্লার সূত্র)"
                required
                className="w-full rounded-xl border border-[#D4CBB9] bg-[#F6F2E9] px-3.5 py-2.5 text-[14px] text-[#1C1B18] placeholder:text-[#8C8577] focus:outline-none focus:border-[#14533C]"
              />

              <textarea
                rows={3}
                value={quickContent}
                onChange={(e) => setQuickContent(e.target.value)}
                placeholder="এখানে তোমার নোট, সূত্র, বিক্রিয়া বা গুরুত্বপূর্ণ তথ্য লেখো..."
                required
                className="w-full rounded-xl border border-[#D4CBB9] bg-[#F6F2E9] px-3.5 py-2.5 text-[14px] text-[#1C1B18] placeholder:text-[#8C8577] focus:outline-none focus:border-[#14533C] resize-y"
              />

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                {quickSavedMsg ? (
                  <div className="flex items-center gap-1.5 text-[13px] font-medium text-[#14533C]">
                    <CheckCircle2 className="h-4 w-4" />
                    <span>{quickSavedMsg}</span>
                  </div>
                ) : (
                  <span className="text-[12px] text-[#847E72]">
                    ছবি থেকে নোট স্ক্যান করতে &ldquo;তথ্য ভাণ্ডার&rdquo;-এ যাও
                  </span>
                )}
                <button
                  type="submit"
                  disabled={savingQuick}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#1C1B18] text-[#FCF9F2] text-[13px] font-semibold hover:bg-[#14533C] disabled:opacity-50 transition-colors cursor-pointer"
                >
                  <Plus className="h-4 w-4" />
                  <span>{savingQuick ? "সংরক্ষণ হচ্ছে..." : "ব্রেইনে সেভ করো"}</span>
                </button>
              </div>
            </form>
          </div>

          {/* HSC 2027 Science Subject Matrix */}
          <div className="animate-rise stagger-2">
            <div className="flex items-end justify-between mb-3.5">
              <div>
                <h2 className="font-display text-xl font-semibold text-[#1C1B18]">
                  বিষয়ভিত্তিক প্রস্তুতি (HSC বিজ্ঞান)
                </h2>
                <p className="text-[13px] text-[#545047]">
                  প্রতিটি বিষয়ের বোর্ড কোড, সংরক্ষিত নোট এবং গড় স্কোর
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              {subjects.map((sub) => (
                <div
                  key={sub.id}
                  className="group rounded-2xl border border-[#DCD4C4] bg-[#FCF9F2] p-4 hover:border-[#14533C]/50 transition-all flex flex-col justify-between"
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span
                          className="h-3 w-3 rounded-full shrink-0"
                          style={{ backgroundColor: sub.accent }}
                        />
                        <h3 className="font-semibold text-[15px] text-[#1C1B18] truncate">
                          {sub.nameBn}
                        </h3>
                      </div>
                      <span className="font-mono-tech text-[11px] px-2 py-0.5 rounded bg-[#EFEAE0] text-[#545047] shrink-0">
                        {sub.code}
                      </span>
                    </div>

                    <div className="mt-3 flex items-center gap-4 text-[12px] text-[#545047]">
                      <span>নোট: {toBnDigits(sub.noteCount)}টি</span>
                      <span>পরীক্ষা: {toBnDigits(sub.examCount)}টি</span>
                      <span>
                        গড়:{" "}
                        <strong className="text-[#1C1B18]">
                          {sub.avgPercent !== null ? `${toBnDigits(sub.avgPercent)}%` : "—"}
                        </strong>
                      </span>
                    </div>

                    {/* Progress hairline */}
                    <div className="mt-2.5 h-1.5 w-full rounded-full bg-[#ECE6D9] overflow-hidden">
                      <div
                        className="h-full rounded-full transition-all duration-500"
                        style={{
                          width: `${sub.avgPercent ?? (sub.noteCount > 0 ? 18 : 0)}%`,
                          backgroundColor: sub.accent,
                        }}
                      />
                    </div>
                  </div>

                  <div className="mt-3.5 pt-3 border-t border-[#ECE6D9] flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => onOpenVault(sub.id)}
                      className="text-[12px] font-semibold text-[#545047] hover:text-[#14533C] transition-colors cursor-pointer"
                    >
                      নোট দেখো ({toBnDigits(sub.noteCount)})
                    </button>
                    <button
                      type="button"
                      onClick={() => onStartExamBuilder({ subjectId: sub.id })}
                      className="inline-flex items-center gap-1 text-[12px] font-semibold text-[#14533C] hover:underline cursor-pointer"
                    >
                      <span>পরীক্ষা দাও</span>
                      <ArrowRight className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Right Editorial Sidebar (5 cols) */}
        <div className="xl:col-span-5 space-y-7">
          {/* Weak Topics Radar */}
          <div className="rounded-2xl border border-[#DCD4C4] bg-[#FCF9F2] p-5 sm:p-6 animate-rise stagger-2">
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2">
                <Target className="h-4 w-4 text-[#B8432E]" />
                <h2 className="font-display text-lg font-semibold text-[#1C1B18]">
                  দুর্বল টপিক রাডার
                </h2>
              </div>
              <span className="text-[11px] font-mono-tech text-[#847E72]">
                FOCUS LIST
              </span>
            </div>

            {weakTopics.length === 0 ? (
              <div className="rounded-xl bg-[#F6F2E9] border border-dashed border-[#D4CBB9] p-4 text-[13px] text-[#545047] leading-relaxed">
                তুমি পরীক্ষা দেওয়া শুরু করলে যেসব টপিকে ৭০%-এর কম নম্বর পাবে, সেগুলো স্বয়ংক্রিয়ভাবে এখানে তালিকাভুক্ত হবে যেন দ্রুত রিভিশন দিতে পারো।
              </div>
            ) : (
              <div className="space-y-2.5">
                {weakTopics.map((wt, i) => (
                  <div
                    key={i}
                    className="rounded-xl bg-[#F8E9E6]/60 border border-[#B8432E]/20 p-3.5 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="font-semibold text-[14px] text-[#1C1B18] truncate">
                        {wt.topic}
                      </div>
                      <div className="text-[12px] text-[#7A3527] mt-0.5">
                        {wt.subjectNameBn} · {toBnDigits(wt.misses)}টি প্রশ্নে দুর্বলতা
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        onStartExamBuilder({
                          subjectId: wt.subjectId ?? undefined,
                          focus: wt.topic,
                        })
                      }
                      className="shrink-0 px-3 py-1.5 rounded-lg bg-[#B8432E] text-[#FCF9F2] text-[12px] font-semibold hover:bg-[#973423] transition-colors cursor-pointer"
                    >
                      অনুশীলন
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Recent Exams Log */}
          <div className="rounded-2xl border border-[#DCD4C4] bg-[#FCF9F2] p-5 sm:p-6 animate-rise stagger-3">
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2">
                <TrendingUp className="h-4 w-4 text-[#14533C]" />
                <h2 className="font-display text-lg font-semibold text-[#1C1B18]">
                  সাম্প্রতিক পরীক্ষা ও ফলাফল
                </h2>
              </div>
              <button
                type="button"
                onClick={() => onStartExamBuilder()}
                className="text-[12px] font-semibold text-[#14533C] hover:underline cursor-pointer"
              >
                + নতুন পরীক্ষা
              </button>
            </div>

            {recentExams.length === 0 ? (
              <div className="rounded-xl bg-[#F6F2E9] border border-dashed border-[#D4CBB9] p-5 text-center">
                <Flame className="h-7 w-7 text-[#B07A22] mx-auto mb-2" />
                <p className="text-[14px] font-medium text-[#1C1B18]">
                  এখনো কোনো পরীক্ষা দেওয়া হয়নি
                </p>
                <p className="text-[12px] text-[#545047] mt-1">
                  তোমার সংরক্ষিত নোট থেকে প্রথম বোর্ড মডেল টেস্ট শুরু করো!
                </p>
                <button
                  type="button"
                  onClick={() => onStartExamBuilder()}
                  className="mt-3.5 px-4 py-2 rounded-xl bg-[#14533C] text-[#FCF9F2] text-[13px] font-semibold hover:bg-[#0F412E] cursor-pointer"
                >
                  প্রথম পরীক্ষা শুরু করো
                </button>
              </div>
            ) : (
              <div className="space-y-3">
                {recentExams.map((ex) => {
                  const sub = ex.subjectId ? subjectMap.get(ex.subjectId) : undefined;
                  const pct =
                    ex.status === "completed" && ex.obtainedMarks !== null && ex.totalMarks > 0
                      ? Math.round((ex.obtainedMarks / ex.totalMarks) * 100)
                      : null;
                  const gradeInfo = pct !== null ? getHscGrade(pct) : null;

                  return (
                    <button
                      key={ex.id}
                      type="button"
                      onClick={() => onOpenExam(ex.id)}
                      className="w-full text-left rounded-xl border border-[#E5DEC9] bg-[#F6F2E9]/70 hover:bg-[#EFEAE0] p-3.5 transition-colors flex items-center justify-between gap-3 cursor-pointer"
                    >
                      <div className="min-w-0">
                        <div className="font-semibold text-[14px] text-[#1C1B18] truncate">
                          {ex.title}
                        </div>
                        <div className="text-[12px] text-[#545047] flex flex-wrap items-center gap-2 mt-1">
                          <span>{sub?.nameBn ?? "সমন্বিত"}</span>
                          <span>·</span>
                          <span className="uppercase font-mono-tech text-[11px]">
                            {ex.examType}
                          </span>
                          <span>·</span>
                          <span>{formatShortDateBn(ex.createdAt)}</span>
                        </div>
                      </div>
                      {gradeInfo && ex.obtainedMarks !== null ? (
                        <div className="text-right shrink-0">
                          <div
                            className={`inline-block font-mono-tech text-[12px] font-bold px-2 py-0.5 rounded ${
                              gradeInfo.tone === "emerald"
                                ? "bg-[#E6F0EB] text-[#14533C]"
                                : gradeInfo.tone === "ochre"
                                  ? "bg-[#F6EEDC] text-[#9A6818]"
                                  : "bg-[#F8E9E6] text-[#B8432E]"
                            }`}
                          >
                            {gradeInfo.grade}
                          </div>
                          <div className="font-mono-tech text-[12px] text-[#1C1B18] mt-0.5">
                            {toBnDigits(ex.obtainedMarks)}/{toBnDigits(ex.totalMarks)}
                          </div>
                        </div>
                      ) : (
                        <span className="shrink-0 text-[11px] font-semibold px-2.5 py-1 rounded-full bg-[#F6EEDC] text-[#9A6818]">
                          চলমান
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
