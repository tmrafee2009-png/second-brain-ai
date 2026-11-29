import React, { useEffect, useRef, useState } from "react";
import {
  BookOpen,
  Brain,
  Loader2,
  Send,
  Sparkles,
  Trash2,
} from "lucide-react";
import type { ChatMessageItem, SubjectWithStats } from "../types";
import { api } from "../api";
import { RichText } from "./RichText";

interface TutorViewProps {
  subjects: SubjectWithStats[];
  initialSubjectId?: number;
  onInspectNote: (noteId: number) => void;
}

const QUICK_PROMPTS = [
  "আমার সংরক্ষিত নোট থেকে ৫টি বোর্ড-গুরুত্বপূর্ণ জ্ঞানমূলক প্রশ্ন ও উত্তর দাও",
  "এই অধ্যায়ের সব গুরুত্বপূর্ণ সূত্র ও শর্তগুলো এক জায়গায় সাজিয়ে দাও",
  "আমার নোটের সবচেয়ে কঠিন অংশটা সহজ বাস্তব উদাহরণ দিয়ে বুঝিয়ে দাও",
  "বোর্ড পরীক্ষায় সৃজনশীল গ ও ঘ প্রশ্নে কীভাবে লিখলে ফুল মার্কস পাবো?",
];

export const TutorView: React.FC<TutorViewProps> = ({
  subjects,
  initialSubjectId,
  onInspectNote,
}) => {
  const [subjectId, setSubjectId] = useState<number | "all">(
    initialSubjectId ?? "all"
  );
  const [messages, setMessages] = useState<ChatMessageItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [input, setInput] = useState("");
  const [streamingText, setStreamingText] = useState("");
  const [streamingCited, setStreamingCited] = useState<
    Array<{ id: number; title: string; chapter: string; subjectNameBn: string }>
  >([]);
  const [sending, setSending] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (initialSubjectId) setSubjectId(initialSubjectId);
  }, [initialSubjectId]);

  useEffect(() => {
    setLoading(true);
    api
      .getChat("default")
      .then((rows) => setMessages(rows))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, streamingText]);

  async function sendMessage(text: string) {
    const trimmed = text.trim();
    if (!trimmed || sending) return;

    setErrorMsg(null);
    setInput("");
    setSending(true);
    setStreamingText("");
    setStreamingCited([]);

    const optimisticUser: ChatMessageItem = {
      id: Date.now(),
      sessionId: "default",
      role: "user",
      content: trimmed,
      citedNoteIds: [],
      subjectId: subjectId === "all" ? null : subjectId,
      createdAt: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, optimisticUser]);

    try {
      const { message: savedAssistant } = await api.streamChat(
        {
          message: trimmed,
          sessionId: "default",
          subjectId: subjectId === "all" ? null : subjectId,
        },
        {
          onMeta: (meta) => {
            if (meta?.citedNotes) setStreamingCited(meta.citedNotes);
          },
          onChunk: (chunk) => {
            setStreamingText((prev) => prev + chunk);
          },
        }
      );

      setStreamingText("");
      setStreamingCited([]);
      setMessages((prev) => [...prev, savedAssistant]);
    } catch (err) {
      setStreamingText("");
      setErrorMsg(
        err instanceof Error ? err.message : "AI টিউটরের সাথে সংযোগে সমস্যা হয়েছে।"
      );
    } finally {
      setSending(false);
    }
  }

  async function handleClear() {
    await api.clearChat("default");
    setMessages([]);
  }

  return (
    <div className="flex flex-col h-[calc(100vh-120px)] lg:h-[calc(100vh-64px)] pb-14 lg:pb-0">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[#DCD4C4]">
        <div>
          <div className="text-[11px] font-mono-tech uppercase tracking-wider text-[#14533C] font-semibold">
            CONTEXT-GROUNDED SECOND BRAIN TUTOR
          </div>
          <h1 className="font-display text-2xl sm:text-3xl font-semibold text-[#1C1B18] mt-0.5">
            ব্রেইন AI টিউটর
          </h1>
        </div>

        <div className="flex items-center gap-2.5">
          <select
            value={subjectId}
            onChange={(e) =>
              setSubjectId(e.target.value === "all" ? "all" : Number(e.target.value))
            }
            className="rounded-xl border border-[#D4CBB9] bg-[#FCF9F2] px-3 py-2 text-[13px] font-medium text-[#1C1B18] focus:outline-none focus:border-[#14533C]"
          >
            <option value="all">সব নোট থেকে খুঁজো</option>
            {subjects.map((s) => (
              <option key={s.id} value={s.id}>
                {s.nameBn}
              </option>
            ))}
          </select>

          {messages.length > 0 && (
            <button
              type="button"
              onClick={handleClear}
              title="চ্যাট মুছো"
              className="p-2 rounded-xl border border-[#DCD4C4] bg-[#FCF9F2] text-[#847E72] hover:text-[#B8432E] hover:bg-[#F8E9E6] transition-colors cursor-pointer"
            >
              <Trash2 className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>

      {/* Chat Stream Area */}
      <div className="flex-1 overflow-y-auto py-5 space-y-4 pr-1">
        {loading ? (
          <div className="flex justify-center py-12">
            <Loader2 className="h-6 w-6 animate-spin text-[#14533C]" />
          </div>
        ) : messages.length === 0 && !sending ? (
          <div className="max-w-2xl mx-auto py-8 text-center space-y-6">
            <div className="h-14 w-14 rounded-2xl bg-[#14533C] text-[#FCF9F2] flex items-center justify-center mx-auto shadow-sm">
              <Brain className="h-7 w-7" />
            </div>
            <div>
              <h2 className="font-display text-2xl font-semibold text-[#1C1B18]">
                তোমার নিজের নোটের সাথে কথা বলো
              </h2>
              <p className="text-[14px] text-[#545047] mt-1.5">
                যেকোনো সূত্র বুঝতে সমস্যা হলে, রিভিশন প্রশ্ন ধরতে চাইলে, বা সৃজনশীল লেখার কৌশল জানতে চাইলে জিজ্ঞেস করো। AI তোমার সংরক্ষিত নোট রেফারেন্স দিয়ে উত্তর দেবে।
              </p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-left">
              {QUICK_PROMPTS.map((qp, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => sendMessage(qp)}
                  className="rounded-xl border border-[#DCD4C4] bg-[#FCF9F2] hover:border-[#14533C] hover:bg-[#E6F0EB]/40 p-3.5 text-[13.5px] text-[#1C1B18] transition-all cursor-pointer flex items-start gap-2.5"
                >
                  <Sparkles className="h-4 w-4 text-[#14533C] shrink-0 mt-0.5" />
                  <span>{qp}</span>
                </button>
              ))}
            </div>
          </div>
        ) : (
          <>
            {messages.map((m) => (
              <div
                key={m.id}
                className={`flex ${
                  m.role === "user" ? "justify-end" : "justify-start"
                }`}
              >
                <div
                  className={`max-w-[88%] sm:max-w-[78%] rounded-2xl px-4 py-3.5 ${
                    m.role === "user"
                      ? "bg-[#14533C] text-[#FCF9F2]"
                      : "bg-[#FCF9F2] border border-[#DCD4C4] text-[#1C1B18]"
                  }`}
                >
                  {m.role === "user" ? (
                    <p className="text-[14.5px] whitespace-pre-wrap leading-relaxed">
                      {m.content}
                    </p>
                  ) : (
                    <>
                      <RichText
                        text={m.content}
                        className="text-[14.5px]"
                        onCitationClick={onInspectNote}
                      />
                      {(m.citedNoteIds ?? []).length > 0 && (
                        <div className="mt-3 pt-2.5 border-t border-[#ECE6D9] flex flex-wrap items-center gap-1.5">
                          <BookOpen className="h-3.5 w-3.5 text-[#847E72]" />
                          <span className="text-[11px] text-[#847E72]">ব্যবহৃত নোট:</span>
                          {m.citedNoteIds.map((nid) => (
                            <button
                              key={nid}
                              type="button"
                              onClick={() => onInspectNote(nid)}
                              className="text-[11px] px-2 py-0.5 rounded bg-[#EFEAE0] text-[#14533C] font-medium hover:bg-[#14533C] hover:text-[#FCF9F2] transition-colors cursor-pointer"
                            >
                              নোট #{nid}
                            </button>
                          ))}
                        </div>
                      )}
                    </>
                  )}
                </div>
              </div>
            ))}

            {sending && (
              <div className="flex justify-start">
                <div className="max-w-[88%] sm:max-w-[78%] rounded-2xl px-4 py-3.5 bg-[#FCF9F2] border border-[#14533C]/35 text-[#1C1B18]">
                  {streamingText ? (
                    <RichText
                      text={streamingText}
                      className="text-[14.5px]"
                      onCitationClick={onInspectNote}
                    />
                  ) : (
                    <div className="flex items-center gap-2 text-[13.5px] text-[#14533C]">
                      <Loader2 className="h-4 w-4 animate-spin" />
                      <span>তোমার নোট ঘেঁটে উত্তর তৈরি হচ্ছে...</span>
                    </div>
                  )}
                  {streamingCited.length > 0 && (
                    <div className="mt-3 pt-2 border-t border-[#ECE6D9] flex flex-wrap items-center gap-1.5">
                      <span className="text-[11px] text-[#847E72]">তথ্যসূত্র:</span>
                      {streamingCited.map((n) => (
                        <span
                          key={n.id}
                          className="text-[11px] px-2 py-0.5 rounded bg-[#E6F0EB] text-[#14533C]"
                        >
                          নোট #{n.id}: {n.title.slice(0, 26)}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}
          </>
        )}

        {errorMsg && (
          <div className="rounded-xl bg-[#F8E9E6] border border-[#B8432E]/30 px-4 py-2.5 text-[13px] text-[#9C3522]">
            {errorMsg}
          </div>
        )}

        <div ref={endRef} />
      </div>

      {/* Input Composer */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          sendMessage(input);
        }}
        className="pt-3 border-t border-[#DCD4C4] flex items-center gap-2.5"
      >
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="তোমার নোট বা HSC সিলেবাস নিয়ে যেকোনো প্রশ্ন লেখো..."
          className="flex-1 rounded-xl border border-[#CFC6B5] bg-[#FCF9F2] px-4 py-3 text-[14.5px] text-[#1C1B18] placeholder:text-[#8C8577] focus:outline-none focus:border-[#14533C]"
        />
        <button
          type="submit"
          disabled={sending || !input.trim()}
          className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-[#14533C] text-[#FCF9F2] font-semibold text-[14px] hover:bg-[#0F412E] disabled:opacity-50 transition-colors cursor-pointer shrink-0"
        >
          <Send className="h-4 w-4" />
          <span className="hidden sm:inline">পাঠাও</span>
        </button>
      </form>
    </div>
  );
};
