import "server-only";

import PDFDocument from "pdfkit";
import { join } from "node:path";
import { setImmediate as yieldToEventLoop } from "node:timers/promises";
import { loadQuestionBankPdfImage, type PdfImage } from "./questionBankPdfImages";

export type PdfQuestion = {
  questionText: string;
  questionImage?: string;
  options: string[];
  correctAnswer: number;
  explanation?: { text?: string; image?: string };
};

export class QuestionBankPdfError extends Error {
  constructor(message: string, public status = 422) { super(message); }
}

export function questionBankPdfFilename(title: string) {
  const name = title.normalize("NFKD").replace(/\p{M}/gu, "").replace(/[^a-zA-Z0-9 _-]/g, "")
    .trim().replace(/[\s_-]+/g, "-").slice(0, 100).replace(/-$/, "").toLowerCase();
  return `${name || "question-bank"}.pdf`;
}

export async function createQuestionBankPdf(
  title: string,
  questions: PdfQuestion[],
  { signal = AbortSignal.timeout(50_000), loadImage = loadQuestionBankPdfImage }: {
    signal?: AbortSignal;
    loadImage?: (url: string, signal: AbortSignal) => Promise<PdfImage>;
  } = {},
): Promise<Buffer> {
  if (!questions.length) throw new QuestionBankPdfError("This bank has no questions to export.", 400);
  const doc = new PDFDocument({ size: "A4", margins: { top: 52, bottom: 54, left: 54, right: 54 }, bufferPages: true,
    info: { Title: title, Author: "Urologics", Subject: "Question bank with answers and explanations" } });
  doc.registerFont("Paper", join(process.cwd(), "assets/fonts/Tinos-Regular.ttf"));
  doc.registerFont("PaperBold", join(process.cwd(), "assets/fonts/Tinos-Bold.ttf"));
  const width = doc.page.width - 108;
  const bottom = () => doc.page.height - 54;
  const ensureSpace = (height: number) => { if (doc.y + height > bottom()) doc.addPage(); };
  const measure = (text: string, bold = false, size = 10) => doc.font(bold ? "PaperBold" : "Paper").fontSize(size)
    .heightOfString(text, { width, lineGap: 3 });
  const imageSize = (image: PdfImage) => {
    const scale = Math.min(width / image.width, 220 / image.height, 1);
    return { width: image.width * scale, height: image.height * scale };
  };
  const writeImage = (image: PdfImage | null) => {
    if (!image) return;
    const size = imageSize(image);
    ensureSpace(size.height + 16);
    const y = doc.y;
    doc.image(image.data, 54 + (width - size.width) / 2, y, size);
    doc.x = 54;
    doc.y = y + size.height + 14;
  };
  const imageCache = new Map<string, PdfImage>();
  let imageBytes = 0;
  const getImage = async (url: string | undefined, number: number, kind: string) => {
    if (!url?.trim()) return null;
    if (imageCache.has(url)) return imageCache.get(url)!;
    try {
      signal.throwIfAborted();
      const image = await loadImage(url, signal);
      imageBytes += image.data.length;
      if (imageBytes > 40 * 1024 * 1024) throw new Error("Image limit exceeded.");
      imageCache.set(url, image);
      return image;
    } catch {
      throw new QuestionBankPdfError(`Question ${number}: the ${kind} image could not be included. Check its image URL and try again.`);
    }
  };

  return new Promise<Buffer>((resolve, reject) => {
    const chunks: Buffer[] = [];
    let bytes = 0;
    doc.on("data", (chunk: Buffer) => {
      bytes += chunk.length;
      if (bytes > 40 * 1024 * 1024) doc.destroy(new QuestionBankPdfError("The PDF is too large to download.", 413));
      else chunks.push(chunk);
    });
    doc.on("error", reject);
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    const write = async () => {
      doc.font("PaperBold").fontSize(22).fillColor("#111827").text("Urologics", { align: "center" });
      doc.moveDown(0.3).fontSize(15).text(title, { align: "center", lineGap: 3 });
      doc.moveDown(0.8);
      doc.moveTo(54, doc.y).lineTo(54 + width, doc.y).lineWidth(0.6).strokeColor("#9ca3af").stroke();
      doc.y += 20;

      for (const [index, question] of questions.entries()) {
        if (index % 10 === 0) await yieldToEventLoop(undefined, { signal });
        signal.throwIfAborted();
        if (doc.destroyed) return;
        const questionImage = await getImage(question.questionImage, index + 1, "question");
        const explanationImage = await getImage(question.explanation?.image, index + 1, "explanation");
        const stem = `${index + 1}. ${question.questionText || "Question text not provided."}`;
        const options = (question.options || []).map((option, i) => `${String.fromCharCode(65 + i)}. ${option}`);
        const answer = Number.isInteger(question.correctAnswer) && question.correctAnswer >= 0 && question.correctAnswer < options.length
          ? options[question.correctAnswer] : "Not specified";
        const explanation = question.explanation?.text?.trim() || "Not provided.";
        const height = measure(stem, true, 11) + 10 + options.reduce((sum, option) => sum + measure(option) + 5, 0)
          + measure(`Correct answer: ${answer}`, true) + measure("Explanation", true) + measure(explanation) + 32
          + (questionImage ? imageSize(questionImage).height + 14 : 0) + (explanationImage ? imageSize(explanationImage).height + 14 : 0);
        ensureSpace(height <= doc.page.height - 106 ? height : Math.min(measure(stem, true, 11) + 45, 120));
        doc.x = 54;
        doc.font("PaperBold").fontSize(11).fillColor("#111827").text(stem, { width, lineGap: 3 });
        doc.y += 10;
        writeImage(questionImage);
        for (const option of options) {
          const optionHeight = measure(option);
          ensureSpace(Math.min(optionHeight + 5, 90));
          doc.font("Paper").fontSize(10).text(option, 54, doc.y, { width, lineGap: 3 });
          doc.y += 5;
        }
        ensureSpace(55);
        doc.y += 5;
        doc.font("PaperBold").fontSize(10).text(`Correct answer: ${answer}`, 54, doc.y, { width, lineGap: 3 });
        doc.y += 9;
        ensureSpace(45);
        doc.font("PaperBold").text("Explanation", 54, doc.y, { width, lineGap: 3 });
        doc.y += 4;
        doc.font("Paper").text(explanation, 54, doc.y, { width, lineGap: 3 });
        doc.y += 10;
        writeImage(explanationImage);
        doc.y += 16;
      }
      const range = doc.bufferedPageRange();
      for (let page = range.start; page < range.start + range.count; page++) {
        doc.switchToPage(page);
        // Footer text sits outside the body margin; PDFKit otherwise adds a page.
        const bodyMargin = doc.page.margins.bottom;
        doc.page.margins.bottom = 0;
        doc.font("Paper").fontSize(8).fillColor("#6b7280").text(`Page ${page + 1} of ${range.count}`, 54, doc.page.height - 34,
          { width, align: "center", lineBreak: false });
        doc.page.margins.bottom = bodyMargin;
      }
      doc.end();
    };
    void write().catch(error => doc.destroy(error));
  });
}
