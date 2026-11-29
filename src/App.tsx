import React, { useCallback, useEffect, useState } from "react";
import { AlertTriangle, RefreshCw } from "lucide-react";
import type { ActiveTab, BootstrapData, NoteItem } from "./types";
import { api } from "./api";
import { Sidebar } from "./components/Sidebar";
import { DashboardView } from "./components/DashboardView";
import { VaultView } from "./components/VaultView";
import { ExamStudioView } from "./components/ExamStudioView";
import { TutorView } from "./components/TutorView";
import { FlashcardsView } from "./components/FlashcardsView";

function parseRouteFromPath(pathname: string): {
  tab: ActiveTab;
  examId: number | null;
} {
  if (pathname.startsWith("/vault")) return { tab: "vault", examId: null };
  if (pathname.startsWith("/exams/")) {
    const num = Number(pathname.replace("/exams/", "").split("/")[0]);
    return { tab: "exams", examId: Number.isFinite(num) && num > 0 ? num : null };
  }
  if (pathname.startsWith("/exams")) return { tab: "exams", examId: null };
  if (pathname.startsWith("/tutor")) return { tab: "tutor", examId: null };
  if (pathname.startsWith("/flashcards")) return { tab: "flashcards", examId: null };
  return { tab: "desk", examId: null };
}

function pathForTab(tab: ActiveTab, examId?: number | null): string {
  if (tab === "vault") return "/vault";
  if (tab === "exams") return examId ? `/exams/${examId}` : "/exams";
  if (tab === "tutor") return "/tutor";
  if (tab === "flashcards") return "/flashcards";
  return "/";
}

