import React, { useEffect, useState } from "react";
import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Layers,
  Loader2,
  Plus,
  RotateCcw,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import type { FlashcardItem, SubjectWithStats } from "../types";
import { api } from "../api";
import { toBnDigits } from "../utils/format";
import { MathText } from "./MathText";

interface FlashcardsViewProps {
  subjects: SubjectWithStats[];
  initialSubjectId?: number;
  onRefreshBootstrap: () => Promise<void>;
}

const CARD_TYPE_LABELS: Record<FlashcardItem["cardType"], string> = {
  gyanmulok: "জ্ঞানমূলক (১ নম্বর)",
  onudhabon: "অনুধাবনমূলক (২ নম্বর)",
  formula: "সূত্র ও শর্ত",
};

export const FlashcardsView: React.FC<FlashcardsViewProps> = ({
  subjects,
  initialSubjectId,
  onRefreshBootstrap,
}) => {
  const [selectedSubject, setSelectedSubject] = useState<number | "all">(
    initialSubjectId ?? "all"
  );
  const [cards, setCards] = useState<FlashcardItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeIndex, setActiveIndex] = useState(0);
  const [flipped, setFlipped] = useState(false);

  // AI Generate & Manual Add state
  const [generating, setGenerating] = useState(false);
  const [genStatus, setGenStatus] = useState<string | null>(null);
  const [genError, setGenError] = useState<string | null>(null);
  const [showAdd, setShowAdd] = useState(false);
  const [newSubId, setNewSubId] = useState<number>(subjects[0]?.id ?? 1);
  const [newType, setNewType] = useState<FlashcardItem["cardType"]>("gyanmulok");
  const [newFront, setNewFront] = useState("");
  const [newBack, setNewBack] = useState("");

  const subjectMap = new Map(subjects.map((s) => [s.id, s]));

  useEffect(() => {
    if (initialSubjectId) setSelectedSubject(initialSubjectId);
  }, [initialSubjectId]);

  async function loadCards() {
    setLoading(true);
    try {
      const list = await api.getFlashcards(
        selectedSubject === "all" ? undefined : selectedSubject
      );
      setCards(list);
      setActiveIndex(0);
      setFlipped(false);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadCards();
  }, [selectedSubject]);

  const currentCard = cards[activeIndex] ?? null;

  async function markCard(mastery: "learning" | "mastered") {
    if (!currentCard) return;
    const updated = await api.updateFlashcard(currentCard.id, mastery);
    setCards((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
    setFlipped(false);
    if (activeIndex < cards.length - 1) {
      setActiveIndex((i) => i + 1);
    }
    await onRefreshBootstrap();
  }

  async function handleGenerateFromNotes() {
    setGenError(null);
    const targetSub =
      selectedSubject !== "all"
        ? selectedSubject
        : subjects.find((s) => s.noteCount > 0)?.id ?? subjects[0]?.id ?? 1;
    setGenerating(true);
    setGenStatus("তোমার নোট থেকে রিভিশন কার্ড তৈরি হচ্ছে...");
    try {
      await api.generateFlashcards(
        { subjectId: targetSub, count: 6 },
        (msg) => setGenStatus(msg)
      );
      await loadCards();
      await onRefreshBootstrap();
    } catch (err) {
      setGenError(err instanceof Error ? err.message : "কার্ড তৈরি করা যায়নি।");
    } finally {
      setGenerating(false);
      setGenStatus(null);
    }
  }

  async function handleAddManual(e: React.FormEvent) {
    e.preventDefault();
    if (!newFront.trim() || !newBack.trim()) return;
    await api.createFlashcard({
      subjectId: newSubId,
      cardType: newType,
      front: newFront.trim(),
      back: newBack.trim(),
    });
    setNewFront("");
    setNewBack("");
    setShowAdd(false);
    await loadCards();
    await onRefreshBootstrap();
  }

  async function handleDelete(id: number) {
    await api.deleteFlashcard(id);
    await loadCards();
    await onRefreshBootstrap();
  }

  const masteredCount = cards.filter((c) => c.masteryLevel === "mastered").length;

  return (
    <div className="space-y-6 pb-20 lg:pb-10">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <div className="text-[12px] font-mono-tech uppercase tracking-wider text-[#14533C] font-semibold">
            ACTIVE RECALL FLASHCARDS
          </div>
          <h1 className="font-display text-3xl font-semibold text-[#1C1B18] mt-1">
            দ্রুত রিভিশন (জ্ঞানমূলক, অনুধাবন ও সূত্র)
          </h1>
          <p className="text-[14px] text-[#545047] mt-1">
            কার্ডে ক্লিক করে উত্তর মেলাও — ১ ও ২ নম্বরের প্রশ্ন এবং সূত্র মুখস্থ রাখার সেরা উপায়।
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            disabled={generating}
            onClick={handleGenerateFromNotes}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#14533C] text-[#FCF9F2] text-[13.5px] font-semibold hover:bg-[#0F412E] disabled:opacity-50 cursor-pointer"
          >
            {generating ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Sparkles className="h-4 w-4" />
            )}
            <span>নোট থেকে ৬টি AI কার্ড বানাও</span>
          </button>
          <button
            type="button"
            onClick={() => setShowAdd(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-[#CFC6B5] bg-[#FCF9F2] text-[#1C1B18] text-[13.5px] font-semibold hover:bg-[#EFEAE0] cursor-pointer"
          >
            <Plus className="h-4 w-4" />
            <span>নিজে যোগ করো</span>
          </button>
        </div>
      </div>

      {genStatus && (
        <div className="rounded-xl bg-[#E6F0EB] border border-[#14533C]/20 px-4 py-3 text-[13.5px] text-[#14533C] flex items-center gap-2.5">
          <Loader2 className="h-4 w-4 animate-spin" />
          <span>{genStatus}</span>
        </div>
      )}

      {genError && (
        <div className="rounded-xl bg-[#F8E9E6] border border-[#B8432E]/30 px-4 py-3 text-[13.5px] text-[#9C3522]">
          {genError}
        </div>
      )}

      {/* Subject Filter & Mastery Strip */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 overflow-x-auto pb-1">
          <button
            type="button"
            onClick={() => setSelectedSubject("all")}
            className={`shrink-0 px-3.5 py-1.5 rounded-full text-[13px] font-medium cursor-pointer ${
              selectedSubject === "all"
                ? "bg-[#1C1B18] text-[#FCF9F2]"
                : "bg-[#FCF9F2] border border-[#DCD4C4] text-[#545047]"
            }`}
          >
            সব বিষয় ({toBnDigits(cards.length)})
          </button>
          {subjects
            .filter((s) => s.cardCount > 0 || s.noteCount > 0)
            .map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => setSelectedSubject(s.id)}
                className={`shrink-0 px-3.5 py-1.5 rounded-full text-[13px] font-medium cursor-pointer ${
                  selectedSubject === s.id
                    ? "bg-[#14533C] text-[#FCF9F2]"
                    : "bg-[#FCF9F2] border border-[#DCD4C4] text-[#545047]"
                }`}
              >
                {s.nameBn}
              </button>
            ))}
        </div>

        <div className="text-[13px] text-[#545047] font-medium">
          আয়ত্তে এসেছে:{" "}
          <strong className="text-[#14533C]">
            {toBnDigits(masteredCount)}/{toBnDigits(cards.length)}
          </strong>
        </div>
      </div>

      {/* Main Interactive Flashcard Deck */}
      {loading ? (
        <div className="h-72 rounded-2xl bg-[#ECE6D9]/70 animate-pulse" />
      ) : !currentCard ? (
        <div className="rounded-2xl border border-dashed border-[#CFC6B5] bg-[#FCF9F2] p-12 text-center">
          <Layers className="h-9 w-9 text-[#847E72] mx-auto mb-3" />
          <h3 className="font-semibold text-[16px] text-[#1C1B18]">
            এই বিষয়ে এখনো কোনো ফ্ল্যাশকার্ড নেই
          </h3>
          <p className="text-[13.5px] text-[#545047] mt-1">
            উপরের &ldquo;নোট থেকে ৬টি AI কার্ড বানাও&rdquo; বাটনে ক্লিক করে মুহূর্তেই রিভিশন কার্ড তৈরি করো!
          </p>
        </div>
      ) : (
        <div className="max-w-3xl mx-auto space-y-5">
          {/* Interactive Index Card */}
          <div
            onClick={() => setFlipped((f) => !f)}
            className="min-h-[280px] rounded-2xl border-2 border-[#D4CBB9] bg-[#FCF9F2] p-7 sm:p-10 exam-sheet-border flex flex-col justify-between cursor-pointer select-none hover:border-[#14533C]/50 transition-all paper-grid"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="px-2.5 py-0.5 rounded-md bg-[#E6F0EB] text-[#14533C] text-[12px] font-semibold">
                  {CARD_TYPE_LABELS[currentCard.cardType]}
                </span>
                <span className="text-[12px] text-[#545047]">
                  {subjectMap.get(currentCard.subjectId)?.nameBn}
                </span>
              </div>
              <span className="font-mono-tech text-[12px] text-[#847E72]">
                {toBnDigits(activeIndex + 1)} / {toBnDigits(cards.length)}
              </span>
            </div>

            <div className="py-8 text-center">
              {!flipped ? (
                <>
                  <div className="text-[11px] font-mono-tech uppercase tracking-widest text-[#847E72] mb-3">
                    প্রশ্ন · উত্তর দেখতে ক্লিক করো
                  </div>
                  <h2 className="font-bangla-serif text-xl sm:text-2xl font-bold text-[#1C1B18] leading-relaxed">
                    <MathText text={currentCard.front} />
                  </h2>
                </>
              ) : (
                <>
                  <div className="text-[11px] font-mono-tech uppercase tracking-widest text-[#14533C] mb-3">
                    আদর্শ উত্তর
                  </div>
                  <p className="text-[16px] sm:text-[18px] text-[#1C1B18] leading-relaxed whitespace-pre-wrap">
                    <MathText text={currentCard.back} />
                  </p>
                </>
              )}
            </div>

            <div className="flex items-center justify-between text-[12px] text-[#847E72]">
              <span>
                অবস্থা:{" "}
                <strong
                  className={
                    currentCard.masteryLevel === "mastered"
                      ? "text-[#14533C]"
                      : currentCard.masteryLevel === "learning"
                        ? "text-[#B07A22]"
                        : "text-[#545047]"
                  }
                >
                  {currentCard.masteryLevel === "mastered"
                    ? "আয়ত্তে আছে"
                    : currentCard.masteryLevel === "learning"
                      ? "অনুশীলনে আছে"
                      : "নতুন কার্ড"}
                </strong>
              </span>
              <span className="inline-flex items-center gap-1 text-[#14533C] font-medium">
                <RotateCcw className="h-3.5 w-3.5" />
                {flipped ? "প্রশ্ন দেখো" : "উত্তর উল্টে দেখো"}
              </span>
            </div>
          </div>

          {/* Card Controls */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={activeIndex === 0}
                onClick={() => {
                  setActiveIndex((i) => Math.max(0, i - 1));
                  setFlipped(false);
                }}
                className="p-2.5 rounded-xl border border-[#DCD4C4] bg-[#FCF9F2] text-[#1C1B18] disabled:opacity-40 cursor-pointer"
              >
                <ChevronLeft className="h-5 w-5" />
              </button>
              <button
                type="button"
                disabled={activeIndex >= cards.length - 1}
                onClick={() => {
                  setActiveIndex((i) => Math.min(cards.length - 1, i + 1));
                  setFlipped(false);
                }}
                className="p-2.5 rounded-xl border border-[#DCD4C4] bg-[#FCF9F2] text-[#1C1B18] disabled:opacity-40 cursor-pointer"
              >
                <ChevronRight className="h-5 w-5" />
              </button>
            </div>

            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => markCard("learning")}
                className="px-4 py-2.5 rounded-xl border border-[#B07A22]/40 bg-[#F6EEDC] text-[#7D5512] text-[13.5px] font-semibold hover:bg-[#EFE2C2] cursor-pointer"
              >
                আবার দেখতে হবে
              </button>
              <button
                type="button"
                onClick={() => markCard("mastered")}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#14533C] text-[#FCF9F2] text-[13.5px] font-semibold hover:bg-[#0F412E] cursor-pointer"
              >
                <CheckCircle2 className="h-4 w-4" />
                <span>ভালোভাবে পারি</span>
              </button>
              <button
                type="button"
                onClick={() => handleDelete(currentCard.id)}
                title="কার্ড মুছো"
                className="p-2.5 rounded-xl border border-[#DCD4C4] text-[#847E72] hover:bg-[#F8E9E6] hover:text-[#B8432E] cursor-pointer"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Manual Flashcard Modal */}
      {showAdd && (
        <div className="fixed inset-0 z-50 bg-[#1C1B18]/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-lg rounded-2xl bg-[#FCF9F2] border border-[#DCD4C4] shadow-2xl overflow-hidden">
            <div className="px-5 py-4 bg-[#F2ECE0] border-b border-[#DCD4C4] flex items-center justify-between">
              <h3 className="font-display text-lg font-semibold text-[#1C1B18]">
                নতুন রিভিশন ফ্ল্যাশকার্ড
              </h3>
              <button
                type="button"
                onClick={() => setShowAdd(false)}
                className="p-1 text-[#545047] cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleAddManual} className="p-5 space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <select
                  value={newSubId}
                  onChange={(e) => setNewSubId(Number(e.target.value))}
                  className="rounded-xl border border-[#D4CBB9] bg-[#F6F2E9] px-3 py-2 text-[13.5px]"
                >
                  {subjects.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.nameBn}
                    </option>
                  ))}
                </select>
                <select
                  value={newType}
                  onChange={(e) =>
                    setNewType(e.target.value as FlashcardItem["cardType"])
                  }
                  className="rounded-xl border border-[#D4CBB9] bg-[#F6F2E9] px-3 py-2 text-[13.5px]"
                >
                  <option value="gyanmulok">জ্ঞানমূলক (১ নম্বর)</option>
                  <option value="onudhabon">অনুধাবনমূলক (২ নম্বর)</option>
                  <option value="formula">সূত্র ও শর্ত</option>
                </select>
              </div>
              <textarea
                rows={2}
                required
                value={newFront}
                onChange={(e) => setNewFront(e.target.value)}
                placeholder="সামনের দিক (প্রশ্ন বা সূত্রের নাম)"
                className="w-full rounded-xl border border-[#D4CBB9] bg-[#F6F2E9] px-3.5 py-2.5 text-[14px]"
              />
              <textarea
                rows={4}
                required
                value={newBack}
                onChange={(e) => setNewBack(e.target.value)}
                placeholder="পেছনের দিক (আদর্শ উত্তর বা সূত্রের ব্যাখ্যা)"
                className="w-full rounded-xl border border-[#D4CBB9] bg-[#F6F2E9] px-3.5 py-2.5 text-[14px]"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowAdd(false)}
                  className="px-4 py-2 rounded-xl border border-[#DCD4C4] text-[13px] font-semibold text-[#545047] cursor-pointer"
                >
                  বাতিল
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-[#14533C] text-[#FCF9F2] text-[13px] font-semibold cursor-pointer"
                >
                  কার্ড সেভ করো
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
