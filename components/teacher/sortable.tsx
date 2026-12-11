"use client";

import { useState, useTransition, type ReactNode } from "react";
import { reorderQuestions } from "@/app/teacher/paper-actions";
import { useT } from "@/components/i18n";

// Drag a question card by its handle to change the order inside a section
export function SortableQuestions({ examId, items, locked }: { examId: string; items: { id: string; node: ReactNode }[]; locked: boolean }) {
  const t = useT();
  const [order, setOrder] = useState(items.map((i) => i.id));
  const [dragging, setDragging] = useState<string | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [, start] = useTransition();
  // New questions from the server reset the order
  const key = items.map((i) => i.id).join(",");
  const [seen, setSeen] = useState(key);
  if (seen !== key) {
    setSeen(key);
    setOrder(items.map((i) => i.id));
  }
  const byId = new Map(items.map((i) => [i.id, i.node]));

  const drop = (target: string) => {
    if (!dragging || dragging === target) return;
    const next = order.filter((x) => x !== dragging);
    next.splice(next.indexOf(target) + (order.indexOf(dragging) < order.indexOf(target) ? 1 : 0), 0, dragging);
    setOrder(next);
    start(async () => {
      const r = await reorderQuestions(examId, next);
      if (r.error) {
        setError(r.error);
        setOrder(items.map((i) => i.id));
      }
    });
  };

  return (
    <>
      <ol className="flex flex-col gap-3">
        {order.map((id) => (
          <li
            key={id}
            draggable={!locked}
            onDragStart={(e) => {
              setDragging(id);
              e.dataTransfer.effectAllowed = "move";
            }}
            onDragOver={(e) => {
              if (!dragging) return;
              e.preventDefault();
              setOver(id);
            }}
            onDragLeave={() => setOver((o) => (o === id ? null : o))}
            onDrop={(e) => {
              e.preventDefault();
              drop(id);
              setOver(null);
            }}
            onDragEnd={() => {
              setDragging(null);
              setOver(null);
            }}
            className={`relative rounded-2xl transition ${dragging === id ? "opacity-40" : ""} ${over === id && dragging !== id ? "ring-2 ring-brand" : ""}`}
          >
            {locked ? null : (
              <span aria-hidden title={t("Drag to move")} className="absolute top-3 -start-6 hidden cursor-grab text-lg text-muted select-none sm:block print:hidden">
                ⋮⋮
              </span>
            )}
            {byId.get(id)}
          </li>
        ))}
      </ol>
      {error ? (
        <p role="alert" className="text-sm text-wrong">
          {error}
        </p>
      ) : null}
    </>
  );
}
