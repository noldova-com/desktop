/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { Page } from "@playwright/test";

import { expect, test } from "./fixtures/main-process-test.fixture.ts";
import { SharedFilesFixture } from "./fixtures/shared-files.fixture.ts";

test.describe("shared files", () => {
  test("a module's runtime part shares an image its window's page loads by address, which neither another page in the windows' session nor a web view's partition loads, and it ends when the page reloads", async ({ mainProcess }) => {
    const window = mainProcess.window;
    await expect(window.locator("[data-fixture-content=notes-list]")).toBeVisible();

    const grant = await SharedFilesFixture.shareAsync(window);
    expect(grant).toMatch(/^[0-9a-f]{32}$/);
    const address = `desktop-file://${String(grant)}/`;

    expect(await SharedFilesFixture.loadAsync(window, address)).toEqual([1, 1]);
    expect(await SharedFilesFixture.loadAsync(window, address)).toEqual([1, 1]);
    expect(await SharedFilesFixture.loadInSessionsAsync(mainProcess, address)).toEqual(["refused", "refused"]);
    expect(mainProcess.acceptFailures(/A shared file was not served: the request came from a page other than the window's\./).length).toBe(1);

    await window.reload();
    await expect(window.locator("[data-fixture-content=notes-list]")).toBeVisible();

    expect(await SharedFilesFixture.loadAsync(window, address)).toBe("refused");
    expect(await SharedFilesFixture.loadInSessionsAsync(mainProcess, address)).toEqual(["refused", "refused"]);
    expect(mainProcess.acceptFailures(/A shared file was not served: (NotFound|the request came from a page other than the window's)\.|Failed to load resource/).length).toBeGreaterThan(0);
  });

  test("a module's runtime part shares a text file its window's page reads whole with fetch, and every other fetch of a share's address is refused", async ({ mainProcess }) => {
    const window = mainProcess.window;
    await expect(window.locator("[data-fixture-content=notes-list]")).toBeVisible();
    const text = Array.from({ length: 50_000 }, (_, i) => `A shared note, line ${i}`).join("\n");

    const grant = await SharedFilesFixture.shareTextAsync(window);
    expect(grant).toMatch(/^[0-9a-f]{32}$/);
    const address = `desktop-file://${String(grant)}/`;

    expect(await SharedFilesFixture.fetchAsync(window, address, "GET")).toEqual([200, text]);
    expect(await SharedFilesFixture.fetchAsync(window, address, "GET")).toEqual([200, text]);
    expect(await SharedFilesFixture.fetchAsync(window, address, "POST")).toBe(404);
    expect(await SharedFilesFixture.fetchAsync(window, `${address}note.txt`, "GET")).toBe(404);
    expect(await SharedFilesFixture.fetchAsync(window, `desktop-file://${"0".repeat(32)}/`, "GET")).toBe(404);
    expect(await SharedFilesFixture.fetchInPartitionAsync(mainProcess, address)).toBe("refused");
    expect(await SharedFilesFixture.fetchFromOtherOriginAsync(mainProcess, address)).toEqual(["refused", "refused"]);
    expect(mainProcess.acceptFailures(/A shared file was not served: the request came from a page other than the window's\./).length).toBe(2);
    const before = new Set(mainProcess.application.windows());
    const opened = (): Page | undefined => mainProcess.application.windows().find(t => !before.has(t) && !t.isClosed() && t.url() === window.url());
    await window.keyboard.press("ControlOrMeta+Shift+N");
    await expect.poll(opened).toBeDefined();
    const other = opened();
    if (other === undefined)
      throw new Error("The second window closed before it could read the shared file.");
    await other.waitForLoadState();
    expect([await SharedFilesFixture.fetchAsync(other, address, "GET"), await SharedFilesFixture.loadAsync(other, address)]).toEqual(["refused", "refused"]);
    expect(mainProcess.acceptFailures(/A shared file was not served: the request came from a window other than the share's\./).length).toBe(2);
    await other.close();

    await window.reload();
    await expect(window.locator("[data-fixture-content=notes-list]")).toBeVisible();

    expect(await SharedFilesFixture.fetchAsync(window, address, "GET")).toBe(404);
    expect(mainProcess.acceptFailures(/A shared file was not served: |Failed to load resource|Fetch API cannot load|blocked by CORS policy/).length).toBeGreaterThan(0);
  });

  test("no page of another origin runs in the windows' session, which alone serves shared files: the window's page can't frame one, and every page in it is a window page", async ({ mainProcess }) => {
    const window = mainProcess.window;
    await expect(window.locator("[data-fixture-content=notes-list]")).toBeVisible();
    const addresses = ["data:text/html,<title>Frame</title>", "https://127.0.0.1:9/", "http://localhost:9/"];

    const results: unknown[] = [];
    for (const address of addresses)
      results.push(await SharedFilesFixture.frameAsync(window, address));
    const pages = await SharedFilesFixture.sessionPagesAsync(mainProcess);
    const refusals = mainProcess.acceptFailures(/violates the following Content Security Policy directive|ERR_BLOCKED_BY_CSP|--trace-warnings/);

    expect(results).toEqual(addresses.map(() => "frame-src"));
    expect(pages).toEqual(["desktop-window://app/index.html"]);
    expect(addresses.slice(1).filter(t => !refusals.some(u => u.includes(`Framing '${t}'`)))).toEqual([]);
  });

  test("the window's page may connect to shared files only, so its fetch of any other scheme or host is refused by its content security policy", async ({ mainProcess }) => {
    const window = mainProcess.window;
    await expect(window.locator("[data-fixture-content=notes-list]")).toBeVisible();
    const addresses = ["https://127.0.0.1:9/", "http://localhost:9/note.txt", "data:text/plain,note", "file:///"];

    const results: unknown[] = [];
    for (const address of addresses)
      results.push(await SharedFilesFixture.fetchAsync(window, address, "GET"));
    const refusals = mainProcess.acceptFailures(/violates the following Content Security Policy directive: "connect-src desktop-file:"|violates the document's Content Security Policy/);

    expect(results).toEqual(addresses.map(() => "refused"));
    expect(addresses.filter(t => !refusals.some(u => u.includes(t)))).toEqual([]);
  });
});
