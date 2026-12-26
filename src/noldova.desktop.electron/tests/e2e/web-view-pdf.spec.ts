/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { expect, test } from "./fixtures/main-process-test.fixture.ts";
import { PdfDocument } from "./fixtures/pdf-document.ts";
import { WebViewPdfFixture } from "./fixtures/web-view-pdf.fixture.ts";
import { WebViewPrintFixture } from "./fixtures/web-view-print.fixture.ts";

test("a PDF shows in the engine's viewer as the page, again after the person comes back to it, in a frame and in an embed", async ({ mainProcess }) => {
  await using documents = await WebViewPdfFixture.openAsync(mainProcess);

  await documents.openDocumentAsync();
  await expect.poll(() => documents.readPagesAsync()).toEqual([2]);
  await mainProcess.checkpointAsync("web-view-pdf");
  await documents.openPageAsync();
  expect(await documents.readPagesAsync()).toEqual([]);
  await documents.goBackAsync();
  await expect.poll(() => documents.readPagesAsync()).toEqual([2]);
  await documents.openPageAsync();
  for (const tag of ["iframe", "embed"] as const) {
    await documents.addFrameAsync(tag);
    await expect.poll(() => documents.readPagesAsync()).toEqual([2]);
  }
});

test("a person zooms, scrolls, searches, selects and copies in a PDF, and its download button follows the view's download rule", async ({ mainProcess }) => {
  await using documents = await WebViewPdfFixture.openAsync(mainProcess);
  await documents.openDocumentAsync();
  await expect.poll(() => documents.readPagesAsync()).toEqual([2]);

  expect([await documents.readPageAsync(), await documents.readZoomAsync()]).toEqual([1, 1]);
  await documents.pressButtonAsync("pdf:add", () => expect.poll(() => documents.readZoomAsync(), { timeout: 2_000 }).toBeGreaterThan(1));
  await documents.scrollAsync(2000);
  await expect.poll(() => documents.readPageAsync()).toBe(2);
  expect(await documents.countMatchesAsync(PdfDocument.SECOND)).toBe(1);
  await expect.poll(() => documents.copyAllAsync()).toContain(PdfDocument.FIRST);
  await documents.pressButtonAsync("save", () => expect.poll(() => documents.readRefusedRequestsAsync(), { timeout: 2_000 }).toContain(`download ${documents.origin}`));
});

test("a PDF the person filled in is saved with what they typed, by the view's download rule and without a dialog of the viewer's own", async ({ mainProcess }) => {
  await using documents = await WebViewPdfFixture.openSavingAsync(mainProcess);
  await documents.openDocumentAsync(PdfDocument.FORM_PATH);
  await expect.poll(() => documents.readPagesAsync()).toEqual([2]);

  await expect(async () => {
    await documents.pressPageAsync();
    await documents.typeAsync("Quince");
    await documents.pressButtonAsync("save", () => documents.pressButtonAsync("save-edited", () => Promise.resolve()));
    await expect.poll(async () => (await documents.readSavedAsync()).size, { timeout: 3_000 }).toBeGreaterThan(0);
    expect([...(await documents.readSavedAsync()).values()].some(t => t.includes("Quince"))).toBe(true);
  }).toPass({ timeout: 25_000 });

  const saved = await documents.readSavedAsync();
  expect([...saved.keys()][0]).toMatch(/^form(?: \(1\))?\.pdf$/u);
  expect([...saved.values()].every(t => t.startsWith("%PDF-") && t.trimEnd().endsWith("%%EOF"))).toBe(true);
});

