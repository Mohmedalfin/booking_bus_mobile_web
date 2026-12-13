import PDFDocument from "pdfkit";
import { formatWibDateTime } from "../../common/wib-time.js";
import type { InvoiceDocument } from "./invoice-document.js";
import {
  formatInteger,
  formatRupiah,
  type CellValue,
  type ReportColumn,
  type TabularReport,
} from "./report-model.js";

// Built-in Helvetica (WinAnsi): no font files to ship; covers Indonesian Latin text.
const FONT = "Helvetica";
const BOLD = "Helvetica-Bold";
const MUTED = "#555555";

/** Renders into memory; documents are small and must be complete before headers are sent. */
function toBuffer(doc: PDFKit.PDFDocument, draw: () => void): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    doc.on("data", (chunk: Buffer) => chunks.push(chunk));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);
    try {
      draw();
      doc.end();
    } catch (error) {
      reject(error);
    }
  });
}

function footer(doc: PDFKit.PDFDocument, text: string) {
  const range = doc.bufferedPageRange();
  for (let i = range.start; i < range.start + range.count; i += 1) {
    doc.switchToPage(i);
    // Writing below the bottom margin would make pdfkit add a blank page.
    const margin = doc.page.margins.bottom;
    doc.page.margins.bottom = 0;
    const bottom = doc.page.height - margin + 10;
    doc
      .font(FONT)
      .fontSize(7)
      .fillColor(MUTED)
      .text(
        `${text} — halaman ${i + 1} dari ${range.count}`,
        doc.page.margins.left,
        bottom,
        {
          width:
            doc.page.width - doc.page.margins.left - doc.page.margins.right,
          align: "center",
          lineBreak: false,
        },
      );
    doc.page.margins.bottom = margin;
  }
}

// ---------------------------------------------------------------------------
// Invoice (BR-RPT-09)
// ---------------------------------------------------------------------------

export function renderInvoicePdf(model: InvoiceDocument): Promise<Buffer> {
  const doc = new PDFDocument({
    size: "A4",
    margin: 48,
    bufferPages: true,
    info: {
      Title: `${model.isReceipt ? "Invoice Lunas" : "Tagihan"} ${model.invoiceCode}`,
      Author: model.issuer,
    },
  });
  return toBuffer(doc, () => {
    const left = doc.page.margins.left;
    const width = doc.page.width - left - doc.page.margins.right;
    const row = (
      label: string,
      value: string,
      opts: { bold?: boolean } = {},
    ) => {
      const y = doc.y;
      doc
        .font(FONT)
        .fontSize(9)
        .fillColor("black")
        .text(label, left, y, { width: width * 0.4 });
      doc.font(opts.bold ? BOLD : FONT).text(value, left + width * 0.4, y, {
        width: width * 0.6,
        align: "right",
      });
      doc.moveDown(0.3);
    };

    doc.font(BOLD).fontSize(16).text(model.issuer, left, doc.y);
    doc
      .font(BOLD)
      .fontSize(12)
      .text(`INVOICE ${model.kindLabel.toUpperCase()}`, { continued: false });
    doc.moveDown(0.3);
    // Standing banner: a bill must never look like a receipt.
    const bannerY = doc.y;
    const color =
      model.standing === "PAID"
        ? "#1b7f3b"
        : model.standing === "UNPAID"
          ? "#b26a00"
          : "#a11b1b";
    doc.rect(left, bannerY, width, 22).fill(color);
    doc
      .fillColor("white")
      .font(BOLD)
      .fontSize(11)
      .text(`STATUS: ${model.standingLabel}`, left + 8, bannerY + 6, {
        width: width - 16,
      });
    doc.fillColor("black");
    doc.y = bannerY + 30;

    row("No. invoice", model.invoiceCode, { bold: true });
    row("Kode booking", model.bookingCode);
    row("Diterbitkan", `${model.issuedAt} WIB`);
    if (model.dueAt) row("Jatuh tempo", `${model.dueAt} WIB`);
    row("Dicetak", `${model.printedAt} WIB`);
    doc.moveDown(0.5);

    doc.font(BOLD).fontSize(10).text("Pemesan", left);
    doc.moveDown(0.2);
    row("Nama", model.customer.name);
    if (model.customer.institution) row("Instansi", model.customer.institution);
    row("Telepon", model.customer.phone);
    row("Email", model.customer.email);
    doc.moveDown(0.5);

    doc.font(BOLD).fontSize(10).text("Perjalanan", left);
    doc.moveDown(0.2);
    row("Paket", model.packageName);
    row(
      "Bus",
      `${model.bus.code} — ${model.bus.name} (${model.bus.type}, ${model.bus.capacity} kursi)`,
    );
    row("Berangkat", `${model.trip.start} WIB`);
    row("Selesai", `${model.trip.end} WIB`);
    row("Penjemputan", model.trip.pickup);
    row("Tujuan", model.trip.destination);
    row("Peserta", `${model.trip.participants} orang`);
    doc.moveDown(0.5);

    // Price lines
    doc.font(BOLD).fontSize(10).text("Rincian harga", left);
    doc.moveDown(0.3);
    const cols = [0.46, 0.12, 0.21, 0.21];
    const header = ["Uraian", "Jumlah", "Harga satuan", "Subtotal"];
    const drawCells = (cells: string[], bold: boolean) => {
      const y = doc.y;
      let x = left;
      cells.forEach((cell, i) => {
        doc
          .font(bold ? BOLD : FONT)
          .fontSize(9)
          .text(cell, x, y, {
            width: width * cols[i] - 4,
            align: i === 0 ? "left" : "right",
          });
        x += width * cols[i];
      });
      doc.y = Math.max(doc.y, y + 12);
      doc.moveDown(0.2);
    };
    drawCells(header, true);
    doc
      .moveTo(left, doc.y)
      .lineTo(left + width, doc.y)
      .strokeColor("#999999")
      .stroke();
    doc.moveDown(0.2);
    for (const line of model.lines) {
      drawCells(
        [
          line.label,
          formatInteger(line.quantity),
          formatRupiah(line.unitAmount),
          formatRupiah(line.lineTotal),
        ],
        false,
      );
    }
    doc
      .moveTo(left, doc.y)
      .lineTo(left + width, doc.y)
      .stroke();
    doc.moveDown(0.4);
    row("Subtotal bus", formatRupiah(model.subtotalBus));
    row("Biaya tambahan", formatRupiah(model.feesTotal));
    row("Total biaya sewa", formatRupiah(model.total), { bold: true });
    row("Uang muka (DP)", formatRupiah(model.dpAmount));
    row("Pelunasan", formatRupiah(model.balanceAmount));
    doc.moveDown(0.3);
    row(
      `Jumlah invoice ini (${model.kindLabel})`,
      formatRupiah(model.invoiceAmount),
      { bold: true },
    );
    row("Total sudah dibayar (booking)", formatRupiah(model.paidTotal));
    row("Sisa kewajiban (booking)", formatRupiah(model.outstanding));

    if (model.payments.length > 0) {
      doc.moveDown(0.5);
      doc
        .font(BOLD)
        .fontSize(10)
        .text("Pembayaran terverifikasi untuk invoice ini", left);
      doc.moveDown(0.2);
      for (const payment of model.payments) {
        row(
          `${payment.paidAt} WIB — ref. ${payment.orderId}`,
          formatRupiah(payment.amount),
        );
      }
    }
    doc.moveDown(0.6);
    for (const note of model.notes) {
      doc
        .font(FONT)
        .fontSize(8)
        .fillColor(MUTED)
        .text(note, left, doc.y, { width });
    }
    doc.fillColor("black");
    footer(doc, `${model.invoiceCode} — waktu dalam WIB (Asia/Jakarta)`);
  });
}

