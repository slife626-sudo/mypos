import { strToU8, zipSync, type Zippable } from "fflate";

/** ছোট Excel লেখক: কয়েকটা শিট, প্রথম সারি মোটা ও আটকানো। লেখা ঘর লেখাই থাকে, ফর্মুলা হিসেবে চলে না */
export type Sheet = { name: string; head: string[]; rows: (string | number | null)[][]; width?: number[] };

const esc = (s: string) =>
  s
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
const col = (i: number): string => (i >= 26 ? col(Math.floor(i / 26) - 1) : "") + String.fromCharCode(65 + (i % 26));

export function xlsx(sheets: Sheet[]): Uint8Array {
  const H = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
  const M = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"';
  const files: Zippable = {
    "[Content_Types].xml": strToU8(
      `${H}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join("")}</Types>`,
    ),
    "_rels/.rels": strToU8(`${H}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`),
    "xl/workbook.xml": strToU8(`${H}<workbook ${M} xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${sheets.map((s, i) => `<sheet name="${esc(s.name).replace(/"/g, "&quot;")}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join("")}</sheets></workbook>`),
    "xl/_rels/workbook.xml.rels": strToU8(
      `${H}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join("")}<Relationship Id="rId${sheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`,
    ),
    // 0 সাধারণ, 1 শিরোনাম, 2 সংখ্যা
    "xl/styles.xml": strToU8(
      `${H}<styleSheet ${M}><numFmts count="1"><numFmt numFmtId="164" formatCode="#,##0.##"/></numFmts><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFDCE6F5"/></patternFill></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="3"><xf/><xf fontId="1" fillId="2" applyFont="1" applyFill="1"/><xf numFmtId="4" applyNumberFormat="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`,
    ),
  };
  sheets.forEach((s, i) => {
    const out: string[] = [
      `${H}<worksheet ${M}><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${s.head.map((_, k) => `<col min="${k + 1}" max="${k + 1}" width="${s.width?.[k] ?? 16}" customWidth="1"/>`).join("")}</cols><sheetData>`,
      `<row r="1">${s.head.map((h, k) => `<c r="${col(k)}1" s="1" t="inlineStr"><is><t>${esc(h)}</t></is></c>`).join("")}</row>`,
    ];
    // Excel-এর সীমা ১০,৪৮,৫৭৬ সারি
    s.rows.slice(0, 1_048_000).forEach((r, n) => {
      out.push(
        `<row r="${n + 2}">${r
          .map((v, k) =>
            v === null || v === ""
              ? ""
              : typeof v === "number"
                ? `<c r="${col(k)}${n + 2}"${Number.isInteger(v) ? "" : ' s="2"'}><v>${v}</v></c>`
                : `<c r="${col(k)}${n + 2}" t="inlineStr"><is><t xml:space="preserve">${esc(v.slice(0, 32000))}</t></is></c>`,
          )
          .join("")}</row>`,
      );
    });
    out.push(`</sheetData>${s.rows.length ? `<autoFilter ref="A1:${col(s.head.length - 1)}${s.rows.length + 1}"/>` : ""}</worksheet>`);
    files[`xl/worksheets/sheet${i + 1}.xml`] = strToU8(out.join(""));
  });
  return zipSync(files, { level: 6 });
}
