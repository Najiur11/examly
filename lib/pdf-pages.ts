// Reads a PDF in the browser with pdf.js (loaded from a CDN when first needed):
// its text, and — for scanned papers with little text — its pages as JPEG pictures.
// Used so AI services that can't read PDFs (Grok, Groq, OpenRouter …) still get the paper.
const PDFJS = "https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/pdf.min.mjs";
const WORKER = "https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/pdf.worker.min.mjs";

type PdfJs = {
  GlobalWorkerOptions: { workerSrc: string };
  getDocument: (src: { data: Uint8Array }) => { promise: Promise<PdfDoc> };
};
type PdfDoc = { numPages: number; getPage: (n: number) => Promise<PdfPage> };
type PdfPage = {
  getTextContent: () => Promise<{ items: { str?: string; hasEOL?: boolean }[] }>;
  getViewport: (o: { scale: number }) => { width: number; height: number };
  render: (o: { canvasContext: CanvasRenderingContext2D; viewport: { width: number; height: number } }) => { promise: Promise<void> };
};

let loading: Promise<PdfJs> | null = null;
function pdfjs(): Promise<PdfJs> {
  // Loaded at run time from the CDN, so the app's bundle stays small
  loading ??= (new Function("u", "return import(u)")(PDFJS) as Promise<PdfJs>).then((m) => {
    m.GlobalWorkerOptions.workerSrc = WORKER;
    return m;
  });
  return loading;
}

export async function readPdf(bytes: ArrayBuffer, maxPages = 15): Promise<{ text: string; pages: string[] }> {
  try {
    const lib = await pdfjs();
    const doc = await lib.getDocument({ data: new Uint8Array(bytes) }).promise;
    const n = Math.min(doc.numPages, 60);
    let text = "";
    for (let i = 1; i <= n; i++) {
      const page = await doc.getPage(i);
      const tc = await page.getTextContent();
      text += tc.items.map((it) => (it.str ?? "") + (it.hasEOL ? "\n" : " ")).join("") + "\n\n";
    }
    // Little text → probably a scan: send the pages as pictures too
    const pages: string[] = [];
    if (text.replace(/\s+/g, "").length < 80 * n) {
      for (let i = 1; i <= Math.min(doc.numPages, maxPages); i++) {
        const page = await doc.getPage(i);
        const base = page.getViewport({ scale: 1 });
        const viewport = page.getViewport({ scale: Math.min(2, 1400 / base.width) });
        const canvas = document.createElement("canvas");
        canvas.width = Math.round(viewport.width);
        canvas.height = Math.round(viewport.height);
        const ctx = canvas.getContext("2d");
        if (!ctx) break;
        await page.render({ canvasContext: ctx, viewport }).promise;
        pages.push(canvas.toDataURL("image/jpeg", 0.72).split(",")[1] ?? "");
      }
    }
    return { text: text.trim(), pages };
  } catch {
    // pdf.js couldn't load (offline?) — Gemini can still read the PDF itself
    return { text: "", pages: [] };
  }
}
