/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { Page } from "@playwright/test";

import type { MainProcessFixture } from "./fixtures/main-process.fixture.ts";
import { expect, test } from "./fixtures/main-process-test.fixture.ts";
import { PageBridgeFixture } from "./fixtures/page-bridge.fixture.ts";

function shareAsync(window: Page): Promise<unknown> {
  return PageBridgeFixture.payloadAsync(window, "notes.sharePhoto", null);
}

function loadAsync(window: Page, address: string): Promise<unknown> {
  return window.evaluate(t => new Promise(resolve => {
    const image = new Image();
    image.onload = () => resolve([image.naturalWidth, image.naturalHeight]);
    image.onerror = () => resolve("refused");
    image.src = t;
  }), address);
}

function shareTextAsync(window: Page): Promise<unknown> {
  return PageBridgeFixture.payloadAsync(window, "notes.shareText", null);
}

function fetchAsync(window: Page, address: string, method: string): Promise<unknown> {
  return window.evaluate(async ([target, verb]) => {
    try {
      const response = await fetch(target, { method: verb });
      return response.ok ? [response.status, await response.text()] : response.status;
    }
    catch {
      return "refused";
    }
  }, [address, method] as const);
}

function fetchInPartitionAsync(mainProcess: MainProcessFixture, address: string): Promise<unknown> {
  return mainProcess.application.evaluate(async ({ WebContentsView, session }, [shared, partition]) => {
    const view = new WebContentsView({ webPreferences: { session: session.fromPartition(partition), sandbox: true, contextIsolation: true } });
    try {
      await view.webContents.loadURL("data:text/html,<!doctype html><title>Check</title>");
      return await view.webContents.executeJavaScript(`fetch(${JSON.stringify(shared)}).then(response => response.status, () => "refused")`);
    }
    finally {
      view.webContents.close();
    }
  }, [address, "persist:pages.main"] as const);
}

function frameAsync(window: Page, address: string): Promise<unknown> {
  return window.evaluate(t => new Promise(resolve => {
    const frame = document.createElement("iframe");
    const refused = (event: SecurityPolicyViolationEvent): void => {
      if (t.startsWith(event.blockedURI)) {
        document.removeEventListener("securitypolicyviolation", refused);
        frame.remove();
        resolve(event.effectiveDirective);
      }
    };
    document.addEventListener("securitypolicyviolation", refused);
    frame.src = t;
    document.body.append(frame);
  }), address);
}

function sessionPagesAsync(mainProcess: MainProcessFixture): Promise<unknown> {
  return mainProcess.application.evaluate(({ session, webContents }) =>
    webContents.getAllWebContents().filter(t => t.session === session.defaultSession).map(t => t.getURL()));
}

function loadInSessionsAsync(mainProcess: MainProcessFixture, address: string): Promise<unknown> {
  return mainProcess.application.evaluate(async ({ WebContentsView, session }, [shared, partition]) => {
    const results: unknown[] = [];
    for (const target of [session.defaultSession, session.fromPartition(partition)]) {
      const view = new WebContentsView({ webPreferences: { session: target, sandbox: true, contextIsolation: true } });
      try {
        await view.webContents.loadURL("data:text/html,<!doctype html><title>Check</title>");
        results.push(await view.webContents.executeJavaScript(`new Promise(resolve => { const image = new Image(); image.onload = () => resolve("loaded"); image.onerror = () => resolve("refused"); image.src = ${JSON.stringify(shared)}; })`));
      }
      finally {
        view.webContents.close();
      }
    }
    return results;
  }, [address, "persist:pages.main"] as const);
}

test.describe("shared files", () => {
  test("a module's runtime part shares an image its window's page loads by address, a web view's partition can't load it, and it ends when the page reloads", async ({ mainProcess }) => {
    const window = mainProcess.window;
    await expect(window.locator("[data-fixture-content=notes-list]")).toBeVisible();

    const grant = await shareAsync(window);
    expect(grant).toMatch(/^[0-9a-f]{32}$/);
    const address = `desktop-file://${String(grant)}/`;

    expect(await loadAsync(window, address)).toEqual([1, 1]);
    expect(await loadAsync(window, address)).toEqual([1, 1]);
    expect(await loadInSessionsAsync(mainProcess, address)).toEqual(["loaded", "refused"]);

    await window.reload();
    await expect(window.locator("[data-fixture-content=notes-list]")).toBeVisible();

    expect(await loadAsync(window, address)).toBe("refused");
    expect(await loadInSessionsAsync(mainProcess, address)).toEqual(["refused", "refused"]);
    expect(mainProcess.acceptFailures(/A shared file was not served: NotFound\.|Failed to load resource/).length).toBeGreaterThan(0);
  });

  test("a module's runtime part shares a text file its window's page reads whole with fetch, and every other fetch of a share's address is refused", async ({ mainProcess }) => {
    const window = mainProcess.window;
    await expect(window.locator("[data-fixture-content=notes-list]")).toBeVisible();
    const text = Array.from({ length: 50_000 }, (_, i) => `A shared note, line ${i}`).join("\n");

    const grant = await shareTextAsync(window);
    expect(grant).toMatch(/^[0-9a-f]{32}$/);
    const address = `desktop-file://${String(grant)}/`;

    expect(await fetchAsync(window, address, "GET")).toEqual([200, text]);
    expect(await fetchAsync(window, address, "GET")).toEqual([200, text]);
    expect(await fetchAsync(window, address, "POST")).toBe(404);
    expect(await fetchAsync(window, `${address}note.txt`, "GET")).toBe(404);
    expect(await fetchAsync(window, `desktop-file://${"0".repeat(32)}/`, "GET")).toBe(404);
    expect(await fetchInPartitionAsync(mainProcess, address)).toBe("refused");

    await window.reload();
    await expect(window.locator("[data-fixture-content=notes-list]")).toBeVisible();

    expect(await fetchAsync(window, address, "GET")).toBe(404);
    expect(mainProcess.acceptFailures(/A shared file was not served: |Failed to load resource|Fetch API cannot load|blocked by CORS policy/).length).toBeGreaterThan(0);
  });

  test("no page of another origin runs in the windows' session, which alone serves shared files: the window's page can't frame one, and every page in it is a window page", async ({ mainProcess }) => {
    const window = mainProcess.window;
    await expect(window.locator("[data-fixture-content=notes-list]")).toBeVisible();
    const addresses = ["data:text/html,<title>Frame</title>", "https://127.0.0.1:9/", "http://localhost:9/frame.html"];

    const results: unknown[] = [];
    for (const address of addresses)
      results.push(await frameAsync(window, address));
    const pages = await sessionPagesAsync(mainProcess);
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
      results.push(await fetchAsync(window, address, "GET"));
    const refusals = mainProcess.acceptFailures(/violates the following Content Security Policy directive: "connect-src desktop-file:"|violates the document's Content Security Policy/);

    expect(results).toEqual(addresses.map(() => "refused"));
    expect(addresses.filter(t => !refusals.some(u => u.includes(t)))).toEqual([]);
  });
});
