import React, { useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  BookOpen,
  Camera,
  ClipboardCheck,
  Edit3,
  FileText,
  Layers,
  Loader2,
  Pin,
  Plus,
  Search,
  Sparkles,
  Tag,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import type { NoteItem, SubjectWithStats, VisualSpec } from "../types";
import { api } from "../api";
import { formatShortDateBn, toBnDigits } from "../utils/format";
import {
  MAX_IMAGE_INPUT_BYTES,
  MAX_PDF_BYTES,
  buildUploadBatches,
  formatFileSizeBn,
  getFileKind,
  prepareFileForUpload,
} from "../utils/fileUpload";
import { RichText } from "./RichText";
import { MathText } from "./MathText";
import { DiagramRenderer } from "./DiagramRenderer";

interface QueuedUploadFile {
  id: string;
  file: File;
  kind: "image" | "pdf";
  previewUrl?: string;
}

interface VaultViewProps {
  subjects: SubjectWithStats[];
  initialSubjectId?: number;
  highlightNoteId?: number;
  onRefreshBootstrap: () => Promise<void>;
  onCreateExamFromNote: (note: NoteItem) => void;
  onFlashcardsCreated: (subjectId: number) => void;
}

export const VaultView: React.FC<VaultViewProps> = ({
  subjects,
  initialSubjectId,
  highlightNoteId,
  onRefreshBootstrap,
  onCreateExamFromNote,
  onFlashcardsCreated,
}) => {
  const [selectedSubjectId, setSelectedSubjectId] = useState<number | "all">(
    initialSubjectId ?? "all"
  );
  const [search, setSearch] = useState("");
  const [notes, setNotes] = useState<NoteItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeNote, setActiveNote] = useState<NoteItem | null>(null);

  // Composer modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editingNote, setEditingNote] = useState<NoteItem | null>(null);
  const [formSubjectId, setFormSubjectId] = useState<number>(
    initialSubjectId ?? subjects[0]?.id ?? 1
  );
  const [formChapter, setFormChapter] = useState("");
  const [formTitle, setFormTitle] = useState("");
  const [formContent, setFormContent] = useState("");
  const [formKeyPoints, setFormKeyPoints] = useState("");
  const [formTags, setFormTags] = useState("");
  const [formSourceType, setFormSourceType] = useState<
    "text" | "image" | "pdf" | "mistake_review"
  >("text");
  const [formVisuals, setFormVisuals] = useState<VisualSpec[]>([]);
  const [formUncertainties, setFormUncertainties] = useState<string[]>([]);
  const [queuedFiles, setQueuedFiles] = useState<QueuedUploadFile[]>([]);
  const [isDragging, setIsDragging] = useState(false);
  const [saving, setSaving] = useState(false);
  const [aiStatus, setAiStatus] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [generatingCards, setGeneratingCards] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const queuedFilesRef = useRef<QueuedUploadFile[]>([]);
  queuedFilesRef.current = queuedFiles;

  useEffect(() => {
    return () => {
      for (const q of queuedFilesRef.current) {
        if (q.previewUrl) URL.revokeObjectURL(q.previewUrl);
      }
    };
  }, []);

  const subjectMap = new Map(subjects.map((s) => [s.id, s]));

  useEffect(() => {
    if (initialSubjectId) setSelectedSubjectId(initialSubjectId);
  }, [initialSubjectId]);

  async function loadNotes() {
    setLoading(true);
    try {
      const list = await api.getNotes({
        subjectId: selectedSubjectId === "all" ? undefined : selectedSubjectId,
        search: search.trim() || undefined,
      });
      setNotes(list);
      if (highlightNoteId) {
        const found = list.find((n) => n.id === highlightNoteId);
        if (found) setActiveNote(found);
      } else if (activeNote) {
        const updated = list.find((n) => n.id === activeNote.id);
        setActiveNote(updated ?? list[0] ?? null);
      } else {
        setActiveNote(list[0] ?? null);
      }
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadNotes();
  }, [selectedSubjectId]);

  useEffect(() => {
    const t = setTimeout(() => {
      loadNotes();
    }, 260);
    return () => clearTimeout(t);
  }, [search]);

  function clearQueuedFiles() {
    setQueuedFiles((prev) => {
      for (const item of prev) {
        if (item.previewUrl) URL.revokeObjectURL(item.previewUrl);
      }
      return [];
    });
  }

  function closeModal() {
    clearQueuedFiles();
    setIsDragging(false);
    setModalOpen(false);
  }

  function openNewModal(defaultSubject?: number) {
    clearQueuedFiles();
    setEditingNote(null);
    setFormSubjectId(
      defaultSubject ??
        (selectedSubjectId !== "all" ? selectedSubjectId : subjects[0]?.id ?? 1)
    );
    setFormChapter("");
    setFormTitle("");
    setFormContent("");
    setFormKeyPoints("");
    setFormTags("বোর্ড গুরুত্বপূর্ণ");
    setFormSourceType("text");
    setFormVisuals([]);
    setFormUncertainties([]);
    setErrorMsg(null);
    setAiStatus(null);
    setModalOpen(true);
  }

  function openEditModal(note: NoteItem) {
    clearQueuedFiles();
    setEditingNote(note);
    setFormSubjectId(note.subjectId);
    setFormChapter(note.chapter);
    setFormTitle(note.title);
    setFormContent(note.content);
    setFormKeyPoints((note.keyPoints ?? []).join("\n"));
    setFormTags((note.tags ?? []).join(", "));
    setFormSourceType(note.sourceType);
    setFormVisuals(note.visuals ?? []);
    setFormUncertainties(note.uncertainties ?? []);
    setErrorMsg(null);
    setAiStatus(null);
    setModalOpen(true);
  }

  async function handleSaveNote(e: React.FormEvent) {
    e.preventDefault();
    if (!formTitle.trim() || !formContent.trim()) {
      setErrorMsg("শিরোনাম ও নোটের মূল তথ্য অবশ্যই লিখতে হবে।");
      return;
    }
    setSaving(true);
    setErrorMsg(null);
    const keyPoints = formKeyPoints
      .split("\n")
      .map((s) => s.trim())
      .filter(Boolean);
    const tags = formTags
      .split(/[,،]+/)
      .map((s) => s.trim())
      .filter(Boolean);

    try {
      let saved: NoteItem;
      if (editingNote) {
        saved = await api.updateNote(editingNote.id, {
          subjectId: formSubjectId,
          chapter: formChapter.trim() || "সাধারণ অধ্যায়",
          title: formTitle.trim(),
          content: formContent.trim(),
          keyPoints,
          tags,
          visuals: formVisuals,
          uncertainties: formUncertainties,
        });
      } else {
        saved = await api.createNote({
          subjectId: formSubjectId,
          chapter: formChapter.trim() || "সাধারণ অধ্যায়",
          title: formTitle.trim(),
          content: formContent.trim(),
          keyPoints,
          tags,
          visuals: formVisuals,
          uncertainties: formUncertainties,
          sourceType: formSourceType,
        });
      }
      closeModal();
      await loadNotes();
      setActiveNote(saved);
      await onRefreshBootstrap();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "সংরক্ষণ করতে সমস্যা হয়েছে।");
    } finally {
      setSaving(false);
    }
  }

  function enqueueFiles(incoming: FileList | File[]) {
    const list = Array.from(incoming);
    if (list.length === 0) return;

    const errors: string[] = [];
    const additions: QueuedUploadFile[] = [];

    for (const file of list) {
      const kind = getFileKind(file);
      if (!kind) {
        errors.push(`"${file.name}" সমর্থিত নয় (শুধু ছবি বা PDF)।`);
        continue;
      }
      if (kind === "pdf" && file.size > MAX_PDF_BYTES) {
        errors.push(
          `"${file.name}" (${formatFileSizeBn(file.size)}) — প্রতি PDF সর্বোচ্চ ৪.২ MB হতে পারবে।`
        );
        continue;
      }
      if (kind === "image" && file.size > MAX_IMAGE_INPUT_BYTES) {
        errors.push(`"${file.name}" ছবির সাইজ ২০ MB-এর কম হতে হবে।`);
        continue;
      }

      const id = `${file.name}:${file.size}:${file.lastModified}`;
      const alreadyExists =
        queuedFilesRef.current.some((q) => q.id === id) ||
        additions.some((q) => q.id === id);
      if (alreadyExists) continue;

      additions.push({
        id,
        file,
        kind,
        previewUrl: kind === "image" ? URL.createObjectURL(file) : undefined,
      });
    }

    if (additions.length > 0) {
      setQueuedFiles((prev) => [...prev, ...additions]);
    }
    setErrorMsg(errors.length > 0 ? errors.join(" ") : null);
  }

  function handleFileInputChange(e: React.ChangeEvent<HTMLInputElement>) {
    if (e.target.files && e.target.files.length > 0) {
      enqueueFiles(e.target.files);
    }
    if (fileInputRef.current) fileInputRef.current.value = "";
  }

  function removeQueuedFile(id: string) {
    setQueuedFiles((prev) => {
      const target = prev.find((q) => q.id === id);
      if (target?.previewUrl) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((q) => q.id !== id);
    });
  }

  function moveQueuedFile(index: number, delta: -1 | 1) {
    setQueuedFiles((prev) => {
      const nextIndex = index + delta;
      if (nextIndex < 0 || nextIndex >= prev.length) return prev;
      const copy = [...prev];
      const [item] = copy.splice(index, 1);
      copy.splice(nextIndex, 0, item);
      return copy;
    });
  }

  async function handleScanQueuedFiles() {
    if (queuedFiles.length === 0) return;
    setErrorMsg(null);
    setAiStatus("ফাইলগুলো স্ক্যানের জন্য প্রস্তুত করা হচ্ছে...");

    try {
      const totalImages = queuedFiles.filter((q) => q.kind === "image").length;
      const prepared = await Promise.all(
        queuedFiles.map((q) => prepareFileForUpload(q.file, totalImages))
      );
      const batches = buildUploadBatches(prepared);
      const sub = subjectMap.get(formSubjectId);
      const subjectName = sub?.nameBn ?? "HSC বিজ্ঞান";

      const extractedParts: Array<{
        title: string;
        chapter: string;
        content: string;
        keyPoints: string[];
        tags: string[];
        uncertainties: string[];
        visuals: VisualSpec[];
      }> = [];

      for (let i = 0; i < batches.length; i += 1) {
        const batch = batches[i];
        const prefix =
          batches.length > 1
            ? `ব্যাচ ${toBnDigits(i + 1)}/${toBnDigits(batches.length)}: `
            : "";

        setAiStatus(
          batches.length === 1 && queuedFiles.length > 1
            ? `${toBnDigits(queuedFiles.length)}টি ফাইল একসাথে বিশ্লেষণ করা হচ্ছে...`
            : `${prefix}AI ফাইল বিশ্লেষণ করছে...`
        );
        const res = await api.extractNoteFromFiles(
          {
            files: batch.map((f) => ({
              base64Data: f.base64Data,
              mimeType: f.mimeType,
              fileName: f.fileName,
            })),
            subjectName,
          },
          (msg) => setAiStatus(`${prefix}${msg}`)
        );
        extractedParts.push(res);
      }

      const unified =
        extractedParts.length > 1
          ? await api.synthesizeNotes(
              { subjectName, parts: extractedParts },
              (msg) => setAiStatus(msg)
            )
          : extractedParts[0];

      if (unified) {
        if (!formTitle.trim() && unified.title?.trim()) {
          setFormTitle(unified.title.trim());
        }
        if (!formChapter.trim() && unified.chapter?.trim()) {
          setFormChapter(unified.chapter.trim());
        }
        if (unified.content?.trim()) {
          setFormContent((prev) =>
            prev.trim()
              ? `${prev.trim()}\n\n---\n\n${unified.content.trim()}`
              : unified.content.trim()
          );
        }

        const mergedKeyPoints = Array.from(
          new Set([
            ...formKeyPoints
              .split("\n")
              .map((s) => s.trim())
              .filter(Boolean),
            ...(unified.keyPoints ?? []).map((s) => s.trim()).filter(Boolean),
          ])
        );
        if (mergedKeyPoints.length > 0) {
          setFormKeyPoints(mergedKeyPoints.join("\n"));
        }

        const mergedTags = Array.from(
          new Set([
            ...formTags
              .split(/[,،]+/)
              .map((s) => s.trim())
              .filter(Boolean),
            ...(unified.tags ?? []).map((s) => s.trim()).filter(Boolean),
          ])
        );
        if (mergedTags.length > 0) {
          setFormTags(mergedTags.join(", "));
        }

        if (unified.uncertainties?.length) {
          setFormUncertainties((prev) =>
            Array.from(new Set([...prev, ...unified.uncertainties]))
          );
        }
        if (unified.visuals?.length) {
          setFormVisuals((prev) => [...prev, ...unified.visuals].slice(0, 3));
        }
      }

      const hasPdf = queuedFiles.some((q) => q.kind === "pdf");
      setFormSourceType((prev) => (hasPdf || prev === "pdf" ? "pdf" : "image"));
      clearQueuedFiles();
      setAiStatus(null);
    } catch (err) {
      setAiStatus(null);
      setErrorMsg(
        err instanceof Error
          ? err.message
          : "ছবি বা PDF থেকে নোট পড়তে সমস্যা হয়েছে।"
      );
    }
  }

  async function handlePolishWithAI() {
    if (!formContent.trim()) {
      setErrorMsg("আগে কিছু নোট লেখো বা পেস্ট করো, তারপর AI দিয়ে গুছিয়ে নাও।");
      return;
    }
    setErrorMsg(null);
    setAiStatus("AI তোমার নোট গুছিয়ে নিচ্ছে...");
    try {
      const sub = subjectMap.get(formSubjectId);
      const res = await api.polishNote(
        {
          subjectName: sub?.nameBn ?? "HSC বিজ্ঞান",
          title: formTitle.trim() || "অধ্যায় নোট",
          content: formContent.trim(),
        },
        (msg) => setAiStatus(msg)
      );
      if (res.polishedContent) setFormContent(res.polishedContent);
      if (res.keyPoints?.length) setFormKeyPoints(res.keyPoints.join("\n"));
      if (res.tags?.length) setFormTags(res.tags.join(", "));
      if (res.visuals?.length && formVisuals.length === 0) {
        setFormVisuals(res.visuals.slice(0, 2));
      }
      setAiStatus(null);
    } catch (err) {
      setAiStatus(null);
      setErrorMsg(err instanceof Error ? err.message : "AI প্রক্রিয়ায় সমস্যা হয়েছে।");
    }
  }

  async function handleTogglePin(note: NoteItem) {
    const updated = await api.updateNote(note.id, { isPinned: !note.isPinned });
    setNotes((prev) =>
      prev.map((n) => (n.id === note.id ? updated : n))
    );
    if (activeNote?.id === note.id) setActiveNote(updated);
  }

  async function handleDeleteNote(note: NoteItem) {
    await api.deleteNote(note.id);
    await loadNotes();
    await onRefreshBootstrap();
  }

  async function handleGenerateCardsFromNote(note: NoteItem) {
    setGeneratingCards(true);
    try {
      await api.generateFlashcards({
        subjectId: note.subjectId,
        noteIds: [note.id],
        count: 5,
      });
      await onRefreshBootstrap();
      onFlashcardsCreated(note.subjectId);
    } finally {
      setGeneratingCards(false);
    }
  }

  return (
    <div className="space-y-6 pb-20 lg:pb-10">
      {/* Header Row */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <div className="text-[12px] font-mono-tech uppercase tracking-wider text-[#14533C] font-semibold">
            SECOND BRAIN KNOWLEDGE VAULT
          </div>
          <h1 className="font-display text-3xl font-semibold text-[#1C1B18] mt-1">
            তথ্য ও নোট ভাণ্ডার
          </h1>
          <p className="text-[14px] text-[#545047] mt-1">
            তোমার সব অধ্যায়ের নোট, সূত্র, খাতার একাধিক ছবি ও PDF — এখান থেকেই AI পরীক্ষা তৈরি করবে।
          </p>
        </div>

        <button
          type="button"
          onClick={() => openNewModal()}
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#14533C] text-[#FCF9F2] font-semibold text-[14px] hover:bg-[#0F412E] shadow-sm transition-colors cursor-pointer self-start sm:self-auto"
        >
          <Plus className="h-4 w-4" />
          <span>নতুন নোট / ছবি ও PDF স্ক্যান</span>
        </button>
      </div>

      {/* Filter Bar */}
      <div className="space-y-3">
        <div className="relative">
          <Search className="h-4 w-4 text-[#847E72] absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="নোট, সূত্র, অধ্যায় বা ট্যাগ দিয়ে খুঁজো..."
            className="w-full rounded-xl border border-[#DCD4C4] bg-[#FCF9F2] pl-10 pr-4 py-2.5 text-[14px] text-[#1C1B18] placeholder:text-[#8C8577] focus:outline-none focus:border-[#14533C]"
          />
        </div>

        <div className="flex items-center gap-2 overflow-x-auto pb-1">
          <button
            type="button"
            onClick={() => setSelectedSubjectId("all")}
            className={`shrink-0 px-3.5 py-1.5 rounded-full text-[13px] font-medium transition-colors cursor-pointer ${
              selectedSubjectId === "all"
                ? "bg-[#1C1B18] text-[#FCF9F2]"
                : "bg-[#FCF9F2] border border-[#DCD4C4] text-[#545047] hover:bg-[#EFEAE0]"
            }`}
          >
            সব বিষয়
          </button>
          {subjects.map((sub) => (
            <button
              key={sub.id}
              type="button"
              onClick={() => setSelectedSubjectId(sub.id)}
              className={`shrink-0 inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-[13px] font-medium transition-colors cursor-pointer ${
                selectedSubjectId === sub.id
                  ? "bg-[#14533C] text-[#FCF9F2]"
                  : "bg-[#FCF9F2] border border-[#DCD4C4] text-[#545047] hover:bg-[#EFEAE0]"
              }`}
            >
              <span
                className="h-2 w-2 rounded-full"
                style={{
                  backgroundColor:
                    selectedSubjectId === sub.id ? "#FCF9F2" : sub.accent,
                }}
              />
              <span>{sub.nameBn}</span>
              {sub.noteCount > 0 && (
                <span className="opacity-70 text-[11px] font-mono-tech">
                  ({toBnDigits(sub.noteCount)})
                </span>
              )}
            </button>
          ))}
        </div>
      </div>

      {/* Main Split Pane */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Notes List */}
        <div className="lg:col-span-5 space-y-2.5">
          {loading ? (
            <div className="space-y-3">
              {[1, 2, 3].map((k) => (
                <div
                  key={k}
                  className="h-24 rounded-2xl bg-[#ECE6D9]/70 animate-pulse"
                />
              ))}
            </div>
          ) : notes.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-[#CFC6B5] bg-[#FCF9F2] p-8 text-center">
              <BookOpen className="h-8 w-8 text-[#847E72] mx-auto mb-2.5" />
              <h3 className="font-semibold text-[16px] text-[#1C1B18]">
                কোনো নোট পাওয়া যায়নি
              </h3>
              <p className="text-[13px] text-[#545047] mt-1">
                এই বিষয়ে তোমার প্রথম নোট যোগ করো অথবা খাতার একাধিক ছবি বা PDF আপলোড করে স্ক্যান করো।
              </p>
              <button
                type="button"
                onClick={() => openNewModal()}
                className="mt-4 inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#14533C] text-[#FCF9F2] text-[13px] font-semibold cursor-pointer"
              >
                <Plus className="h-4 w-4" />
                <span>নোট যোগ করো</span>
              </button>
            </div>
          ) : (
            notes.map((note) => {
              const sub = subjectMap.get(note.subjectId);
              const isSelected = activeNote?.id === note.id;
              return (
                <button
                  key={note.id}
                  type="button"
                  onClick={() => setActiveNote(note)}
                  className={`w-full text-left rounded-2xl border p-4 transition-all cursor-pointer ${
                    isSelected
                      ? "bg-[#FCF9F2] border-[#14533C] shadow-sm ring-1 ring-[#14533C]/15"
                      : "bg-[#FCF9F2]/75 border-[#DCD4C4] hover:bg-[#FCF9F2]"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className="text-[11px] font-semibold px-2 py-0.5 rounded-md text-[#FCF9F2]"
                      style={{ backgroundColor: sub?.accent ?? "#14533C" }}
                    >
                      {sub?.nameBn ?? "বিষয়"}
                    </span>
                    <div className="flex items-center gap-1.5 text-[11px] text-[#847E72]">
                      {note.isPinned && (
                        <Pin className="h-3.5 w-3.5 text-[#B8432E] fill-[#B8432E]" />
                      )}
                      <span>{formatShortDateBn(note.updatedAt)}</span>
                    </div>
                  </div>
                  <h3 className="font-semibold text-[15px] text-[#1C1B18] mt-2 leading-snug">
                    {note.title}
                  </h3>
                  <div className="text-[12px] text-[#6D675C] mt-0.5">{note.chapter}</div>
                  <p className="text-[13px] text-[#545047] mt-2 line-clamp-2 leading-relaxed">
                    {note.content}
                  </p>
                  {(note.tags ?? []).length > 0 && (
                    <div className="flex flex-wrap gap-1.5 mt-2.5">
                      {note.tags.slice(0, 3).map((t, i) => (
                        <span
                          key={i}
                          className="text-[11px] px-2 py-0.5 rounded bg-[#EFEAE0] text-[#545047]"
                        >
                          #{t}
                        </span>
                      ))}
                    </div>
                  )}
                </button>
              );
            })
          )}
        </div>

        {/* Right Editorial Note Reader */}
        <div className="lg:col-span-7">
          {activeNote ? (
            <article className="rounded-2xl border border-[#DCD4C4] bg-[#FCF9F2] p-6 sm:p-7 exam-sheet-border">
              <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-[#ECE6D9]">
                <div>
                  <div className="flex flex-wrap items-center gap-2 text-[12px]">
                    <span
                      className="px-2.5 py-0.5 rounded-md font-semibold text-[#FCF9F2]"
                      style={{
                        backgroundColor:
                          subjectMap.get(activeNote.subjectId)?.accent ?? "#14533C",
                      }}
                    >
                      {subjectMap.get(activeNote.subjectId)?.nameBn}
                    </span>
                    <span className="text-[#545047] font-medium">
                      {activeNote.chapter}
                    </span>
                    <span className="font-mono-tech text-[#847E72]">
                      · নোট #{activeNote.id}
                    </span>
                  </div>
                  <h2 className="font-display text-2xl font-semibold text-[#1C1B18] mt-2.5 leading-snug">
                    {activeNote.title}
                  </h2>
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => handleTogglePin(activeNote)}
                    title="পিন করো"
                    className={`p-2 rounded-lg border transition-colors cursor-pointer ${
                      activeNote.isPinned
                        ? "border-[#B8432E]/40 bg-[#F8E9E6] text-[#B8432E]"
                        : "border-[#DCD4C4] text-[#545047] hover:bg-[#EFEAE0]"
                    }`}
                  >
                    <Pin className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => openEditModal(activeNote)}
                    title="সম্পাদনা"
                    className="p-2 rounded-lg border border-[#DCD4C4] text-[#545047] hover:bg-[#EFEAE0] transition-colors cursor-pointer"
                  >
                    <Edit3 className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeleteNote(activeNote)}
                    title="মুছে ফেলো"
                    className="p-2 rounded-lg border border-[#DCD4C4] text-[#9C3522] hover:bg-[#F8E9E6] transition-colors cursor-pointer"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>

              {/* Action Strip Directly From Note */}
              <div className="flex flex-wrap items-center gap-2.5 py-4 border-b border-[#ECE6D9]">
                <button
                  type="button"
                  onClick={() => onCreateExamFromNote(activeNote)}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#14533C] text-[#FCF9F2] text-[13px] font-semibold hover:bg-[#0F412E] transition-colors cursor-pointer"
                >
                  <ClipboardCheck className="h-4 w-4" />
                  <span>এই নোট থেকে পরীক্ষা বানাও</span>
                </button>
                <button
                  type="button"
                  disabled={generatingCards}
                  onClick={() => handleGenerateCardsFromNote(activeNote)}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#F6EEDC] border border-[#B07A22]/30 text-[#7D5512] text-[13px] font-semibold hover:bg-[#EFE3C6] disabled:opacity-60 transition-colors cursor-pointer"
                >
                  {generatingCards ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Layers className="h-4 w-4" />
                  )}
                  <span>
                    {generatingCards
                      ? "কার্ড তৈরি হচ্ছে..."
                      : "৫টি রিভিশন ফ্ল্যাশকার্ড বানাও"}
                  </span>
                </button>
              </div>

              {/* Key Exam Takeaways */}
              {(activeNote.keyPoints ?? []).length > 0 && (
                <div className="mt-5 rounded-xl bg-[#E6F0EB]/65 border border-[#14533C]/20 p-4">
                  <div className="text-[12px] font-semibold text-[#14533C] uppercase tracking-wider mb-2">
                    পরীক্ষার জন্য মূল পয়েন্ট ও সূত্র
                  </div>
                  <ul className="space-y-1.5">
                    {activeNote.keyPoints.map((kp, idx) => (
                      <li
                        key={idx}
                        className="flex items-start gap-2 text-[14px] text-[#1C1B18]"
                      >
                        <span className="mt-1.5 h-1.5 w-1.5 rounded-full bg-[#14533C] shrink-0" />
                        <MathText text={kp} />
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Explicit Uncertainties from Image/Handwriting OCR */}
              {(activeNote.uncertainties ?? []).length > 0 && (
                <div className="mt-5 rounded-xl bg-[#F6EEDC] border border-[#B07A22]/35 p-4">
                  <div className="flex items-center gap-2 text-[12px] font-semibold text-[#7D5512] mb-1.5">
                    <AlertTriangle className="h-4 w-4 shrink-0" />
                    <span>অস্পষ্ট / নিশ্চিতকরণ প্রয়োজন এমন অংশ</span>
                  </div>
                  <ul className="space-y-1 text-[13px] text-[#5C3D0C]">
                    {(activeNote.uncertainties ?? []).map((u, idx) => (
                      <li key={idx}>
                        • <MathText text={u} />
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Educational Visuals & Diagrams */}
              {(activeNote.visuals ?? []).length > 0 && (
                <div className="mt-5 space-y-3">
                  {(activeNote.visuals ?? []).map((vis, idx) => (
                    <DiagramRenderer key={idx} spec={vis} />
                  ))}
                </div>
              )}

              {/* Full Note Content */}
              <div className="mt-5 text-[15px] text-[#282621]">
                <RichText text={activeNote.content} />
              </div>

              {/* Tags */}
              {(activeNote.tags ?? []).length > 0 && (
                <div className="mt-6 pt-4 border-t border-[#ECE6D9] flex flex-wrap items-center gap-2">
                  <Tag className="h-3.5 w-3.5 text-[#847E72]" />
                  {activeNote.tags.map((t, idx) => (
                    <span
                      key={idx}
                      className="text-[12px] px-2.5 py-0.5 rounded-full bg-[#EFEAE0] text-[#545047]"
                    >
                      {t}
                    </span>
                  ))}
                </div>
              )}
            </article>
          ) : (
            <div className="rounded-2xl border border-dashed border-[#CFC6B5] bg-[#FCF9F2]/60 p-12 text-center text-[#545047]">
              বাম পাশ থেকে যেকোনো একটি নোট বেছে নাও অথবা নতুন নোট যোগ করো।
            </div>
          )}
        </div>
      </div>

      {/* Add / Edit Note Modal with AI Photo Scanner */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-[#1C1B18]/50 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="w-full max-w-2xl rounded-2xl bg-[#FCF9F2] border border-[#DCD4C4] shadow-2xl overflow-hidden my-auto">
            <div className="px-6 py-4 border-b border-[#DCD4C4] flex items-center justify-between bg-[#F2ECE0]">
              <div>
                <h3 className="font-display text-xl font-semibold text-[#1C1B18]">
                  {editingNote ? "নোট সম্পাদনা করো" : "সেকেন্ড ব্রেইনে নতুন তথ্য যোগ করো"}
                </h3>
                <p className="text-[12px] text-[#545047]">
                  লিখে দাও অথবা খাতা/বইয়ের একাধিক ছবি বা PDF আপলোড করলে AI স্বয়ংক্রিয়ভাবে পড়ে নোট বানাবে
                </p>
              </div>
              <button
                type="button"
                onClick={closeModal}
                className="p-1.5 rounded-lg hover:bg-[#E4DCCB] text-[#545047] cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSaveNote} className="p-6 space-y-4 max-h-[80vh] overflow-y-auto">
              {/* AI Tools & Multi-Photo / PDF Dropzone */}
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDragging(true);
                }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setIsDragging(false);
                  if (!aiStatus && e.dataTransfer.files?.length) {
                    enqueueFiles(e.dataTransfer.files);
                  }
                }}
                className={`space-y-3 p-3.5 rounded-xl border transition-colors ${
                  isDragging
                    ? "bg-[#DCEAE3] border-[#14533C] border-dashed"
                    : "bg-[#E6F0EB]/60 border-[#14533C]/20"
                }`}
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*,application/pdf,.pdf"
                  multiple
                  onChange={handleFileInputChange}
                  className="hidden"
                />
                <div className="flex flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    disabled={Boolean(aiStatus)}
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-[#14533C] text-[#FCF9F2] text-[13px] font-semibold hover:bg-[#0F412E] disabled:opacity-50 cursor-pointer"
                  >
                    <Camera className="h-4 w-4" />
                    <span>
                      {queuedFiles.length > 0
                        ? "আরও ছবি / PDF যোগ করো"
                        : "একাধিক ছবি / PDF যোগ করো"}
                    </span>
                  </button>
                  <button
                    type="button"
                    disabled={Boolean(aiStatus)}
                    onClick={handlePolishWithAI}
                    className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-[#FCF9F2] border border-[#14533C]/30 text-[#14533C] text-[13px] font-semibold hover:bg-[#EFEAE0] disabled:opacity-50 cursor-pointer"
                  >
                    <Sparkles className="h-4 w-4" />
                    <span>AI দিয়ে নোট গুছিয়ে মূল পয়েন্ট বের করো</span>
                  </button>
                  {aiStatus && (
                    <span className="inline-flex items-center gap-1.5 text-[12px] font-medium text-[#14533C]">
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      {aiStatus}
                    </span>
                  )}
                </div>

                {queuedFiles.length === 0 ? (
                  <div className="flex items-center gap-2 text-[12px] text-[#545047]">
                    <Upload className="h-3.5 w-3.5 text-[#14533C] shrink-0" />
                    <span>
                      একসাথে একাধিক ছবি (JPG/PNG) বা PDF সিলেক্ট করো অথবা এখানে টেনে এনে ছাড়ো (প্রতি PDF সর্বোচ্চ ৪.২ MB)
                    </span>
                  </div>
                ) : (
                  <div className="space-y-2.5 pt-1 border-t border-[#14533C]/15">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {queuedFiles.map((item, idx) => (
                        <div
                          key={item.id}
                          className="flex items-center gap-2 p-2 rounded-lg bg-[#FCF9F2] border border-[#DCD4C4]"
                        >
                          <span className="h-6 w-6 rounded-md bg-[#E6F0EB] text-[#14533C] font-mono-tech text-[11px] font-bold flex items-center justify-center shrink-0">
                            {toBnDigits(idx + 1)}
                          </span>
                          {item.kind === "image" && item.previewUrl ? (
                            <img
                              src={item.previewUrl}
                              alt={item.file.name}
                              className="h-10 w-10 rounded-md object-cover border border-[#DCD4C4] shrink-0"
                            />
                          ) : (
                            <div className="h-10 w-10 rounded-md bg-[#F8E9E6] border border-[#B8432E]/25 flex items-center justify-center text-[#9C3522] shrink-0">
                              <FileText className="h-5 w-5" />
                            </div>
                          )}
                          <div className="min-w-0 flex-1">
                            <div className="text-[12px] font-semibold text-[#1C1B18] truncate">
                              {item.file.name}
                            </div>
                            <div className="text-[11px] text-[#6D675C]">
                              পৃষ্ঠা {toBnDigits(idx + 1)} · {item.kind === "pdf" ? "PDF" : "ছবি"} ·{" "}
                              {formatFileSizeBn(item.file.size)}
                            </div>
                          </div>
                          <div className="flex items-center gap-0.5 shrink-0">
                            {queuedFiles.length > 1 && (
                              <>
                                <button
                                  type="button"
                                  disabled={Boolean(aiStatus) || idx === 0}
                                  onClick={() => moveQueuedFile(idx, -1)}
                                  title="আগে নাও"
                                  className="p-1 rounded text-[#6D675C] hover:bg-[#EFEAE0] disabled:opacity-30 cursor-pointer"
                                >
                                  <ArrowUp className="h-3.5 w-3.5" />
                                </button>
                                <button
                                  type="button"
                                  disabled={Boolean(aiStatus) || idx === queuedFiles.length - 1}
                                  onClick={() => moveQueuedFile(idx, 1)}
                                  title="পরে নাও"
                                  className="p-1 rounded text-[#6D675C] hover:bg-[#EFEAE0] disabled:opacity-30 cursor-pointer"
                                >
                                  <ArrowDown className="h-3.5 w-3.5" />
                                </button>
                              </>
                            )}
                            <button
                              type="button"
                              disabled={Boolean(aiStatus)}
                              onClick={() => removeQueuedFile(item.id)}
                              title="সরিয়ে ফেলো"
                              className="p-1 rounded-md text-[#6D675C] hover:text-[#9C3522] hover:bg-[#F8E9E6] disabled:opacity-40 cursor-pointer"
                            >
                              <X className="h-4 w-4" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[12px] font-medium text-[#14533C]">
                        মোট {toBnDigits(queuedFiles.length)}টি ফাইল যুক্ত হয়েছে (
                        {toBnDigits(queuedFiles.filter((f) => f.kind === "image").length)}টি ছবি,{" "}
                        {toBnDigits(queuedFiles.filter((f) => f.kind === "pdf").length)}টি PDF)
                      </span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={Boolean(aiStatus)}
                          onClick={clearQueuedFiles}
                          className="px-2.5 py-1.5 rounded-lg border border-[#DCD4C4] bg-[#FCF9F2] text-[12px] font-medium text-[#545047] hover:bg-[#EFEAE0] disabled:opacity-50 cursor-pointer"
                        >
                          সব মুছো
                        </button>
                        <button
                          type="button"
                          disabled={Boolean(aiStatus)}
                          onClick={handleScanQueuedFiles}
                          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#14533C] text-[#FCF9F2] text-[12px] font-semibold hover:bg-[#0F412E] disabled:opacity-50 cursor-pointer"
                        >
                          <Sparkles className="h-3.5 w-3.5" />
                          <span>সব ফাইল স্ক্যান করে নোট বানাও</span>
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {errorMsg && (
                <div className="rounded-xl bg-[#F8E9E6] border border-[#B8432E]/30 px-4 py-2.5 text-[13px] text-[#9C3522]">
                  {errorMsg}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-[12px] font-semibold text-[#545047] mb-1">
                    বিষয়
                  </label>
                  <select
                    value={formSubjectId}
                    onChange={(e) => setFormSubjectId(Number(e.target.value))}
                    className="w-full rounded-xl border border-[#D4CBB9] bg-[#F6F2E9] px-3.5 py-2.5 text-[14px] focus:outline-none focus:border-[#14533C]"
                  >
                    {subjects.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.nameBn} ({s.code})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[12px] font-semibold text-[#545047] mb-1">
                    অধ্যায়
                  </label>
                  <input
                    type="text"
                    value={formChapter}
                    onChange={(e) => setFormChapter(e.target.value)}
                    placeholder="যেমন: অধ্যায় ৪ — নিউটনিয়ান বলবিদ্যা"
                    className="w-full rounded-xl border border-[#D4CBB9] bg-[#F6F2E9] px-3.5 py-2.5 text-[14px] focus:outline-none focus:border-[#14533C]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[12px] font-semibold text-[#545047] mb-1">
                  শিরোনাম
                </label>
                <input
                  type="text"
                  value={formTitle}
                  onChange={(e) => setFormTitle(e.target.value)}
                  placeholder="নোটের স্পষ্ট শিরোনাম"
                  required
                  className="w-full rounded-xl border border-[#D4CBB9] bg-[#F6F2E9] px-3.5 py-2.5 text-[14px] focus:outline-none focus:border-[#14533C]"
                />
              </div>

              <div>
                <label className="block text-[12px] font-semibold text-[#545047] mb-1">
                  বিস্তারিত তথ্য, সংজ্ঞা ও সূত্র
                </label>
                <textarea
                  rows={7}
                  value={formContent}
                  onChange={(e) => setFormContent(e.target.value)}
                  placeholder="তোমার পড়াশোনার সব তথ্য এখানে লেখো বা পেস্ট করো..."
                  required
                  className="w-full rounded-xl border border-[#D4CBB9] bg-[#F6F2E9] px-3.5 py-2.5 text-[14px] leading-relaxed focus:outline-none focus:border-[#14533C]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-[12px] font-semibold text-[#545047] mb-1">
                    মূল পয়েন্টসমূহ (প্রতি লাইনে একটি)
                  </label>
                  <textarea
                    rows={3}
                    value={formKeyPoints}
                    onChange={(e) => setFormKeyPoints(e.target.value)}
                    placeholder="সূত্র বা বোর্ড পয়েন্ট প্রতি লাইনে লেখো"
                    className="w-full rounded-xl border border-[#D4CBB9] bg-[#F6F2E9] px-3.5 py-2 text-[13px] focus:outline-none focus:border-[#14533C]"
                  />
                </div>
                <div>
                  <label className="block text-[12px] font-semibold text-[#545047] mb-1">
                    ট্যাগ (কমা দিয়ে আলাদা করো)
                  </label>
                  <input
                    type="text"
                    value={formTags}
                    onChange={(e) => setFormTags(e.target.value)}
                    placeholder="সূত্র, বোর্ড গুরুত্বপূর্ণ, সংজ্ঞা"
                    className="w-full rounded-xl border border-[#D4CBB9] bg-[#F6F2E9] px-3.5 py-2.5 text-[13px] focus:outline-none focus:border-[#14533C]"
                  />
                </div>
              </div>

              {formUncertainties.length > 0 && (
                <div className="rounded-xl bg-[#F6EEDC] border border-[#B07A22]/35 px-4 py-3 text-[12.5px] text-[#7D5512] space-y-1">
                  <div className="flex items-center justify-between gap-2 font-semibold">
                    <span className="inline-flex items-center gap-1.5">
                      <AlertTriangle className="h-4 w-4" />
                      অস্পষ্ট অংশ শনাক্ত হয়েছে (অনুগ্রহ করে মিলিয়ে নাও)
                    </span>
                    <button
                      type="button"
                      onClick={() => setFormUncertainties([])}
                      className="text-[11px] underline cursor-pointer"
                    >
                      ঠিক করেছি / মুছো
                    </button>
                  </div>
                  <ul className="space-y-0.5 pl-1">
                    {formUncertainties.map((u, idx) => (
                      <li key={idx}>• {u}</li>
                    ))}
                  </ul>
                </div>
              )}

              {formVisuals.length > 0 && (
                <div className="space-y-2.5">
                  <div className="text-[12px] font-semibold text-[#545047]">
                    সংযুক্ত শিক্ষামূলক ডায়াগ্রাম ও চিত্র ({toBnDigits(formVisuals.length)}টি)
                  </div>
                  {formVisuals.map((vis, idx) => (
                    <div key={idx} className="relative">
                      <DiagramRenderer spec={vis} />
                      <button
                        type="button"
                        onClick={() =>
                          setFormVisuals((prev) => prev.filter((_, i) => i !== idx))
                        }
                        title="এই ডায়াগ্রামটি সরাও"
                        className="absolute top-2.5 right-2.5 px-2 py-1 rounded-md bg-[#FCF9F2]/90 border border-[#DCD4C4] text-[11px] font-medium text-[#9C3522] hover:bg-[#F8E9E6] cursor-pointer"
                      >
                        সরাও
                      </button>
                    </div>
                  ))}
                </div>
              )}

              <div className="pt-3 border-t border-[#ECE6D9] flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={closeModal}
                  className="px-4 py-2 rounded-xl border border-[#DCD4C4] text-[13px] font-semibold text-[#545047] hover:bg-[#EFEAE0] cursor-pointer"
                >
                  বাতিল
                </button>
                <button
                  type="submit"
                  disabled={saving || Boolean(aiStatus)}
                  className="px-5 py-2 rounded-xl bg-[#14533C] text-[#FCF9F2] text-[13px] font-semibold hover:bg-[#0F412E] disabled:opacity-50 cursor-pointer"
                >
                  {saving ? "সংরক্ষণ হচ্ছে..." : editingNote ? "আপডেট করো" : "সেকেন্ড ব্রেইনে সেভ করো"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
