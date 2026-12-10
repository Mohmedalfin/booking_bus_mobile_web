/**
 * Format-neutral report model. PDF and Excel are both rendered from the same model,
 * so rows, totals and filters can never differ between the two files (BR-RPT-06).
 */
export type CellValue = string | number | null;

export interface ReportColumn {
  key: string;
  header: string;
  type: "text" | "money" | "int";
  /** Relative width; renderers scale it to the page or sheet. */
  width: number;
}

export interface ReportSummaryLine {
  label: string;
  value: number;
  type: "money" | "int";
}

export interface TabularReport {
  title: string;
  /** File name stem, ASCII only. */
  fileStem: string;
  /** What the period filter applies to, e.g. "Tanggal submit (WIB)". */
  basis: string;
  generatedAt: Date;
  filters: { label: string; value: string }[];
  columns: ReportColumn[];
  rows: Record<string, CellValue>[];
  summary: ReportSummaryLine[];
  notes: string[];
}

const rupiah = new Intl.NumberFormat("id-ID", { maximumFractionDigits: 0 });

/** "Rp 1.100.000" — integers only, matching the IDR ledger. */
export const formatRupiah = (amount: number) => `Rp ${rupiah.format(amount)}`;
export const formatInteger = (value: number) => rupiah.format(value);

/**
 * BR-RPT-10: text that a spreadsheet could read as a formula (= + - @, tab, CR)
 * is prefixed with an apostrophe so it is always shown as literal text.
 */
export function neutralizeFormula(value: string): string {
  return /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
}