test("a link in a PDF to a site the view doesn't allow is refused, and one pressed for a new tab is asked of the module", async ({ mainProcess }) => {
  await using documents = await WebViewPdfFixture.openAsync(mainProcess);
  await documents.openDocumentAsync(PdfDocument.LINK_PATH);
  await expect.poll(() => documents.readPagesAsync()).toEqual([2]);

  await expect(async () => {
    await documents.pressPageAsync();
    await expect.poll(async () => (await documents.readDetailsAsync("NavigationRefused")).at(-1), { timeout: 2_000 }).toContain(PdfDocument.LINK);
  }).toPass({ timeout: 20_000 });
  expect(await documents.readPagesAsync()).toEqual([2]);
  await documents.pressPageAsync(true);

  await expect.poll(async () => (await documents.readDetailsAsync("NewWindowRequested")).at(-1)).toContain(PdfDocument.LINK);
  expect(await documents.readPagesAsync()).toEqual([2]);
});

test("a link in a PDF is told after quick moves too, and gone once the person left it", async ({ mainProcess }) => {
  await using documents = await WebViewPdfFixture.openAsync(mainProcess);
  await documents.openDocumentAsync(PdfDocument.LINK_PATH);
  await expect.poll(() => documents.readPagesAsync()).toEqual([2]);
  const watch = mainProcess.window.locator("[data-fixture-button=pages-watch-links]");
  const box = await mainProcess.window.locator("webview").first().boundingBox();
  const [x, y] = [(box?.width ?? 0) / 2, (box?.height ?? 0) / 2];
  await watch.dispatchEvent("click");
  await expect(watch).toHaveAttribute("data-links", "none ");

  await expect(async () => {
    await documents.movePointerAsync(10, y);
    await documents.movePointerAsync(x, y);
    await expect(watch).toHaveAttribute("data-links", new RegExp(` ${PdfDocument.LINK} $`, "u"), { timeout: 1_000 });
  }).toPass({ timeout: 20_000 });
  await documents.movePointerAsync(10, y);
  for (let step = 0; step < 30; step++)
    await documents.movePointerAsync(x + step % 5, y);

  await expect(watch).toHaveAttribute("data-links", new RegExp(` ${PdfDocument.LINK} $`, "u"));
  await documents.movePointerAsync(10, y);
  await expect(watch).toHaveAttribute("data-links", / none $/u);
});

test("a PDF shows in a person's view also while the engine hasn't confirmed the print rule", async ({ mainProcess }) => {
  await WebViewPrintFixture.withholdRuleAsync(mainProcess);
  await using documents = await WebViewPdfFixture.openAsync(mainProcess);

  await documents.openDocumentAsync();

  await expect.poll(() => documents.readPagesAsync()).toEqual([2]);
  expect(documents.acceptMissingRule().length).toBeGreaterThan(0);
});

test("a page reaches the viewer neither from a frame, an embed or a request of its own nor from inside a PDF's frame", async ({ mainProcess }) => {
  await using documents = await WebViewPdfFixture.openAsync(mainProcess);

  expect(await documents.askForViewerAsync("document.body")).toBe("TypeError");
  expect(await documents.readPagesAsync()).toEqual([]);
  await documents.addFrameAsync("iframe");
  await expect.poll(() => documents.readPagesAsync()).toEqual([2]);
  expect(await documents.askForViewerAsync("document.querySelector(\"iframe\").contentDocument.body")).toBe("TypeError");
  expect(await documents.readPagesAsync()).toEqual([2]);
});

test("a view an agent controls shows no PDF, whether it loads then or was open before, and says so to its module until the page loads again", async ({ mainProcess }) => {
  await using documents = await WebViewPdfFixture.openAsync(mainProcess);
  await documents.controlAsync(true);
  await documents.openDocumentAsync();
  await expect.poll(() => documents.isHiddenAsync()).toBe(true);
  expect(await documents.readPagesAsync()).toEqual([]);
  await documents.controlAsync(false);
  await documents.openPageAsync();
  await expect.poll(() => documents.isHiddenAsync()).toBe(false);
  await documents.openDocumentAsync();
  await expect.poll(() => documents.readPagesAsync()).toEqual([2]);
  expect(await documents.isHiddenAsync()).toBe(false);

  await documents.controlAsync(true);

  await expect.poll(() => documents.isHiddenAsync()).toBe(true);
  expect(await documents.countPartsAsync()).toEqual([0]);
  await documents.controlAsync(false);
  expect(await documents.countPartsAsync()).toEqual([0]);
  await documents.openDocumentAsync();
  await expect.poll(() => documents.readPagesAsync()).toEqual([2]);
  expect(await documents.isHiddenAsync()).toBe(false);
});