// ---------------------------------------------------------------------------
// Tabular reports (BR-RPT-06)
// ---------------------------------------------------------------------------

const formatCell = (value: CellValue, column: ReportColumn) => {
  if (value === null) return "-";
  if (typeof value === "number")
    return column.type === "money" ? formatRupiah(value) : formatInteger(value);
  return value;
};

export function renderReportPdf(report: TabularReport): Promise<Buffer> {
  const doc = new PDFDocument({
    size: "A4",
    layout: "landscape",
    margin: 32,
    bufferPages: true,
    info: { Title: report.title, Author: "Mahendra Booking" },
  });
  return toBuffer(doc, () => {
    const left = doc.page.margins.left;
    const width = doc.page.width - left - doc.page.margins.right;
    const bottomLimit = () => doc.page.height - doc.page.margins.bottom - 14;

    doc.font(BOLD).fontSize(14).text(report.title, left);
    doc.font(FONT).fontSize(8).fillColor(MUTED);
    doc.text(
      `Dibuat: ${formatWibDateTime(report.generatedAt)} WIB (snapshot data pada waktu ini)`,
    );
    doc.text(`Basis periode: ${report.basis}; zona waktu Asia/Jakarta (WIB)`);
    doc.text(
      `Filter: ${report.filters.map((f) => `${f.label} = ${f.value}`).join("; ")}`,
    );
    doc.fillColor("black").moveDown(0.4);

    // Summary block first, so totals are visible without scrolling the detail.
    doc.font(BOLD).fontSize(9).text("Ringkasan");
    for (const line of report.summary) {
      const value =
        line.type === "money"
          ? formatRupiah(line.value)
          : formatInteger(line.value);
      doc.font(FONT).fontSize(8).text(`${line.label}: ${value}`);
    }
    for (const note of report.notes)
      doc.fillColor(MUTED).fontSize(7).text(note);
    doc.fillColor("black").moveDown(0.5);

    const totalWeight = report.columns.reduce((s, c) => s + c.width, 0);
    const widths = report.columns.map((c) => (c.width / totalWeight) * width);
    const rowHeight = 12;
    const drawRow = (cells: string[], bold: boolean) => {
      if (doc.y + rowHeight > bottomLimit()) {
        doc.addPage();
        drawHeader();
      }
      const y = doc.y;
      let x = left;
      cells.forEach((cell, i) => {
        const column = report.columns[i];
        doc
          .font(bold ? BOLD : FONT)
          .fontSize(7)
          .text(cell, x + 2, y + 2, {
            width: widths[i] - 4,
            height: rowHeight - 2,
            ellipsis: true,
            lineBreak: false,
            align: column.type === "text" ? "left" : "right",
          });
        x += widths[i];
      });
      doc.y = y + rowHeight;
    };
    const drawHeader = () => {
      doc.rect(left, doc.y, width, rowHeight).fill("#e8e8e8");
      doc.fillColor("black");
      drawRow(
        report.columns.map((c) => c.header),
        true,
      );
    };
    drawHeader();
    if (report.rows.length === 0) {
      doc
        .font(FONT)
        .fontSize(8)
        .text("Tidak ada data untuk filter ini.", left, doc.y + 4);
    }
    for (const row of report.rows) {
      drawRow(
        report.columns.map((c) => formatCell(row[c.key] ?? null, c)),
        false,
      );
    }
    footer(doc, `${report.title} — ${report.rows.length} baris`);
  });
}
