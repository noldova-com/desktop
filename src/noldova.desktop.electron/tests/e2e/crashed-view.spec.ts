/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { once } from "node:events";
import { createServer } from "node:http";

import "@noldova/context.core";

import { CommandSearchFixture } from "./fixtures/command-search.fixture.ts";
import { expect, test } from "./fixtures/main-process-test.fixture.ts";
import { PageBridgeFixture } from "./fixtures/page-bridge.fixture.ts";

for (const crashed of ["page", "frame"])
  test(`an address the person types loads while another view's ${crashed} has crashed`, async ({ mainProcess }) => {
    await mainProcess.stopTracingAsync();
    const window = mainProcess.window;
    const server = createServer((request, response) => {
      const frame = request.url === "/other" ? `<iframe src="http://c.${String(request.headers.host).slice(2)}/inner"></iframe>` : String.empty;
      response.writeHead(200, { "Content-Type": "text/html" }).end(`<!doctype html><title>Page</title>${frame}`);
    });
    server.listen(0);
    await once(server, "listening");
    try {
      const address = server.address();
      if (Object.isNull(address) || Object.isString(address))
        throw new Error("The server has no port.");
      const [own, other, inner] = ["a", "b", "c"].map(t => `http://${t}.localhost:${address.port}`);
      const requestAsync = (method: string, payload: unknown): Promise<unknown> => PageBridgeFixture.payloadAsync(window, method, payload);
      const typeAsync = async (path: string): Promise<void> => {
        const field = window.locator("[data-fixture-content=pages-address]");
        await field.fill(`${own}${path}`);
        await field.press("Enter");
        await expect.poll(() => mainProcess.application.evaluate(({ webContents }, url) => webContents.getAllWebContents().some(t => t.getURL() === url && !t.isLoading()), `${own}${path}`)).toBe(true);
      };
      await expect(window.locator("[data-fixture-content=notes-list]")).toBeVisible();
      await CommandSearchFixture.searchAsync(window, "Open the page");
      await expect(window.getByRole("option").first()).toHaveAttribute("data-item", "desktop.commands/pages.openPage");
      await window.keyboard.press("Enter");
      await expect(window.locator("[data-fixture-content=pages-view-1]")).toHaveAttribute("data-view", /./);
      await requestAsync("pages.allow", [own, other, inner]);
      expect(await requestAsync("pages.navigate", { view: 1, url: `${other}/other` })).toEqual({ kind: "Started", origin: null });
      await typeAsync("/before");

      const crashAsync = (): Promise<boolean> => mainProcess.application.evaluate(({ webContents }, [url, frameUrl, isPage]) => {
        const page = webContents.getAllWebContents().find(t => t.getURL() === url && !t.isLoading());
        const frame = page?.mainFrame.framesInSubtree.filter(Boolean).find(t => t.url === frameUrl);
        if (page === undefined || frame === undefined)
          return false;
        if (isPage)
          page.forcefullyCrashRenderer();
        else
          process.kill(frame.osProcessId, "SIGKILL");
        return true;
      }, [`${other}/other`, `${inner}/inner`, crashed === "page"] as const);
      await expect.poll(crashAsync).toBe(true);
      const countReadableAsync = (): Promise<number> => mainProcess.application.evaluate(({ webContents }, url) => {
        try {
          return webContents.getAllWebContents().find(t => t.getURL() === url)?.mainFrame.framesInSubtree.filter(Boolean).filter(t => t.osProcessId > 0).length ?? 0;
        }
        catch {
          return 0;
        }
      }, `${other}/other`);
      await expect.poll(countReadableAsync).toBeLessThan(2);

      const loadFrameAsync = (path: string, isNew: boolean): Promise<unknown> => mainProcess.application.evaluate(({ webContents }, [url, address, isAdded]) =>
        webContents.getAllWebContents().find(t => t.getURL() === url)?.executeJavaScript(`new Promise(t => {
          const frame = ${String(isAdded)} ? document.body.appendChild(document.createElement("iframe")) : document.querySelector("iframe");
          frame.onload = () => t(true);
          frame.src = ${JSON.stringify(address)};
        })`), [`${other}/other`, path, isNew] as const);
      if (crashed === "frame") {
        expect(await loadFrameAsync(`${other}/later`, true)).toBe(true);
        expect(await loadFrameAsync(`${inner}/again`, false)).toBe(true);
      }
      await typeAsync("/after");
      await expect(window.locator("[data-fixture-content=pages-failure]")).toBeEmpty();
      await mainProcess.checkpointAsync(`crashed-view-${crashed}`);
    }
    finally {
      server.closeAllConnections();
      server.close();
    }
  });
