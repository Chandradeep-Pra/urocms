import path from "node:path";
import PDFDocument from "pdfkit";
import QRCode from "qrcode";

export type Award = {
  kind: "course" | "mock";
  sourceId: string;
  candidateName: string;
  title: string;
  startsAt: string;
  endsAt: string;
  issuedAt: string;
  rank: number | null;
};

export async function renderCertificate(
  award: Award,
  verifyUrl: string,
  preview = false,
): Promise<Buffer> {
  const art = (file: string) =>
    path.join(process.cwd(), "assets", "certificates", file);
  const doc = new PDFDocument({
    size: [841.89, 595.28],
    margin: 0,
    info: { Title: award.title, Author: "Urologics" },
  });
  const parts: Buffer[] = [];
  const output = new Promise<Buffer>((resolve, reject) => {
    doc.on("data", (chunk) => parts.push(chunk));
    doc.on("error", reject);
    doc.on("end", () => resolve(Buffer.concat(parts)));
  });
  doc.scale(doc.page.width / 1491, doc.page.height / 1055);
  doc.image(art("completion.png"), 0, 0, { width: 1491, height: 1055 });
  for (const weight of ["Regular", "Bold"]) {
    doc.registerFont(
      weight,
      path.join(process.cwd(), "assets", "fonts", `Tinos-${weight}.ttf`),
    );
  }
  function centered(
    value: string,
    y: number,
    maxSize: number,
    width: number,
    font = "Regular",
    color = "#ffffff",
  ) {
    doc.font(font).fontSize(maxSize);
    const size = Math.min(
      maxSize,
      (maxSize * width) / Math.max(1, doc.widthOfString(value)),
    );
    doc.fontSize(size).fillColor(color);
    doc.text(
      value,
      (1491 - doc.widthOfString(value)) / 2,
      y + (maxSize - size) / 2,
      { lineBreak: false },
    );
  }
  const date = (value: string, day = false) =>
    new Intl.DateTimeFormat("en-GB", {
      month: day ? "long" : "short",
      year: "numeric",
      day: day ? "numeric" : undefined,
      timeZone: "UTC",
    }).format(new Date(value));
  if (award.kind === "mock") {
    doc.image(art("title.png"), 290, 278);
    doc.image(art("verb.png"), 639, 526);
    centered(
      "Top Performer Certificate",
      276,
      91,
      1170,
      "Times-Italic",
      "#ffdc75",
    );
    centered(`achieved rank ${award.rank} in`, 526, 34, 800);
  }
  centered(award.candidateName, 426, 72, 1050, "Bold");
  centered(award.title, 563, 70, 1170, "Bold", "#ffdb77");
  const dates =
    award.kind === "course"
      ? `From ${date(award.startsAt)} to ${date(award.endsAt)}, conducted online by Urologics.`
      : `Held on ${date(award.startsAt, true)}, conducted online by Urologics.`;
  centered(dates, 658, 34, 1130);
  doc.image(art("signature.png"), 605, 736, {
    fit: [281, 85],
    align: "center",
    valign: "center",
  });
  // Mask the legacy white square and caption in the source artwork. The QR
  // itself has no fill behind the modules, leaving the navy artwork visible.
  doc.rect(1257, 808, 163, 169).fill("#091934");
  // Preserve the quiet zone and solid finder patterns for scanning.
  const qr = QRCode.create(verifyUrl, { errorCorrectionLevel: "H" }).modules;
  const qrSize = 150;
  const left = 1262;
  const top = 791;
  const unit = qrSize / (qr.size + 8);
  doc.fillColor("#ffdb77");
  for (let row = 0; row < qr.size; row++) {
    for (let col = 0; col < qr.size; col++) {
      if (!qr.get(row, col)) continue;
      const x = left + (col + 4) * unit;
      const y = top + (row + 4) * unit;
      const finder = (row < 7 && col < 7) || (row < 7 && col >= qr.size - 7) || (row >= qr.size - 7 && col < 7);
      if (finder) doc.rect(x, y, unit + 0.015, unit + 0.015).fill();
      else doc.circle(x + unit / 2, y + unit / 2, unit * 0.49).fill();
    }
  }
  doc.link(left, top, qrSize, qrSize, verifyUrl);
  if (preview) doc.font("Bold").fontSize(24).fillColor("#ffdb77").text("PREVIEW - NOT ISSUED", 90, 965, {lineBreak:false});
  doc.end();
  return output;
}
