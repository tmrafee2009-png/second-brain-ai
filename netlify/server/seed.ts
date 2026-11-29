import { count } from "drizzle-orm";
import { db } from "../../db/index.js";
import { subjects, notes, flashcards, studySettings } from "../../db/schema.js";

const HSC_SCIENCE_SUBJECTS = [
  {
    slug: "physics-1",
    nameBn: "পদার্থবিজ্ঞান ১ম পত্র",
    nameEn: "Physics 1st Paper",
    paper: "১ম পত্র",
    code: "174",
    accent: "#14533C",
    sortOrder: 1,
  },
  {
    slug: "physics-2",
    nameBn: "পদার্থবিজ্ঞান ২য় পত্র",
    nameEn: "Physics 2nd Paper",
    paper: "২য় পত্র",
    code: "175",
    accent: "#1E6F52",
    sortOrder: 2,
  },
  {
    slug: "chemistry-1",
    nameBn: "রসায়ন ১ম পত্র",
    nameEn: "Chemistry 1st Paper",
    paper: "১ম পত্র",
    code: "176",
    accent: "#B8432E",
    sortOrder: 3,
  },
  {
    slug: "chemistry-2",
    nameBn: "রসায়ন ২য় পত্র",
    nameEn: "Chemistry 2nd Paper",
    paper: "২য় পত্র",
    code: "177",
    accent: "#9C3522",
    sortOrder: 4,
  },
  {
    slug: "math-1",
    nameBn: "উচ্চতর গণিত ১ম পত্র",
    nameEn: "Higher Math 1st Paper",
    paper: "১ম পত্র",
    code: "265",
    accent: "#284B7A",
    sortOrder: 5,
  },
  {
    slug: "math-2",
    nameBn: "উচ্চতর গণিত ২য় পত্র",
    nameEn: "Higher Math 2nd Paper",
    paper: "২য় পত্র",
    code: "266",
    accent: "#3A649B",
    sortOrder: 6,
  },
  {
    slug: "biology-1",
    nameBn: "জীববিজ্ঞান ১ম পত্র",
    nameEn: "Biology 1st Paper",
    paper: "১ম পত্র",
    code: "178",
    accent: "#4C6E2E",
    sortOrder: 7,
  },
  {
    slug: "biology-2",
    nameBn: "জীববিজ্ঞান ২য় পত্র",
    nameEn: "Biology 2nd Paper",
    paper: "২য় পত্র",
    code: "179",
    accent: "#62853F",
    sortOrder: 8,
  },
  {
    slug: "ict",
    nameBn: "তথ্য ও যোগাযোগ প্রযুক্তি",
    nameEn: "ICT",
    paper: "একক পত্র",
    code: "275",
    accent: "#9C6B1D",
    sortOrder: 9,
  },
  {
    slug: "bangla-1",
    nameBn: "বাংলা ১ম পত্র",
    nameEn: "Bangla 1st Paper",
    paper: "১ম পত্র",
    code: "101",
    accent: "#7C3946",
    sortOrder: 10,
  },
  {
    slug: "bangla-2",
    nameBn: "বাংলা ২য় পত্র",
    nameEn: "Bangla 2nd Paper",
    paper: "২য় পত্র",
    code: "102",
    accent: "#934A58",
    sortOrder: 11,
  },
  {
    slug: "english-1",
    nameBn: "ইংরেজি ১ম পত্র",
    nameEn: "English 1st Paper",
    paper: "১ম পত্র",
    code: "107",
    accent: "#495061",
    sortOrder: 12,
  },
  {
    slug: "english-2",
    nameBn: "ইংরেজি ২য় পত্র",
    nameEn: "English 2nd Paper",
    paper: "২য় পত্র",
    code: "108",
    accent: "#626A7E",
    sortOrder: 13,
  },
];

let seedPromise: Promise<void> | null = null;

export async function ensureSeeded(): Promise<void> {
  if (!seedPromise) {
    seedPromise = runSeed().catch((err) => {
      seedPromise = null;
      throw err;
    });
  }
  return seedPromise;
}

