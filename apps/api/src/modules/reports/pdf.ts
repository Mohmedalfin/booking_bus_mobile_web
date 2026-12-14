import PDFDocument from "pdfkit";
import { formatWibDateTime } from "../../common/wib-time.js";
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

export interface InvoiceModel {
  issuer: string;
  kodeBooking: string;
  status: string;
  dicetak: Date;
  customer: {
    nama: string;
    instansi: string | null;
    noHp: string | null;
    email: string;
  };
  perjalanan: {
    berangkat: string;
    pulang: string;
    jumlahHari: number;
    jumlahPeserta: number;
    titikJemput: string | null;
    tujuan: string | null;
  };
  rincian: {
    namaPaket: string;
    namaBus: string;
    hargaPaket: number;
    jumlahPeserta: number;
    subtotalPaket: number;
    tarifPerhari: number;
    jumlahHari: number;
    subtotalBus: number;
    totalHarga: number;
  };
  totalDibayar: number;
  sisaTagihan: number;
  pembayaran: {
    waktu: Date;
    jenis: string;
    metode: string;
    nominal: number;
    status: string;
  }[];
}

/** AC-10.1: invoice berisi data booking, rincian harga snapshot, dan riwayat pembayaran. */
export function renderInvoicePdf(model: InvoiceModel): Promise<Buffer> {
  const doc = new PDFDocument({
    size: "A4",
    margin: 48,
    bufferPages: true,
    info: { Title: `Invoice ${model.kodeBooking}`, Author: model.issuer },
  });
  return toBuffer(doc, () => {
    const left = doc.page.margins.left;
    const width = doc.page.width - left - doc.page.margins.right;
    const row = (label: string, value: string, bold = false) => {
      const y = doc.y;
      doc
        .font(bold ? BOLD : FONT)
        .fontSize(9)
        .text(label, left, y, { width: width * 0.55 });
      doc
        .font(bold ? BOLD : FONT)
        .fontSize(9)
        .text(value, left + width * 0.55, y, {
          width: width * 0.45,
          align: "right",
        });
      doc.y = Math.max(doc.y, y + 12);
    };
    const rule = () => {
      doc
        .moveDown(0.2)
        .moveTo(left, doc.y)
        .lineTo(left + width, doc.y)
        .strokeColor("#999999")
        .stroke();
      doc.moveDown(0.3);
    };

    doc.font(BOLD).fontSize(16).text(model.issuer, left);
    doc.font(BOLD).fontSize(12).text("INVOICE");
    doc.font(FONT).fontSize(9).fillColor(MUTED);
    doc.text(`Kode booking: ${model.kodeBooking}`);
    doc.text(`Status: ${model.status}`);
    doc.text(`Dicetak: ${formatWibDateTime(model.dicetak)} WIB`);
    doc.fillColor("black").moveDown(0.6);

    doc.font(BOLD).fontSize(10).text("Pemesan", left);
    doc.moveDown(0.2);
    row("Nama", model.customer.nama);
    if (model.customer.instansi) row("Instansi", model.customer.instansi);
    row("Nomor HP", model.customer.noHp ?? "-");
    row("Email", model.customer.email);
    doc.moveDown(0.5);

    doc.font(BOLD).fontSize(10).text("Perjalanan", left);
    doc.moveDown(0.2);
    row("Paket", model.rincian.namaPaket);
    row("Bus", model.rincian.namaBus);
    row(
      "Tanggal",
      `${model.perjalanan.berangkat} s.d. ${model.perjalanan.pulang} (${model.perjalanan.jumlahHari} hari)`,
    );
    row("Jumlah peserta", formatInteger(model.perjalanan.jumlahPeserta));
    if (model.perjalanan.titikJemput)
      row("Titik jemput", model.perjalanan.titikJemput);
    if (model.perjalanan.tujuan) row("Tujuan", model.perjalanan.tujuan);
    doc.moveDown(0.5);

    doc.font(BOLD).fontSize(10).text("Rincian harga", left);
    rule();
    row(
      `Harga paket ${formatRupiah(model.rincian.hargaPaket)} x ${formatInteger(model.rincian.jumlahPeserta)} peserta`,
      formatRupiah(model.rincian.subtotalPaket),
    );
    row(
      `Harga bus ${formatRupiah(model.rincian.tarifPerhari)} x ${formatInteger(model.rincian.jumlahHari)} hari`,
      formatRupiah(model.rincian.subtotalBus),
    );
    rule();
    row("Total harga", formatRupiah(model.rincian.totalHarga), true);
    row("Total dibayar (terverifikasi)", formatRupiah(model.totalDibayar));
    row("Sisa tagihan", formatRupiah(model.sisaTagihan), true);
    doc.moveDown(0.6);

    doc.font(BOLD).fontSize(10).text("Riwayat pembayaran", left);
    rule();
    if (model.pembayaran.length === 0) {
      doc.font(FONT).fontSize(9).text("Belum ada pembayaran.", left);
    }
    for (const p of model.pembayaran) {
      row(
        `${formatWibDateTime(p.waktu)} WIB - ${p.jenis} via ${p.metode} (${p.status})`,
        formatRupiah(p.nominal),
      );
    }
    doc.moveDown(0.6);
    doc
      .font(FONT)
      .fontSize(8)
      .fillColor(MUTED)
      .text(
        "Harga adalah snapshot saat booking dibuat. Pembayaran Menunggu/Ditolak tidak dihitung sebagai dibayar.",
        left,
        doc.y,
        { width },
      );
    doc.fillColor("black");
    footer(doc, `${model.kodeBooking} - waktu dalam WIB (Asia/Jakarta)`);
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
