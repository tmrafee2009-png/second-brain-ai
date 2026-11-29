const BN_DIGITS = ["০", "১", "২", "৩", "৪", "৫", "৬", "৭", "৮", "৯"];

export function toBnDigits(value: number | string): string {
  return String(value).replace(/\d/g, (d) => BN_DIGITS[Number(d)] ?? d);
}

export const OPTION_LABELS_BN = ["ক", "খ", "গ", "ঘ"] as const;
export const OPTION_LABELS_EN = ["A", "B", "C", "D"] as const;

export function daysUntilDate(isoDate: string): number {
  const target = new Date(`${isoDate}T00:00:00`);
  const now = new Date();
  const diffMs = target.getTime() - now.getTime();
  return Math.max(0, Math.ceil(diffMs / (1000 * 60 * 60 * 24)));
}

export function formatShortDateBn(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const months = [
    "জানু",
    "ফেব্রু",
    "মার্চ",
    "এপ্রিল",
    "মে",
    "জুন",
    "জুলাই",
    "আগস্ট",
    "সেপ্টে",
    "অক্টো",
    "নভে",
    "ডিসে",
  ];
  return `${toBnDigits(d.getDate())} ${months[d.getMonth()]}, ${toBnDigits(d.getFullYear())}`;
}

export function getHscGrade(percent: number): {
  grade: string;
  gpa: string;
  tone: "emerald" | "ochre" | "vermilion";
} {
  if (percent >= 80) return { grade: "A+", gpa: "5.00", tone: "emerald" };
  if (percent >= 70) return { grade: "A", gpa: "4.00", tone: "emerald" };
  if (percent >= 60) return { grade: "A-", gpa: "3.50", tone: "ochre" };
  if (percent >= 50) return { grade: "B", gpa: "3.00", tone: "ochre" };
  if (percent >= 40) return { grade: "C", gpa: "2.00", tone: "vermilion" };
  if (percent >= 33) return { grade: "D", gpa: "1.00", tone: "vermilion" };
  return { grade: "F", gpa: "0.00", tone: "vermilion" };
}

export function formatTimer(totalSeconds: number): string {
  const safe = Math.max(0, totalSeconds);
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}
