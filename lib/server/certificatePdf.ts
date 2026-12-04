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
  // Vector modules keep the small QR sharp on paper. Leave a four-module quiet zone.
  const qr = QRCode.create(verifyUrl, { errorCorrectionLevel: "H" }).modules;
  const qrSize = 150;
  const left = 1262;
  const top = 791;
  const unit = qrSize / (qr.size + 8);
  doc.rect(left, top, qrSize, qrSize).fill("#ffffff");
  doc.fillColor("#07162c");
  for (let row = 0; row < qr.size; row++) {
    for (let col = 0; col < qr.size; col++) {
      if (qr.get(row, col))
        doc.rect(
          left + (col + 4) * unit,
          top + (row + 4) * unit,
          unit + 0.015,
          unit + 0.015,
        );
    }
  }
  doc.fill();
  // Keep the three finder squares clear and protect the crest with a narrow ivory rim.
  doc.roundedRect(1325, 854, 24, 24, 3).fill("#fff8df");
  doc.roundedRect(1326, 855, 22, 22, 2).fill("#0b1930");
  doc.image(art("crest.png"), 1328, 856, { fit: [18, 20], align: "center" });
  doc.link(left, top, qrSize, qrSize, verifyUrl);
  doc.end();
  return output;
}
