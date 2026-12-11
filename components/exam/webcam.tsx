"use client";

import { useT } from "@/components/i18n";
import { useEffect, useRef, useState } from "react";
import { createClient } from "@/utils/supabase/client";

// Takes a small webcam photo about once a minute and uploads it for the teacher.
// If the camera is refused or switched off, that is recorded once.
export function WebcamProctor({ attemptId, onCameraOff }: { attemptId: string; onCameraOff: () => void }) {
  const t = useT();
  const video = useRef<HTMLVideoElement>(null);
  const [state, setState] = useState<"starting" | "on" | "off">("starting");
  const reported = useRef(false);

  useEffect(() => {
    let stream: MediaStream | null = null;
    let timer: ReturnType<typeof setInterval> | null = null;
    const off = () => {
      setState("off");
      if (!reported.current) {
        reported.current = true;
        onCameraOff();
      }
    };
    const snap = async () => {
      const v = video.current;
      if (!v || v.readyState < 2) return;
      const canvas = document.createElement("canvas");
      canvas.width = 320;
      canvas.height = Math.round((320 * (v.videoHeight || 240)) / (v.videoWidth || 320));
      canvas.getContext("2d")?.drawImage(v, 0, 0, canvas.width, canvas.height);
      const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", 0.6));
      if (!blob) return;
      await createClient().storage.from("proctor-snapshots").upload(`${attemptId}/${Date.now()}.jpg`, blob, { contentType: "image/jpeg" });
    };
    (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { width: 320, height: 240, facingMode: "user" }, audio: false });
        if (video.current) {
          video.current.srcObject = stream;
          await video.current.play().catch(() => {});
        }
        setState("on");
        stream.getVideoTracks()[0]?.addEventListener("ended", off);
        setTimeout(() => void snap(), 3000);
        timer = setInterval(() => void snap(), 60_000);
      } catch {
        off();
      }
    })();
    return () => {
      if (timer) clearInterval(timer);
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, [attemptId, onCameraOff]);

  return (
    <div className="fixed end-3 bottom-3 z-40 overflow-hidden rounded-xl border-2 border-surface bg-night shadow-lg print:hidden">
      <video ref={video} muted playsInline className={`h-20 w-28 object-cover ${state === "on" ? "" : "hidden"}`} aria-label={t("Your webcam")} />
      {state !== "on" ? (
        <p className="w-40 p-2 text-[11px] leading-snug text-white">
          {state === "starting" ? t("Starting the camera…") : t("Camera is off. Your teacher will see this. Allow the camera in your browser to fix it.")}
        </p>
      ) : null}
    </div>
  );
}
