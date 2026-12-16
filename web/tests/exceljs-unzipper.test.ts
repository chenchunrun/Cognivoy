import assert from "node:assert/strict";
import { Readable } from "node:stream";
import test from "node:test";
import ExcelJS from "exceljs";
import BrowserExcelJS from "exceljs/dist/exceljs.min.js";

async function workbookFixture() {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet("Preview");
  sheet.addRow(["课程", "Score"]);
  sheet.addRow(["Review", 42]);
  return workbook.xlsx.writeBuffer();
}

test("the ExcelJS browser bundle reads a complete XLSX preview", async () => {
  const buffer = Uint8Array.from(Buffer.from(await workbookFixture())).buffer;
  const workbook = new BrowserExcelJS.Workbook();
  await workbook.xlsx.load(buffer);
  const sheet = workbook.getWorksheet("Preview");
  assert.ok(sheet);
  assert.equal(sheet.getCell("A1").text, "课程");
  assert.equal(sheet.getCell("A2").text, "Review");
  assert.equal(sheet.getCell("B2").value, 42);
});

test("ExcelJS reads XLSX data streamed in chunks with patched unzipper", async () => {
  const buffer = Buffer.from(await workbookFixture());
  // Exercise ZIP entries split across reads. Complete files use the browser
  // loader above, not the Node-only WorkbookReader.
  function* chunks() {
    for (let offset = 0; offset < buffer.length; offset += 128) {
      yield buffer.subarray(offset, offset + 128);
    }
  }
  const reader = new ExcelJS.stream.xlsx.WorkbookReader(
    Readable.from(chunks(), { objectMode: false }),
    { entries: "ignore", sharedStrings: "cache", hyperlinks: "ignore", styles: "cache", worksheets: "emit" },
  );
  const cells: Array<[string, string]> = [];
  for await (const sheet of reader) {
    for await (const row of sheet) {
      cells.push([row.getCell(1).text, row.getCell(2).text]);
    }
  }
  assert.deepEqual(cells, [["课程", "Score"], ["Review", "42"]]);
});
