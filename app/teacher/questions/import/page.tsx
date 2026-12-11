import { getT } from "@/lib/i18n-server";
import { Suspense } from "react";
import Link from "next/link";
import { requireRole } from "@/lib/auth";
import { Card, Loading, PageHeader } from "@/components/ui";
import { ImportQuestions } from "@/components/teacher/import-questions";

export default function ImportPage() {
  return (
    <Suspense fallback={<Loading />}>
      <Import />
    </Suspense>
  );
}

async function Import() {
  const t = await getT();
  await requireRole("teacher");
  return (
    <div className="flex flex-col gap-8">
      <div>
        <Link href="/teacher/questions" className="text-sm font-semibold text-muted hover:text-ink">
          {t("← Question bank")}</Link>
        <div className="mt-3">
          <PageHeader title={t("Import questions")} subtitle={t("Add many questions at once from Excel, CSV or Word. You’ll see every question before anything is saved.")} />
        </div>
      </div>
      <div className="grid grid-cols-1 items-start gap-6 xl:grid-cols-[1fr_420px]">
        <Card className="order-2 xl:order-1">
          <ImportQuestions />
        </Card>
        <div className="order-1 flex flex-col gap-6 xl:order-2">
          <Card>
            <h2 className="font-display text-lg font-bold">{t("Excel or CSV")}</h2>
            <p className="mt-1 text-sm text-muted">{t("One question per row. The first row holds the column names:")}</p>
            <p className="mt-3 rounded-xl bg-paper p-3 font-mono text-xs leading-relaxed break-words">
              {t("type, question, option_a … option_f, correct, accepted, topic, difficulty, explanation")}</p>
            <ul className="mt-3 flex list-disc flex-col gap-1.5 ps-5 text-sm text-muted">
              <li><b className="text-ink">type</b>{t(": single, multi, truefalse, short, essay, blank, matching, ordering, file")}</li>
              <li><b className="text-ink">correct</b>{t(": letters like")}{" "}<code>A</code> or <code>A,C</code>{t("; True/False for true/false")}</li>
              <li><b className="text-ink">accepted</b>{t(": short answers, separated by")}{" "}<code>|</code></li>
              <li><b className="text-ink">blank</b>{t(": write blanks as")}{" "}<code>[[answer]]</code> {t("in the question")}</li>
              <li><b className="text-ink">matching</b>{t(": options like")}{" "}<code>Bangladesh = Dhaka</code></li>
              <li><b className="text-ink">ordering</b>{t(": options in the right order")}</li>
            </ul>
            <p className="mt-3 text-xs text-muted">{t("For Bangla text, save CSV as “CSV UTF-8”, or just upload the .xlsx file.")}</p>
          </Card>
          <Card>
            <h2 className="font-display text-lg font-bold">{t("Word (.docx)")}</h2>
            <p className="mt-1 text-sm text-muted">{t("Type the numbers and letters yourself (turn off automatic numbering). Put * after each right option.")}</p>
            <pre className="mt-3 overflow-x-auto rounded-xl bg-paper p-3 font-mono text-xs leading-relaxed">{`1. What is the capital of Bangladesh?
A) Dhaka *
B) Khulna
Topic: Geography
Difficulty: 1

2. Which river is the largest?
Answer: Padma | The Padma

3. Water boils at [[100]] °C.

4. Sound is faster in water.
Type: truefalse
Answer: True

5. Describe a winter morning.
Type: essay`}</pre>
          </Card>
        </div>
      </div>
    </div>
  );
}
