import { strToU8, zipSync } from "fflate";

/**
 * A small .xlsx writer: styled header row, bordered wrapped cells, real dates,
 * one tab per sheet. Text is always written as a literal string, so a title like
 * "=SUM(A1)" is shown as typed and never runs as a formula.
 */

export type XlsxCell = string | number | { date: string } | null;

export interface XlsxColumn {
  header: string;
  /** Width in characters. */
  width: number;
  center?: boolean;
}

export interface XlsxSheet {
  name: string;
  columns: XlsxColumn[];
  rows: XlsxCell[][];
}

// Indexes into cellXfs in STYLES below.
const HEADER = 1;
const TEXT = 2;
const CENTER = 3;
const DATE = 4;

const XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
const MAIN = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
const REL = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const PACKAGE_REL = "http://schemas.openxmlformats.org/package/2006/relationships";
const TYPE = "application/vnd.openxmlformats-officedocument.spreadsheetml";

const border = '<border><left style="thin"><color rgb="FFD0D5DD"/></left><right style="thin"><color rgb="FFD0D5DD"/></right><top style="thin"><color rgb="FFD0D5DD"/></top><bottom style="thin"><color rgb="FFD0D5DD"/></bottom><diagonal/></border>';

const xf = (attrs: string, horizontal: "left" | "center", vertical: "top" | "center") =>
  `<xf xfId="0" ${attrs} applyBorder="1" applyAlignment="1"><alignment horizontal="${horizontal}" vertical="${vertical}" wrapText="1"/></xf>`;

const STYLES = `${XML}<styleSheet xmlns="${MAIN}">
<numFmts count="1"><numFmt numFmtId="164" formatCode="d\\ mmm\\ yyyy"/></numFmts>
<fonts count="2"><font><sz val="10"/><name val="Arial"/></font><font><b/><sz val="10"/><name val="Arial"/></font></fonts>
<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFB7CBF7"/></patternFill></fill></fills>
<borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border>${border}</borders>
<cellStyleXfs count="1"><xf/></cellStyleXfs>
<cellXfs count="5"><xf xfId="0"/>
${xf('fontId="1" fillId="2" borderId="1" applyFont="1" applyFill="1"', "center", "center")}
${xf('borderId="1"', "left", "top")}
${xf('borderId="1"', "center", "top")}
${xf('numFmtId="164" borderId="1" applyNumberFormat="1"', "center", "top")}
</cellXfs>
<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
</styleSheet>`;

/** Escapes text for XML and drops the control characters XML cannot hold at all. */
function esc(value: string) {
  return value
    .replace(/\r\n?/g, "\n")
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F￾￿]/g, "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/** 0 → "A", 26 → "AA". */
export function columnLetter(index: number): string {
  const letter = String.fromCharCode(65 + (index % 26));
  return index < 26 ? letter : columnLetter(Math.floor(index / 26) - 1) + letter;
}

/** Excel's day number for a "YYYY-MM-DD" key. */
const serialDate = (key: string) => (Date.parse(`${key}T00:00:00.000Z`) - Date.UTC(1899, 11, 30)) / 86_400_000;

/** Tab names are limited to 31 characters, forbid []:*?/\ and must be unique ignoring case. */
export function sheetNames(names: string[]) {
  const used = new Set<string>();
  return names.map((raw) => {
    const base = raw.replace(/[[\]:*?/\\]/g, " ").replace(/\s+/g, " ").replace(/^'+|'+$/g, "").trim() || "Sheet";
    let name = base.slice(0, 31).trim();
    for (let n = 2; used.has(name.toLowerCase()); n++) name = `${base.slice(0, 31 - String(n).length - 3).trim()} (${n})`;
    used.add(name.toLowerCase());
    return name;
  });
}

function cellXml(ref: string, value: XlsxCell, column: XlsxColumn) {
  const text = column.center ? CENTER : TEXT;
  if (value === null || value === "") return `<c r="${ref}" s="${text}"/>`;
  if (typeof value === "number") return `<c r="${ref}" s="${CENTER}"><v>${value}</v></c>`;
  if (typeof value === "object") return `<c r="${ref}" s="${DATE}"><v>${serialDate(value.date)}</v></c>`;
  return `<c r="${ref}" s="${text}" t="inlineStr"><is><t xml:space="preserve">${esc(value)}</t></is></c>`;
}

function sheetXml({ columns, rows }: XlsxSheet) {
  const header = columns.map((c, i) => `<c r="${columnLetter(i)}1" s="${HEADER}" t="inlineStr"><is><t>${esc(c.header)}</t></is></c>`).join("");
  const body = rows
    .map((row, r) => `<row r="${r + 2}">${columns.map((c, i) => cellXml(`${columnLetter(i)}${r + 2}`, row[i] ?? null, c)).join("")}</row>`)
    .join("");
  const cols = columns.map((c, i) => `<col min="${i + 1}" max="${i + 1}" width="${c.width}" customWidth="1"/>`).join("");
  return `${XML}<worksheet xmlns="${MAIN}"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><sheetFormatPr defaultRowHeight="13"/><cols>${cols}</cols><sheetData><row r="1">${header}</row>${body}</sheetData><autoFilter ref="A1:${columnLetter(columns.length - 1)}${rows.length + 1}"/></worksheet>`;
}

/** The bytes of a workbook holding these sheets (at least one is required). */
export function buildXlsx(sheets: XlsxSheet[]) {
  if (sheets.length === 0) throw new Error("A workbook needs at least one sheet");
  const names = sheetNames(sheets.map((s) => s.name));
  const files: Record<string, string> = {
    "[Content_Types].xml": `${XML}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${TYPE}.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="${TYPE}.styles+xml"/>${sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="${TYPE}.worksheet+xml"/>`).join("")}</Types>`,
    "_rels/.rels": `${XML}<Relationships xmlns="${PACKAGE_REL}"><Relationship Id="rId1" Type="${REL}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    "xl/workbook.xml": `${XML}<workbook xmlns="${MAIN}" xmlns:r="${REL}"><sheets>${names.map((name, i) => `<sheet name="${esc(name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join("")}</sheets></workbook>`,
    "xl/_rels/workbook.xml.rels": `${XML}<Relationships xmlns="${PACKAGE_REL}">${sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="${REL}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join("")}<Relationship Id="rId${sheets.length + 1}" Type="${REL}/styles" Target="styles.xml"/></Relationships>`,
    "xl/styles.xml": STYLES,
  };
  sheets.forEach((sheet, i) => {
    files[`xl/worksheets/sheet${i + 1}.xml`] = sheetXml(sheet);
  });
  return zipSync(Object.fromEntries(Object.entries(files).map(([path, content]) => [path, strToU8(content)])));
}
