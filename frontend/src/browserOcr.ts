import { createWorker, OEM, PSM } from "tesseract.js";
import workerPath from "tesseract.js/dist/worker.min.js?url";
import corePath from "tesseract.js-core/tesseract-core-lstm.wasm.js?url";
import { receiptFields } from "./receiptFields";
import { detectedKeys } from "./scan";

async function pdfInput(file: File) {
  const [{ getDocument, GlobalWorkerOptions }, { default: pdfWorker }] = await Promise.all([
    import("pdfjs-dist/legacy/build/pdf.mjs"), import("pdfjs-dist/legacy/build/pdf.worker.min.mjs?url"),
  ]);
  GlobalWorkerOptions.workerSrc = pdfWorker;
  const task = getDocument({ data: await file.arrayBuffer(), enableXfa: false, stopAtErrors: true, maxImageSize: 24_000_000, useWasm: false, useWorkerFetch: false });
  try {
    const pdf = await task.promise;
    const page = await pdf.getPage(1);
    const content = await page.getTextContent();
    const rows: { y: number; text: string[] }[] = [];
    for (const item of content.items) {
      if (!("str" in item)) continue;
      const y = item.transform[5];
      const last = rows[rows.length - 1];
      if (last && Math.abs(y - last.y) < 3) last.text.push(item.str);
      else rows.push({ y, text: [item.str] });
    }
    const text = rows.map((r) => r.text.join(" ")).join("\n");
    const fields = receiptFields(text);
    if (detectedKeys(fields).length > 0) return { fields };
    const view = page.getViewport({ scale: 1 });
    const viewport = page.getViewport({ scale: Math.min(3, 2100 / Math.max(view.width, view.height)) });
    const canvas = document.createElement("canvas");
    canvas.width = Math.ceil(viewport.width);
    canvas.height = Math.ceil(viewport.height);
    await page.render({ canvas, viewport }).promise;
    const image = await new Promise<Blob>((resolve, reject) => canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error("PDF image unavailable")), "image/png"));
    canvas.width = canvas.height = 0;
    return { image };
  } finally { await task.destroy(); }
}

/** The document bytes stay on device. Worker, WASM and language data are app assets. */
export async function recognizeReceipt(file: File, signal: AbortSignal) {
  if (signal.aborted) throw new DOMException("Canceled", "AbortError");
  const pdf = /\.pdf$/i.test(file.name) ? await pdfInput(file) : null;
  if (pdf?.fields) return pdf.fields;
  if (signal.aborted) throw new DOMException("Canceled", "AbortError");
  let failure: (reason?: unknown) => void = () => undefined;
  const canceled = new Promise<never>((_, reject) => { failure = reject; });
  const abort = () => failure(new DOMException("Canceled", "AbortError"));
  signal.addEventListener("abort", abort, { once: true });
  const worker = createWorker(["heb", "eng"], OEM.LSTM_ONLY, {
    workerPath, corePath, langPath: new URL("ocr-models/v1", new URL(import.meta.env.BASE_URL, location.origin)).href,
    workerBlobURL: false, cachePath: "warranty-ocr-v1", errorHandler: failure,
  });
  try {
    const engine = await Promise.race([worker, canceled]);
    await Promise.race([engine.setParameters({ tessedit_pageseg_mode: PSM.AUTO }), canceled]);
    const input = pdf?.image ?? file;
    const { data } = await Promise.race([engine.recognize(input), canceled]);
    return data.confidence >= 45 ? receiptFields(data.text) : {};
  } finally {
    signal.removeEventListener("abort", abort);
    // Initialization may complete after cancellation; reclaim the worker then as well.
    void worker.then((engine) => engine.terminate()).catch(() => undefined);
  }
}
