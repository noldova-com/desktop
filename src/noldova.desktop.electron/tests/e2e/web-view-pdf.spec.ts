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

test("a page reaches the viewer neither from a frame, an embed or a request of its own nor from inside a PDF's frame", async ({ mainProcess }) => {
  await using documents = await WebViewPdfFixture.openAsync(mainProcess);

  expect(await documents.askForViewerAsync("document.body")).toBe("TypeError");
  expect(await documents.readPagesAsync()).toEqual([]);
  await documents.addFrameAsync("iframe");
  await expect.poll(() => documents.readPagesAsync()).toEqual([2]);
  expect(await documents.askForViewerAsync("document.querySelector(\"iframe\").contentDocument.body")).toBe("TypeError");
  expect(await documents.readPagesAsync()).toEqual([2]);
});

test("a view an agent controls shows no PDF and says so to its module until the agent lets go and the page loads again, and the viewer of a PDF opened before opens no print dialog", async ({ mainProcess }) => {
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

  await documents.controlAsync(true);

  await documents.clickButtonAsAgentAsync("print", () => expect.poll(() => documents.readRefusedRequestsAsync(), { timeout: 2_000 }).toContain(`print ${WebViewPdfFixture.VIEWER}`));
});

test("a PDF shows in a page's pop-up", async ({ mainProcess }) => {
  await using documents = await WebViewPdfFixture.openAsync(mainProcess);

  await documents.openInPopUpAsync();

  await expect.poll(() => documents.readPopUpPagesAsync()).toEqual([2]);
  expect(await documents.closePopUpAsync()).toBe(1);
});
