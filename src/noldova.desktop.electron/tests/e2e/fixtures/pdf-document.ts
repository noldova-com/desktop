/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";

export class PdfDocument {
  public static readonly PATH: string = "/pages.pdf";
  public static readonly FORM_PATH: string = "/form.pdf";
  public static readonly LINK_PATH: string = "/link.pdf";
  public static readonly PRINTING_PATH: string = "/printing.pdf";
  public static readonly LINK: string = "https://refused.example/next";
  public static readonly FIRST: string = "Harbour one";
  public static readonly SECOND: string = "Lantern two";

  private static readonly FIELD: string = "<</Type/Annot/Subtype/Widget/FT/Tx/T(name)/F 4/Rect[0 0 400 500]/DA(/F1 30 Tf 0 g)/V()/P 3 0 R>>";
  private static readonly PRINT: string = "<</S/Named/N/Print>>";
  private static readonly ANNOTATIONS: ReadonlyMap<string, string> = new Map([
    [PdfDocument.PATH, "null"],
    [PdfDocument.FORM_PATH, PdfDocument.FIELD],
    [PdfDocument.PRINTING_PATH, PdfDocument.PRINT],
    [PdfDocument.LINK_PATH, `<</Type/Annot/Subtype/Link/Rect[0 0 400 500]/Border[0 0 0]/A<</S/URI/URI(${PdfDocument.LINK})>>>>`]
  ]);

  public static find(path: string | undefined): Buffer | null {
    const annotation = PdfDocument.ANNOTATIONS.get(path ?? String.empty);
    return Object.isUndefined(annotation) ? null : PdfDocument.create(annotation);
  }

  private static create(annotation: string): Buffer {
    const form = annotation === PdfDocument.FIELD ? "/AcroForm<</Fields[8 0 R]/DA(/F1 30 Tf 0 g)/DR<</Font<</F1 7 0 R>>>>>>" : String.empty;
    const objects = [
      `<</Type/Catalog/Pages 2 0 R${form}${annotation === PdfDocument.PRINT ? "/OpenAction 8 0 R" : String.empty}>>`,
      "<</Type/Pages/Kids[3 0 R 5 0 R]/Count 2>>",
      PdfDocument.page(4, ["null", PdfDocument.PRINT].includes(annotation) ? String.empty : "/Annots[8 0 R]"),
      PdfDocument.text(PdfDocument.FIRST),
      PdfDocument.page(6),
      PdfDocument.text(PdfDocument.SECOND),
      "<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>",
      annotation
    ].map((t, index) => `${index + 1} 0 obj ${t} endobj\n`);
    const header = "%PDF-1.4\n";
    const places = objects.map((_t, index) => header.length + objects.slice(0, index).join("").length);
    const rows = places.map(t => `${String(t).padStart(10, "0")} 00000 n \n`).join("");
    const body = `${header}${objects.join("")}`;
    return Buffer.from(`${body}xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${rows}trailer<</Size ${objects.length + 1}/Root 1 0 R>>\nstartxref\n${body.length}\n%%EOF`, "latin1");
  }

  private static page(contents: number, annotations: string = String.empty): string {
    return `<</Type/Page/Parent 2 0 R/MediaBox[0 0 400 500]/Resources<</Font<</F1 7 0 R>>>>/Contents ${contents} 0 R${annotations}>>`;
  }

  private static text(text: string): string {
    const body = `BT /F1 30 Tf 40 400 Td (${text}) Tj ET`;
    return `<</Length ${body.length}>>stream\n${body}\nendstream`;
  }
}
