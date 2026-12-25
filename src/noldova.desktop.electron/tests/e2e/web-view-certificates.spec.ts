/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { expect, test } from "./fixtures/main-process-test.fixture.ts";
import { WebViewCertificatesFixture } from "./fixtures/web-view-certificates.fixture.ts";

test("a socket, a frame, a request, a pop-up and a page whose certificate isn't trusted are refused, and the view and the app keep running", async ({ mainProcess }) => {
  await using certificates = await WebViewCertificatesFixture.openAsync(mainProcess);
  const ended: unknown[] = [];

  for (const name of ["openSocket", "openSocket", "openSocket", "openFrame", "openFrame", "sendRequest", "openSocket"] as const)
    ended.push(await certificates.tryAsync(name));

  expect(ended).toEqual(["closed", "closed", "closed", "ended", "ended", "refused", "closed"]);
  await expect.poll(() => certificates.readRefusedRequestsAsync()).toContain("certificate");
  const beforePopUp = certificates.connectionCount;
  expect(beforePopUp).toBeGreaterThan(0);
  await certificates.openPopUpAsync();
  await expect.poll(() => certificates.connectionCount).toBeGreaterThan(beforePopUp);
  await expect.poll(() => mainProcess.acceptFailures(/^main: \S+ Web view \d+ opened a pop-up for a page's popup request on the person's press$/).length).toBe(1);
  await expect.poll(() => mainProcess.failures.filter(t => t.includes("/pop-up with error: ERR_CERT_")).length).toBeGreaterThan(0);
  await certificates.closePopUpAsync();
  const beforePage = certificates.connectionCount;
  await certificates.openPageAsync();
  await expect.poll(() => certificates.connectionCount).toBeGreaterThan(beforePage);
  await expect.poll(() => certificates.readEventsAsync()).toContain("LoadFailed");
  await expect.poll(() => mainProcess.failures.filter(t => t.includes("/page with error: ERR_CERT_")).length).toBeGreaterThanOrEqual(2);
  mainProcess.acceptFailures(/Failed to load URL: \S+\/(?:frame|pop-up|page) with error: ERR_CERT_|--trace-warnings/);

  expect(certificates.requestCount).toBe(0);
  await expect(mainProcess.window.locator("[data-fixture-content=notes-list]")).toBeVisible();
  await mainProcess.checkpointAsync("web-view-certificates");
});
