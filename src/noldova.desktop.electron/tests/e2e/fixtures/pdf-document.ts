/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

export class PdfDocument {
  public static readonly PATH: string = "/pages.pdf";
  public static readonly FIRST: string = "Harbour one";
  public static readonly SECOND: string = "Lantern two";

  public static create(): Buffer {
    const objects = [
      "<</Type/Catalog/Pages 2 0 R>>",
      "<</Type/Pages/Kids[3 0 R 5 0 R]/Count 2>>",
      PdfDocument.page(4),
      PdfDocument.text(PdfDocument.FIRST),
      PdfDocument.page(6),
      PdfDocument.text(PdfDocument.SECOND),
      "<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>"
    ].map((t, index) => `${index + 1} 0 obj${t}endobj\n`);
    const header = "%PDF-1.4\n";
    const places = objects.map((_t, index) => header.length + objects.slice(0, index).join("").length);
    const rows = places.map(t => `${String(t).padStart(10, "0")} 00000 n \n`).join("");
    const body = `${header}${objects.join("")}`;
    return Buffer.from(`${body}xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${rows}trailer<</Size ${objects.length + 1}/Root 1 0 R>>\nstartxref\n${body.length}\n%%EOF`, "latin1");
  }

  private static page(contents: number): string {
    return `<</Type/Page/Parent 2 0 R/MediaBox[0 0 400 500]/Resources<</Font<</F1 7 0 R>>>>/Contents ${contents} 0 R>>`;
  }

  private static text(text: string): string {
    const body = `BT /F1 30 Tf 40 400 Td (${text}) Tj ET`;
    return `<</Length ${body.length}>>stream\n${body}\nendstream`;
  }
}
