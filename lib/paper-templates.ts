// Ready-made question paper layouts a teacher picks when making an exam.
// Section titles are in Bangla, as on a Bangladeshi question paper; the teacher can rename them.
export type SectionKind = "creative" | "mcq" | "short" | "mixed";
export type TemplateSection = { title: string; instructions?: string; kind: SectionKind };
export type PaperTemplate = {
  id: string;
  name: string;
  description: string;
  minutes: number;
  shuffle: boolean;
  sections: TemplateSection[];
};

export const PAPER_TEMPLATES: PaperTemplate[] = [
  {
    id: "board",
    name: "SSC / HSC board pattern",
    description: "Creative (CQ) 70 + MCQ 30",
    minutes: 180,
    shuffle: false,
    sections: [
      { title: "ক বিভাগ: সৃজনশীল প্রশ্ন", instructions: "যেকোনো ৭টি প্রশ্নের উত্তর দাও", kind: "creative" },
      { title: "খ বিভাগ: বহুনির্বাচনি প্রশ্ন", instructions: "সঠিক উত্তরটি বেছে নাও", kind: "mcq" },
    ],
  },
  {
    id: "full",
    name: "Full paper",
    description: "Creative, MCQ, short questions and other types",
    minutes: 180,
    shuffle: false,
    sections: [
      { title: "১ম বিভাগ: সৃজনশীল / ব্যাখ্যামূলক প্রশ্ন", kind: "creative" },
      { title: "২য় বিভাগ: বহুনির্বাচনি প্রশ্ন", instructions: "সঠিক উত্তরটি বেছে নাও", kind: "mcq" },
      { title: "৩য় বিভাগ: সংক্ষিপ্ত প্রশ্ন", kind: "short" },
      { title: "৪র্থ বিভাগ: অন্যান্য প্রশ্ন", instructions: "শূন্যস্থান পূরণ, সত্য/মিথ্যা ইত্যাদি", kind: "mixed" },
    ],
  },
  {
    id: "mcq",
    name: "MCQ only",
    description: "One section of multiple-choice questions",
    minutes: 30,
    shuffle: true,
    sections: [{ title: "বহুনির্বাচনি প্রশ্ন", instructions: "সঠিক উত্তরটি বেছে নাও", kind: "mcq" }],
  },
  {
    id: "weekly",
    name: "Weekly / monthly test",
    description: "MCQ + short questions",
    minutes: 60,
    shuffle: false,
    sections: [
      { title: "ক বিভাগ: বহুনির্বাচনি প্রশ্ন", kind: "mcq" },
      { title: "খ বিভাগ: সংক্ষিপ্ত প্রশ্ন", kind: "short" },
    ],
  },
  {
    id: "blank",
    name: "Blank paper",
    description: "Start empty and add your own sections",
    minutes: 60,
    shuffle: false,
    sections: [],
  },
];

export const templateById = (id: string) => PAPER_TEMPLATES.find((t) => t.id === id) ?? null;