async function runSeed(): Promise<void> {
  const [{ value: subjectCount }] = await db.select({ value: count() }).from(subjects);

  if (subjectCount === 0) {
    await db
      .insert(subjects)
      .values(HSC_SCIENCE_SUBJECTS)
      .onConflictDoNothing({ target: subjects.slug });
  }

  const [{ value: settingsCount }] = await db
    .select({ value: count() })
    .from(studySettings);

  if (settingsCount === 0) {
    await db.insert(studySettings).values({
      studentName: "Rafee",
      hscYear: 2027,
      groupName: "Science",
      targetExamDate: "2027-04-01",
      dailyGoalQuestions: 20,
    });
  }

  const [{ value: notesCount }] = await db.select({ value: count() }).from(notes);
  if (notesCount === 0) {
    const allSubjects = await db.select().from(subjects);
    const bySlug = new Map(allSubjects.map((s) => [s.slug, s.id]));

    const physics1Id = bySlug.get("physics-1");
    const chem1Id = bySlug.get("chemistry-1");
    const bio1Id = bySlug.get("biology-1");
    const ictId = bySlug.get("ict");

    const starterNotes: Array<{
      subjectId: number;
      chapter: string;
      title: string;
      content: string;
      keyPoints: string[];
      tags: string[];
      isPinned: boolean;
    }> = [];

    if (physics1Id) {
      starterNotes.push({
        subjectId: physics1Id,
        chapter: "অধ্যায় ২: ভেক্টর",
        title: "সামান্তরিক সূত্র, নদী-নৌকা ও ভেক্টর ক্যালকুলাস নোট",
        content: `১. ভেক্টর যোগের সামান্তরিক সূত্র:
কোনো সামান্তরিকের একটি কৌণিক বিন্দু থেকে অঙ্কিত দুটি সন্নিহিত বাহু যদি দুটি ভেক্টর P ও Q-এর মান ও দিক নির্দেশ করে, তবে ওই বিন্দু থেকে অঙ্কিত কর্ণটি তাদের লব্ধি R-এর মান ও দিক নির্দেশ করবে।
লব্ধির মান: R = √(P² + Q² + 2PQ cosα)
লব্ধির দিক (P-এর সাথে θ কোণ): tanθ = (Q sinα) / (P + Q cosα)
সর্বোচ্চ লব্ধি R_max = P + Q (যখন α = 0°), সর্বনিম্ন লব্ধি R_min = |P - Q| (যখন α = 180°)।

২. নদী ও নৌকার অঙ্ক (বোর্ড সৃজনশীলের জন্য অতি গুরুত্বপূর্ণ):
নদীর প্রস্থ = d, স্রোতের বেগ = u, স্থির পানিতে নৌকার বেগ = v, স্রোতের সাথে নৌকার কোণ = α।
- নদী পার হতে প্রয়োজনীয় সময়: t = d / (v sinα)
- ন্যূনতম সময়ে নদী পার হওয়ার শর্ত: α = 90° (স্রোতের সাথে লম্বভাবে যাত্রা), তখন t_min = d / v। তবে নৌকা সোজাসুজি অপর পাড়ে না পৌঁছে স্রোতের দিকে x = u × t_min দূরত্ব সরে যাবে।
- ন্যূনতম দূরত্বে (সোজাসুজি অপর পাড়ে) পৌঁছানোর শর্ত: লব্ধি বেগ স্রোতের সাথে 90° কোণে থাকতে হবে, অর্থাৎ u + v cosα = 0 ⇒ cosα = -u / v (শর্ত: v > u)। তখন সময় t = d / √(v² - u²)।

৩. ডট গুণন ও ক্রস গুণন:
- ডট গুণন (স্কেলার গুণন): A · B = AB cosθ। দুটি ভেক্টর পরস্পর লম্ব হওয়ার শর্ত: A · B = 0।
- ক্রস গুণন (ভেক্টর গুণন): |A × B| = AB sinθ। দুটি ভেক্টর সমান্তরাল হওয়ার শর্ত: A × B = 0।
- সামান্তরিকের ক্ষেত্রফল = |A × B| (যদি A, B সন্নিহিত বাহু হয়) অথবা ½|d₁ × d₂| (যদি d₁, d₂ কর্ণ হয়)।
- ভেক্টর ক্ষেত্র সলিনয়ডাল হলে ∇ · V = 0 (ডাইভারজেন্স শূন্য) এবং অঘূর্ণনশীল বা সংরক্ষণশীল হলে ∇ × V = 0 (কার্ল শূন্য)।`,
        keyPoints: [
          "R = √(P² + Q² + 2PQ cosα) এবং tanθ = (Q sinα) / (P + Q cosα)",
          "ন্যূনতম সময়ে নদী পার হতে α = 90° এবং t_min = d / v",
          "সোজাসুজি অপর পাড়ে যেতে cosα = -u / v (যেখানে v > u)",
          "লম্ব শর্ত: A · B = 0; সমান্তরাল শর্ত: A × B = 0; সলিনয়ডাল: ∇ · V = 0",
        ],
        tags: ["সূত্র", "বোর্ড গুরুত্বপূর্ণ", "গাণিতিক সমস্যা"],
        isPinned: true,
      });
    }

    if (chem1Id) {
      starterNotes.push({
        subjectId: chem1Id,
        chapter: "অধ্যায় ২: গুণগত রসায়ন",
        title: "কোয়ান্টাম সংখ্যা, আউফবাউ নীতি ও হাইড্রোজেন বর্ণালি",
        content: `১. চারটি কোয়ান্টাম সংখ্যা:
- প্রধান কোয়ান্টাম সংখ্যা (n): শক্তিস্তরের আকার ও শক্তি নির্দেশ করে। মান: 1, 2, 3, ... (K, L, M, N শেল)। প্রতিটি শেলে সর্বোচ্চ ইলেকট্রন = 2n² এবং অরবিটাল সংখ্যা = n²।
- সহকারী কোয়ান্টাম সংখ্যা (l): উপশক্তিস্তরের আকৃতি নির্দেশ করে। মান: 0 থেকে (n - 1) পর্যন্ত। l = 0 (s), 1 (p), 2 (d), 3 (f)।
- চৌম্বকীয় কোয়ান্টাম সংখ্যা (m): অরবিটালের ত্রিমাত্রিক দিকবিন্যাস নির্দেশ করে। মান: -l থেকে 0 সহ +l পর্যন্ত মোট (2l + 1)টি।
- স্পিন কোয়ান্টাম সংখ্যা (s): নিজ অক্ষের চারদিকে ইলেকট্রনের ঘূর্ণন দিক নির্দেশ করে (+½ ও -½)।

২. পাউলির বর্জন নীতি ও হুন্ডের নীতি:
- পাউলির বর্জন নীতি: একই পরমাণুতে দুটি ইলেকট্রনের চারটি কোয়ান্টাম সংখ্যার মান কখনো সমান হতে পারে না।
- আউফবাউ নীতি: ইলেকট্রন প্রথমে নিম্ন শক্তির অরবিটালে প্রবেশ করে। অরবিটালের শক্তি (n + l) দ্বারা নির্ধারিত হয়। যেমন 3d (3+2=5) এর চেয়ে 4s (4+0=4) নিম্ন শক্তির, তাই পটাশিয়ামের (K-19) ১৯তম ইলেকট্রন 4s-এ যায়।
- হুন্ডের নীতি: সমশক্তিসম্পন্ন অরবিটালগুলোতে ইলেকট্রনসমূহ সর্বাধিক বিজোড় অবস্থায় একমুখী স্পিনে প্রবেশ করে।

৩. রিডবার্গ সমীকরণ ও হাইড্রোজেন বর্ণালি সিরিজ:
1/λ = R_H × Z² × (1/n₁² - 1/n₂²), যেখানে R_H = 1.09678 × 10⁷ m⁻¹।
- লাইম্যান সিরিজ (n₁ = 1): অতিবেগুনি (UV) অঞ্চল
- বামার সিরিজ (n₁ = 2): দৃশ্যমান (Visible) অঞ্চল (380 nm – 780 nm)
- প্যাশ্চেন (n₁ = 3), ব্র্যাকেট (n₁ = 4), ফুন্ড (n₁ = 5): অবলোহিত (IR) অঞ্চল।`,
        keyPoints: [
          "প্রতিটি শেলে অরবিটাল = n², সর্বোচ্চ ইলেকট্রন = 2n²",
          "অরবিটালের শক্তি (n + l) নিয়ম অনুসারে নির্ধারিত হয়",
          "রিডবার্গ সমীকরণ: 1/λ = R_H (1/n₁² - 1/n₂²), R_H = 1.09678 × 10⁷ m⁻¹",
          "বামার সিরিজ (n₁ = 2) দৃশ্যমান আলো তৈরি করে; লাইম্যান (n₁ = 1) UV অঞ্চলে",
        ],
        tags: ["বোর্ড গুরুত্বপূর্ণ", "সূত্র", "সংজ্ঞা"],
        isPinned: true,
      });
    }

    if (bio1Id) {
      starterNotes.push({
        subjectId: bio1Id,
        chapter: "অধ্যায় ২: কোষ বিভাজন",
        title: "মাইটোসিস বনাম মিয়োসিস ও ক্রসিং ওভার",
        content: `১. মাইটোসিস (সমীকরণিক বিভাজন):
দেহকোষে ঘটে। একটি মাতৃকোষ থেকে সমগুণসম্পন্ন ও সমসংখ্যক ক্রোমোজোমবিশিষ্ট দুটি অপত্য কোষ সৃষ্টি হয়।
ধাপসমূহ: প্রোফেজ (দীর্ঘস্থায়ী, জলবিয়োজন ঘটে) → প্রো-মেটাফেজ (স্পিন্ডল যন্ত্র সৃষ্টি) → মেটাফেজ (ক্রোমোজোম বিষুবীয় অঞ্চলে অবস্থান করে, সবচেয়ে খাটো ও মোটা দেখায় — মেটাকাইনেসিস) → অ্যানাফেজ (স্বল্পস্থায়ী, সেন্ট্রোমিয়ার বিভক্ত হয়ে V, L, J, I আকৃতিতে মেরুমুখী চলন) → টেলোফেজ (জলযোজন, নিউক্লিয়ার এনভেলপ পুনর্গঠন)।

২. মিয়োসিস (হ্রাসমূলক বিভাজন):
জনন মাতৃকোষে ঘটে। ক্রোমোজোম সংখ্যা অর্ধেক (2n → n) হয়ে চারটি হ্যাপ্লয়েড অপত্য কোষ তৈরি হয়।
প্রোফেজ-১ এর ৫টি উপধাপ: লেপ্টোটিন (বুকে স্টেজ) → জাইগোটিন (সিন্যাপসিস ও বাইভ্যালেন্ট গঠন) → প্যাকাইটিন (টেট্রাড গঠন, কায়াজমা ও ক্রসিং ওভার ঘটে) → ডিপ্লোটিন (প্রান্তীয়করণ শুরু, লুপ গঠন) → ডায়াকাইনেসিস (প্রান্তীয়করণ সম্পন্ন)।

৩. ক্রসিং ওভারের গুরুত্ব:
প্যাকাইটিন উপদশায় হোমোলোগাস ক্রোমোজোমের দুটি নন-সিস্টার ক্রোমাটিডের মধ্যে অংশের বিনিময়কে ক্রসিং ওভার বলে। এর ফলে জিনের নতুন বিন্যাস ঘটে, জীববৈচিত্র্য ও প্রকরণ সৃষ্টি হয় এবং বিবর্তনে সহায়তা করে।`,
        keyPoints: [
          "মেটাফেজ ধাপে ক্রোমোজোম সবচেয়ে খাটো ও মোটা হয় এবং বিষুবীয় অঞ্চলে থাকে",
          "অ্যানাফেজ ধাপে ক্রোমোজোম V (মেটাসেন্ট্রিক), L, J, I আকৃতি ধারণ করে",
          "প্যাকাইটিন উপধাপে নন-সিস্টার ক্রোমাটিডের মধ্যে ক্রসিং ওভার ঘটে",
          "মিয়োসিসে প্রজাতির ক্রোমোজোম সংখ্যা বংশপরম্পরায় ধ্রুবক থাকে",
        ],
        tags: ["বোর্ড গুরুত্বপূর্ণ", "পার্থক্য", "ধারণা"],
        isPinned: false,
      });
    }

    if (ictId) {
      starterNotes.push({
        subjectId: ictId,
        chapter: "অধ্যায় ৩: সংখ্যা পদ্ধতি ও ডিজিটাল ডিভাইস",
        title: "২-এর পরিপূরক (2's Complement) ও সার্বজনীন গেট (NAND/NOR)",
        content: `১. ২-এর পরিপূরক (2's Complement) পদ্ধতিতে বিয়োগ:
কম্পিউটার সরাসরি বিয়োগ করতে পারে না, ২-এর পরিপূরক ব্যবহার করে যোগের মাধ্যমে বিয়োগ করে।
- ১-এর পরিপূরক (1's Complement): প্রতিটি বাইনারি বিট উল্টে দেওয়া (0 → 1, 1 → 0)।
- ২-এর পরিপূরক (2's Complement): 1's Complement + 1।
- ৮-বিট রেজিস্টারে চিহ্নযুক্ত সংখ্যায় সবচেয়ে বামের বিট (MSB) হলো চিহ্ন বিট (0 হলে ধনাত্মক, 1 হলে ঋণাত্মক)।
- যোগফলে ৯ম বিট (ক্যারি বিট) সৃষ্টি হলে তা বাদ দিতে হয়। চিহ্ন বিট 1 হলে ফলাফল ঋণাত্মক (প্রকৃত মান পেতে আবার ২-এর পরিপূরক করতে হয়)।

২. বুলিয়ান অ্যালজেবরা ও ডি-মরগানের উপপাদ্য:
- প্রথম উপপাদ্য: (A + B)' = A' · B'
- দ্বিতীয় উপপাদ্য: (A · B)' = A' + B'

৩. সার্বজনীন গেট (Universal Gates):
NAND এবং NOR গেটকে সার্বজনীন গেট বলা হয়, কারণ এদের যেকোনো একটি দিয়েই তিনটি মৌলিক গেট (AND, OR, NOT) সহ যেকোনো লজিক সার্কিট বাস্তবায়ন করা যায়।
- XOR গেট (A ⊕ B = A'B + AB'): ইনপুট দুটি ভিন্ন হলে আউটপুট 1 হয়। হাফ অ্যাডারের Sum (S = A ⊕ B) এবং Carry (C = AB)।`,
        keyPoints: [
          "2's Complement = 1's Complement + 1; ৮-বিট রেজিস্টারে MSB হলো চিহ্ন বিট",
          "ডি-মরগান: (A + B)' = A' · B' এবং (A · B)' = A' + B'",
          "NAND ও NOR হলো সার্বজনীন গেট",
          "হাফ অ্যাডার: Sum = A ⊕ B, Carry = A · B",
        ],
        tags: ["সূত্র", "বোর্ড গুরুত্বপূর্ণ", "সার্কিট"],
        isPinned: false,
      });
    }

    if (starterNotes.length > 0) {
      const insertedNotes = await db.insert(notes).values(starterNotes).returning();
      const noteBySubject = new Map(insertedNotes.map((n) => [n.subjectId, n.id]));

      const starterCards: Array<{
        subjectId: number;
        noteId: number | null;
        cardType: string;
        front: string;
        back: string;
      }> = [];

      if (physics1Id) {
        starterCards.push(
          {
            subjectId: physics1Id,
            noteId: noteBySubject.get(physics1Id) ?? null,
            cardType: "gyanmulok",
            front: "সলিনয়ডাল ভেক্টর ক্ষেত্র কাকে বলে? (১ নম্বর)",
            back: "কোনো ভেক্টর ক্ষেত্রের ডাইভারজেন্স শূন্য (∇ · V = 0) হলে তাকে সলিনয়ডাল ভেক্টর ক্ষেত্র বলে।",
          },
          {
            subjectId: physics1Id,
            noteId: noteBySubject.get(physics1Id) ?? null,
            cardType: "formula",
            front: "ন্যূনতম সময়ে ও ন্যূনতম দূরত্বে নদী পার হওয়ার শর্ত ও সূত্র কী?",
            back: "ন্যূনতম সময়: α = 90°, t_min = d / v। ন্যূনতম দূরত্ব (সোজাসুজি): cosα = -u / v (যেখানে v > u), সময় t = d / √(v² - u²)।",
          }
        );
      }

      if (chem1Id) {
        starterCards.push(
          {
            subjectId: chem1Id,
            noteId: noteBySubject.get(chem1Id) ?? null,
            cardType: "onudhabon",
            front: "পটাশিয়ামের (K-19) ১৯তম ইলেকট্রন 3d অরবিটালে না গিয়ে 4s অরবিটালে যায় কেন? (২ নম্বর)",
            back: "আউফবাউ নীতি অনুসারে ইলেকট্রন প্রথমে নিম্ন শক্তির অরবিটালে প্রবেশ করে। অরবিটালের শক্তি (n + l) দ্বারা নির্ধারিত হয়। 4s এর জন্য n + l = 4 + 0 = 4, কিন্তু 3d এর জন্য n + l = 3 + 2 = 5। তাই 4s অরবিটালের শক্তি কম হওয়ায় ১৯তম ইলেকট্রন 4s-এ প্রবেশ করে।",
          },
          {
            subjectId: chem1Id,
            noteId: noteBySubject.get(chem1Id) ?? null,
            cardType: "gyanmulok",
            front: "পাউলির বর্জন নীতি কী? (১ নম্বর)",
            back: "একই পরমাণুতে যেকোনো দুটি ইলেকট্রনের চারটি কোয়ান্টাম সংখ্যার (n, l, m, s) মান কখনোই এক হতে পারে না।",
          }
        );
      }

      if (bio1Id) {
        starterCards.push({
          subjectId: bio1Id,
          noteId: noteBySubject.get(bio1Id) ?? null,
          cardType: "gyanmulok",
          front: "ক্রসিং ওভার কী এবং মিয়োসিসের কোন উপদশায় এটি ঘটে?",
          back: "একজোড়া হোমোলোগাস ক্রোমোজোমের দুটি নন-সিস্টার ক্রোমাটিডের মধ্যে অংশের বিনিময়কে ক্রসিং ওভার বলে। এটি মিয়োসিস প্রোফেজ-১ এর প্যাকাইটিন উপদশায় ঘটে।",
        });
      }

      if (ictId) {
        starterCards.push({
          subjectId: ictId,
          noteId: noteBySubject.get(ictId) ?? null,
          cardType: "onudhabon",
          front: "NAND গেটকে সার্বজনীন গেট বলা হয় কেন? (২ নম্বর)",
          back: "যে গেট দিয়ে তিনটি মৌলিক গেট (AND, OR, NOT) সহ যেকোনো ডিজিটাল লজিক সার্কিট বাস্তবায়ন করা যায় তাকে সার্বজনীন গেট বলে। শুধুমাত্র NAND গেট ব্যবহার করে সকল মৌলিক ও যৌগিক গেট তৈরি করা সম্ভব, তাই এটি সার্বজনীন গেট।",
        });
      }

      if (starterCards.length > 0) {
        await db.insert(flashcards).values(starterCards);
      }
    }
  }
}