export default function App() {
  const initialRoute = parseRouteFromPath(window.location.pathname);

  const [activeTab, setActiveTab] = useState<ActiveTab>(initialRoute.tab);
  const [bootstrap, setBootstrap] = useState<BootstrapData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Cross-view handoff context
  const [vaultSubjectId, setVaultSubjectId] = useState<number | undefined>(undefined);
  const [highlightNoteId, setHighlightNoteId] = useState<number | undefined>(undefined);
  const [examSubjectId, setExamSubjectId] = useState<number | undefined>(undefined);
  const [examNoteIds, setExamNoteIds] = useState<number[] | undefined>(undefined);
  const [examFocus, setExamFocus] = useState<string | undefined>(undefined);
  const [activeExamId, setActiveExamId] = useState<number | null>(initialRoute.examId);
  const [tutorSubjectId, setTutorSubjectId] = useState<number | undefined>(undefined);
  const [flashcardSubjectId, setFlashcardSubjectId] = useState<number | undefined>(
    undefined
  );

  const navigate = useCallback((tab: ActiveTab, examId: number | null = null) => {
    setActiveTab(tab);
    setActiveExamId(examId);
    const nextUrl = pathForTab(tab, examId);
    if (window.location.pathname !== nextUrl) {
      window.history.pushState({}, "", nextUrl);
    }
    window.scrollTo({ top: 0, behavior: "smooth" });
  }, []);

  useEffect(() => {
    const onPopState = () => {
      const parsed = parseRouteFromPath(window.location.pathname);
      setActiveTab(parsed.tab);
      setActiveExamId(parsed.examId);
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  const refreshBootstrap = useCallback(async () => {
    try {
      const data = await api.getBootstrap();
      setBootstrap(data);
      setError(null);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "ডাটাবেজের সাথে সংযোগ স্থাপন করা যায়নি।"
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshBootstrap();
  }, [refreshBootstrap]);

  return (
    <div className="min-h-screen flex flex-col lg:flex-row bg-[#F6F2E9] text-[#1C1B18]">
      <Sidebar
        activeTab={activeTab}
        onSelectTab={(tab) => {
          setHighlightNoteId(undefined);
          setExamNoteIds(undefined);
          setExamFocus(undefined);
          navigate(tab, null);
        }}
        bootstrap={bootstrap}
      />

      <main className="flex-1 min-w-0 px-4 sm:px-7 lg:px-10 py-6 lg:py-8 max-w-[1280px] mx-auto w-full">
        {loading && !bootstrap ? (
          <div className="space-y-6 animate-pulse">
            <div className="h-48 rounded-2xl bg-[#ECE6D9]" />
            <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
              <div className="xl:col-span-7 h-72 rounded-2xl bg-[#ECE6D9]" />
              <div className="xl:col-span-5 h-72 rounded-2xl bg-[#ECE6D9]" />
            </div>
          </div>
        ) : error && !bootstrap ? (
          <div className="max-w-lg mx-auto mt-16 rounded-2xl border border-[#B8432E]/30 bg-[#FCF9F2] p-8 text-center">
            <AlertTriangle className="h-9 w-9 text-[#B8432E] mx-auto mb-3" />
            <h2 className="font-display text-xl font-semibold text-[#1C1B18]">
              সংযোগে সাময়িক সমস্যা হয়েছে
            </h2>
            <p className="text-[14px] text-[#545047] mt-1.5">{error}</p>
            <button
              type="button"
              onClick={() => {
                setLoading(true);
                refreshBootstrap();
              }}
              className="mt-5 inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#14533C] text-[#FCF9F2] text-[14px] font-semibold cursor-pointer"
            >
              <RefreshCw className="h-4 w-4" />
              <span>আবার চেষ্টা করো</span>
            </button>
          </div>
        ) : bootstrap ? (
          <>
            {activeTab === "desk" && (
              <DashboardView
                bootstrap={bootstrap}
                onRefresh={refreshBootstrap}
                onOpenVault={(subId) => {
                  setVaultSubjectId(subId);
                  setHighlightNoteId(undefined);
                  navigate("vault");
                }}
                onStartExamBuilder={(opts) => {
                  setExamSubjectId(opts?.subjectId);
                  setExamNoteIds(undefined);
                  setExamFocus(opts?.focus);
                  navigate("exams", null);
                }}
                onOpenExam={(examId) => navigate("exams", examId)}
                onOpenTutor={(subId) => {
                  setTutorSubjectId(subId);
                  navigate("tutor");
                }}
              />
            )}

            {activeTab === "vault" && (
              <VaultView
                subjects={bootstrap.subjects}
                initialSubjectId={vaultSubjectId}
                highlightNoteId={highlightNoteId}
                onRefreshBootstrap={refreshBootstrap}
                onCreateExamFromNote={(note: NoteItem) => {
                  setExamSubjectId(note.subjectId);
                  setExamNoteIds([note.id]);
                  setExamFocus(undefined);
                  navigate("exams", null);
                }}
                onFlashcardsCreated={(subId) => {
                  setFlashcardSubjectId(subId);
                  navigate("flashcards");
                }}
              />
            )}

            {activeTab === "exams" && (
              <ExamStudioView
                subjects={bootstrap.subjects}
                studentName={bootstrap.settings.studentName}
                initialSubjectId={examSubjectId}
                initialNoteIds={examNoteIds}
                initialFocus={examFocus}
                initialExamId={activeExamId}
                onRefreshBootstrap={refreshBootstrap}
                onExamRouteChange={(id) => {
                  const nextUrl = pathForTab("exams", id);
                  if (window.location.pathname !== nextUrl) {
                    window.history.replaceState({}, "", nextUrl);
                  }
                }}
              />
            )}

            {activeTab === "tutor" && (
              <TutorView
                subjects={bootstrap.subjects}
                initialSubjectId={tutorSubjectId}
                onInspectNote={(noteId) => {
                  setVaultSubjectId(undefined);
                  setHighlightNoteId(noteId);
                  navigate("vault");
                }}
              />
            )}

            {activeTab === "flashcards" && (
              <FlashcardsView
                subjects={bootstrap.subjects}
                initialSubjectId={flashcardSubjectId}
                onRefreshBootstrap={refreshBootstrap}
              />
            )}
          </>
        ) : null}
      </main>
    </div>
  );
}
