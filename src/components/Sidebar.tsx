import React from "react";
import {
  BookOpen,
  Brain,
  ClipboardCheck,
  Compass,
  Layers,
  Sparkles,
} from "lucide-react";
import type { ActiveTab, BootstrapData } from "../types";
import { daysUntilDate, toBnDigits } from "../utils/format";

interface SidebarProps {
  activeTab: ActiveTab;
  onSelectTab: (tab: ActiveTab) => void;
  bootstrap: BootstrapData | null;
}

const NAV_ITEMS: Array<{
  id: ActiveTab;
  labelBn: string;
  subEn: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: "desk", labelBn: "স্টাডি ডেস্ক", subEn: "Overview", icon: Compass },
  { id: "vault", labelBn: "তথ্য ভাণ্ডার", subEn: "Second Brain", icon: BookOpen },
  { id: "exams", labelBn: "পরীক্ষাগার", subEn: "MCQ & CQ Hall", icon: ClipboardCheck },
  { id: "tutor", labelBn: "ব্রেইন AI টিউটর", subEn: "Ask Your Notes", icon: Brain },
  { id: "flashcards", labelBn: "দ্রুত রিভিশন", subEn: "Recall Cards", icon: Layers },
];

export const Sidebar: React.FC<SidebarProps> = ({
  activeTab,
  onSelectTab,
  bootstrap,
}) => {
  const daysLeft = bootstrap
    ? daysUntilDate(bootstrap.settings.targetExamDate)
    : null;

  return (
    <>
      {/* Desktop Rail */}
      <aside className="hidden lg:flex lg:flex-col lg:w-[268px] lg:shrink-0 border-r border-[#DCD4C4] bg-[#F2ECE0]/90 backdrop-blur-sm min-h-screen sticky top-0 h-screen">
        {/* Brand Monogram */}
        <div className="px-6 pt-6 pb-5 border-b border-[#DCD4C4]/80">
          <div className="flex items-center gap-3">
            <div className="h-10 w-10 rounded-xl bg-[#14533C] text-[#F6F2E9] flex items-center justify-center relative shadow-sm shrink-0">
              <span className="font-display font-bold text-lg leading-none">R</span>
              <span className="absolute -top-1 -right-1 h-3 w-3 rounded-full bg-[#B8432E] border-2 border-[#F2ECE0]" />
            </div>
            <div className="min-w-0">
              <div className="font-display font-semibold text-[16px] leading-tight text-[#1C1B18] truncate">
                {bootstrap?.settings.studentName ?? "Rafee"}&apos;s Brain
              </div>
              <div className="text-[12px] text-[#545047] flex items-center gap-1.5 mt-0.5">
                <span className="inline-block h-1.5 w-1.5 rounded-full bg-[#14533C]" />
                <span>HSC ২০২৭ · বিজ্ঞান বিভাগ</span>
              </div>
            </div>
          </div>

          {/* Countdown Strip */}
          {daysLeft !== null && (
            <div className="mt-4 rounded-lg bg-[#FCF9F2] border border-[#DCD4C4] px-3.5 py-2.5 flex items-center justify-between">
              <div>
                <div className="text-[11px] uppercase tracking-wider text-[#847E72] font-mono-tech">
                  HSC 2027 TARGET
                </div>
                <div className="text-[13px] font-medium text-[#1C1B18] mt-0.5">
                  পরীক্ষার বাকি
                </div>
              </div>
              <div className="text-right">
                <div className="font-mono-tech font-semibold text-xl leading-none text-[#B8432E]">
                  {toBnDigits(daysLeft)}
                </div>
                <div className="text-[11px] text-[#545047]">দিন</div>
              </div>
            </div>
          )}
        </div>

        {/* Navigation Links */}
        <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            const badge =
              item.id === "vault"
                ? bootstrap?.stats.totalNotes
                : item.id === "exams"
                  ? bootstrap?.stats.totalExams
                  : item.id === "flashcards"
                    ? bootstrap?.stats.totalFlashcards
                    : undefined;

            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                className={`w-full group flex items-center justify-between px-3.5 py-2.5 rounded-xl text-left transition-all cursor-pointer ${
                  active
                    ? "bg-[#14533C] text-[#FCF9F2] shadow-sm"
                    : "text-[#3C3932] hover:bg-[#E7DFCF]/70"
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <Icon
                    className={`h-[18px] w-[18px] shrink-0 ${
                      active
                        ? "text-[#E6F0EB]"
                        : "text-[#6D675C] group-hover:text-[#14533C]"
                    }`}
                  />
                  <div className="min-w-0">
                    <div className="text-[14px] font-semibold leading-snug truncate">
                      {item.labelBn}
                    </div>
                    <div
                      className={`text-[11px] leading-tight truncate ${
                        active ? "text-[#C6DDD2]" : "text-[#847E72]"
                      }`}
                    >
                      {item.subEn}
                    </div>
                  </div>
                </div>
                {badge !== undefined && badge > 0 && (
                  <span
                    className={`font-mono-tech text-[11px] px-2 py-0.5 rounded-full ${
                      active
                        ? "bg-[#FCF9F2]/15 text-[#FCF9F2]"
                        : "bg-[#E4DCCB] text-[#545047]"
                    }`}
                  >
                    {toBnDigits(badge)}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Footer Academic Note */}
        <div className="p-4 border-t border-[#DCD4C4]/80">
          <div className="rounded-xl bg-[#E8E1D2]/75 border border-[#DCD4C4] p-3.5">
            <div className="flex items-center gap-2 text-[12px] font-semibold text-[#14533C]">
              <Sparkles className="h-3.5 w-3.5" />
              <span>বাংলা ভার্সন বোর্ড মোড</span>
            </div>
            <p className="text-[12px] text-[#545047] mt-1 leading-relaxed">
              তোমার প্রতিটি নোট থেকে AI সৃজনশীল (ক, খ, গ, ঘ) ও বহুনির্বাচনি প্রশ্ন তৈরি করে।
            </p>
          </div>
        </div>
      </aside>

      {/* Mobile Top Header */}
      <header className="lg:hidden sticky top-0 z-30 bg-[#F2ECE0]/95 backdrop-blur-md border-b border-[#DCD4C4] px-4 py-3 flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <div className="h-8 w-8 rounded-lg bg-[#14533C] text-[#F6F2E9] flex items-center justify-center font-display font-bold text-sm">
            R
          </div>
          <div>
            <div className="font-display font-semibold text-[15px] leading-tight text-[#1C1B18]">
              {bootstrap?.settings.studentName ?? "Rafee"}&apos;s Brain
            </div>
            <div className="text-[11px] text-[#545047]">HSC ২০২৭ · বিজ্ঞান</div>
          </div>
        </div>
        {daysLeft !== null && (
          <div className="px-2.5 py-1 rounded-full bg-[#FCF9F2] border border-[#DCD4C4] text-[12px] font-medium text-[#B8432E]">
            বাকি {toBnDigits(daysLeft)} দিন
          </div>
        )}
      </header>

      {/* Mobile Bottom Nav */}
      <nav className="lg:hidden fixed bottom-0 inset-x-0 z-30 bg-[#FCF9F2]/95 backdrop-blur-md border-t border-[#DCD4C4] px-2 py-1.5 grid grid-cols-5 gap-1">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectTab(item.id)}
              className={`flex flex-col items-center justify-center py-1.5 rounded-lg transition-colors cursor-pointer ${
                active ? "bg-[#14533C] text-[#FCF9F2]" : "text-[#545047]"
              }`}
            >
              <Icon className="h-4 w-4" />
              <span className="text-[10px] font-medium mt-0.5 truncate max-w-full px-0.5">
                {item.labelBn.split(" ")[0]}
              </span>
            </button>
          );
        })}
      </nav>
    </>
  );
};
