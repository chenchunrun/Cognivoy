import assert from "node:assert/strict";
import test from "node:test";
import { Readable } from "node:stream";
import ExcelJS from "exceljs";

async function workbookFixture() {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet("Preview");
  sheet.addRow(["课程", "Score"]);
  sheet.addRow(["Review", 42]);
  return workbook.xlsx.writeBuffer();
}

test("ExcelJS workbook load preserves data used in the file preview", async () => {
  const buffer = await workbookFixture();
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(buffer);
  const sheet = workbook.getWorksheet("Preview");
  assert.ok(sheet);
  assert.equal(sheet.getCell("A1").text, "课程");
  assert.equal(sheet.getCell("A2").text, "Review");
  assert.equal(sheet.getCell("B2").value, 42);
});

test("ExcelJS streaming XLSX reader remains compatible with patched unzipper", async () => {
  const buffer = await workbookFixture();
  const reader = new ExcelJS.stream.xlsx.WorkbookReader(
    Readable.from([Buffer.from(buffer)]),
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
