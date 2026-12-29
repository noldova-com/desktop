/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Component, type Type } from "@angular/core";

import { ArgumentException } from "@noldova/context.exceptions";

import { ContentPadding } from "../../../src/app/enums/content-padding";
import { DocumentContribution } from "../../../src/app/models/document-contribution";

@Component({ template: "" })
class NoteDocumentComponent {
}

describe("DocumentContribution", () => {
  const load = (): Promise<Type<unknown>> => Promise.resolve(NoteDocumentComponent);

  it("keeps its name and loader", async () => {
    const document = new DocumentContribution("notes.note", load);

    expect(document.name).toBe("notes.note");
    expect(await document.loadComponent()).toBe(NoteDocumentComponent);
  });

  it("leaves its padding to its module unless it declares one", () => {
    expect([new DocumentContribution("notes.note", load).padding, new DocumentContribution("notes.note", load, ContentPadding.None).padding]).toEqual([null, ContentPadding.None]);
  });

  it("refuses a name without its module id", () => {
    expect(() => new DocumentContribution("note", load)).toThrowError(ArgumentException);
  });

  it("keeps the tab-row place it declares, and none when it declares none", () => {
    expect([new DocumentContribution("browser.page", load).tabRowPlace, new DocumentContribution("browser.page", load, undefined, { tabRowPlace: "browser.tabRow" }).tabRowPlace])
      .toEqual([null, "browser.tabRow"]);
  });

  it("is renamable only when its options say so", () => {
    expect([new DocumentContribution("notes.note", load).isRenamable, new DocumentContribution("notes.note", load, undefined, { isRenamable: true }).isRenamable])
      .toEqual([false, true]);
  });

  it("shows the work dot only when its options say so", () => {
    const plain = new DocumentContribution("notes.note", load);
    const dotted = new DocumentContribution("notes.note", load, undefined, { showsWorkDot: true });

    expect([plain.showsWorkDot, dotted.showsWorkDot]).toEqual([false, true]);
  });

  it("draws the window's row only when its options say so", () => {
    expect([new DocumentContribution("browser.page", load).drawsWindowRow, new DocumentContribution("browser.page", load, undefined, { drawsWindowRow: true }).drawsWindowRow])
      .toEqual([false, true]);
  });

  it("keeps the preferred width it declares, and none when it declares none", () => {
    expect([new DocumentContribution("git.history", load).preferredWidth, new DocumentContribution("git.history", load, undefined, { preferredWidth: 60 }).preferredWidth])
      .toEqual([null, 60]);
  });

  for (const preferredWidth of [0, -1, Number.NaN, Number.POSITIVE_INFINITY])
    it(`refuses the preferred width ${preferredWidth}`, () => {
      expect(() => new DocumentContribution("git.history", load, undefined, { preferredWidth }))
        .toThrowError("A preferred width is a finite number of rem greater than 0.");
    });

  it("keeps the loader of what shows while no document is open, and none when it declares none", async () => {
    const page = new DocumentContribution("browser.page", load, undefined, { loadWhenNone: load });

    expect([new DocumentContribution("browser.page", load).loadWhenNone, await page.loadWhenNone?.()]).toEqual([null, NoteDocumentComponent]);
  });

  it("refuses a tab-row place without its module id", () => {
    expect(() => new DocumentContribution("browser.page", load, undefined, { tabRowPlace: "tabRow" })).toThrowError(ArgumentException);
  });
});