test("an agent gets no view with a PDF the person changed until it's saved, also when they change it again after a save", async ({ mainProcess }) => {
  await using documents = await WebViewPdfFixture.openSavingAsync(mainProcess);
  await documents.openDocumentAsync(PdfDocument.FORM_PATH);
  await expect.poll(() => documents.readPagesAsync()).toEqual([2]);

  for (const [index, text] of ["Quince", "Plum"].entries()) {
    await expect(async () => {
      await documents.pressPageAsync();
      await expect.poll(() => documents.readFieldFocusAsync(), { timeout: 2_000 }).toEqual(["text"]);
    }).toPass({ timeout: 20_000 });
    await documents.typeAsync(text);
    expect(await documents.takeAsync()).toBe(false);
    expect(await documents.readFieldFocusAsync()).toEqual(["text"]);
    await documents.leaveAsync();
    await expect.poll(() => documents.readFieldFocusAsync()).toEqual(["none"]);
    expect(await documents.takeAsync()).toBe(false);
    expect(await documents.readPagesAsync()).toEqual([2]);
    expect(await documents.isHiddenAsync()).toBe(false);
    await documents.pressButtonAsync("save", () => documents.pressButtonAsync("save-edited", () => Promise.resolve()));
    await expect.poll(async () => (await documents.readSavedAsync()).size).toBe(index + 1);
  }

  await expect.poll(() => documents.takeAsync()).toBe(true);
  await expect.poll(() => documents.isHiddenAsync()).toBe(true);
  expect(await documents.countPartsAsync()).toEqual([0]);
});

test("an agent gets no view with a PDF the person changed when the PDF's address hides the viewer's toolbar", async ({ mainProcess }) => {
  await using documents = await WebViewPdfFixture.openAsync(mainProcess);
  await documents.openDocumentAsync(`${PdfDocument.FORM_PATH}#toolbar=0`);
  await expect.poll(() => documents.countLoadedPagesAsync()).toEqual([2]);
  expect(await documents.readPagesAsync()).toEqual([0]);

  await expect(async () => {
    await documents.pressPageAsync();
    await expect.poll(() => documents.readFieldFocusAsync(), { timeout: 2_000 }).toEqual(["text"]);
  }).toPass({ timeout: 20_000 });
  await documents.typeAsync("Quince");
  expect(await documents.takeAsync()).toBe(false);
  await documents.leaveAsync();
  await expect.poll(() => documents.readFieldFocusAsync()).toEqual(["none"]);

  expect(await documents.takeAsync()).toBe(false);
  expect(await documents.countLoadedPagesAsync()).toEqual([2]);
  expect(await documents.isHiddenAsync()).toBe(false);
});

test("a PDF in a frame goes as well once an agent takes the view, and the page around it stays", async ({ mainProcess }) => {
  await using documents = await WebViewPdfFixture.openAsync(mainProcess);
  await documents.addFrameAsync("embed");
  await expect.poll(() => documents.readPagesAsync()).toEqual([2]);

  await documents.controlAsync(true);

  expect(await documents.countPartsAsync()).toEqual([0]);
  expect(await documents.isHiddenAsync()).toBe(false);
});

test("a PDF shows in a page's pop-up", async ({ mainProcess }) => {
  await using documents = await WebViewPdfFixture.openAsync(mainProcess);

  await documents.openInPopUpAsync();

  await expect.poll(() => documents.readPopUpPagesAsync()).toEqual([2]);
  expect(await documents.closePopUpAsync()).toBe(1);
});
