import ExcelJS from "exceljs";
import { formatWibDateTime } from "../../common/wib-time.js";
import { neutralizeFormula, type TabularReport } from "./report-model.js";

const MONEY_FORMAT = '"Rp" #,##0';
const INT_FORMAT = "#,##0";

/**
 * Two sheets from the same model as the PDF: "Data" (every filtered row) and
 * "Ringkasan" (filters, snapshot time, totals). Totals are values, not formulas,
 * so the file shows exactly what the API computed.
 */
export async function renderReportXlsx(report: TabularReport): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "Mahendra Booking";
  workbook.created = report.generatedAt;

  const data = workbook.addWorksheet("Data", {
    views: [{ state: "frozen", ySplit: 1 }],
  });
  data.columns = report.columns.map((c) => ({
    header: c.header,
    key: c.key,
    width: Math.max(10, c.width * 6),
    style:
      c.type === "money"
        ? { numFmt: MONEY_FORMAT }
        : c.type === "int"
          ? { numFmt: INT_FORMAT }
          : {},
  }));
  data.getRow(1).font = { bold: true };
  for (const row of report.rows) {
    const values: Record<string, string | number | null> = {};
    for (const column of report.columns) {
      const value = row[column.key] ?? null;
      values[column.key] =
        typeof value === "string" ? neutralizeFormula(value) : value;
    }
    data.addRow(values);
  }

  const summary = workbook.addWorksheet("Ringkasan");
  summary.columns = [
    { header: "Keterangan", key: "label", width: 42 },
    { header: "Nilai", key: "value", width: 30 },
  ];
  summary.getRow(1).font = { bold: true };
  const meta: [string, string][] = [
    ["Laporan", report.title],
    ["Dibuat (WIB)", formatWibDateTime(report.generatedAt)],
    ["Basis periode", report.basis],
    ["Zona waktu", "Asia/Jakarta (WIB)"],
    ...report.filters.map((f): [string, string] => [
      `Filter: ${f.label}`,
      f.value,
    ]),
    ["Jumlah baris data", String(report.rows.length)],
  ];
  for (const [label, value] of meta)
    summary.addRow({
      label: neutralizeFormula(label),
      value: neutralizeFormula(value),
    });
  for (const line of report.summary) {
    const added = summary.addRow({
      label: neutralizeFormula(line.label),
      value: line.value,
    });
    added.getCell("value").numFmt =
      line.type === "money" ? MONEY_FORMAT : INT_FORMAT;
  }
  for (const note of report.notes)
    summary.addRow({ label: neutralizeFormula(note), value: "" });

  return Buffer.from(await workbook.xlsx.writeBuffer());
}
