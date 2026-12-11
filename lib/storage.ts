// Public link to a picture in the question-images bucket
export function questionImageUrl(path: string | null | undefined) {
  if (!path) return null;
  const base = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
  return `${base}/storage/v1/object/public/question-images/${path.split("/").map(encodeURIComponent).join("/")}`;
}

export const QUESTION_IMAGE_TYPES = ["image/png", "image/jpeg", "image/gif", "image/webp"];
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
export const MAX_ANSWER_FILE_BYTES = 10 * 1024 * 1024;

// Keep file names safe for storage paths
export function safeFileName(name: string) {
  const dot = name.lastIndexOf(".");
  const ext = dot > 0 ? name.slice(dot + 1).toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 8) : "";
  const stem = (dot > 0 ? name.slice(0, dot) : name).replace(/[^\w\- ]+/g, "").trim().replace(/\s+/g, "-").slice(0, 60) || "file";
  return ext ? `${stem}.${ext}` : stem;
}

// Public link to an institute's logo (institute-logos bucket)
export function instituteLogoUrl(path: string | null | undefined) {
  if (!path) return null;
  const base = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
  return `${base}/storage/v1/object/public/institute-logos/${path.split("/").map(encodeURIComponent).join("/")}`;
}
