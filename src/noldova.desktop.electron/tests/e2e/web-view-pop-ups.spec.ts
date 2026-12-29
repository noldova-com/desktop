/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { once } from "node:events";
import { mkdtemp, realpath, rm } from "node:fs/promises";
import { createServer, type Server } from "node:http";
import os from "node:os";
import path from "node:path";

import "@noldova/context.core";
import { expect, test } from "@playwright/test";

import { UnattendedApp } from "./fixtures/unattended-app.fixture.ts";

const press: string = `
  await untilAsync("painted", () => view.executeJavaScript('performance.getEntriesByName("first-contentful-paint").length > 0'));
  for (const type of ["mouseDown", "mouseUp"])
    view.sendInputEvent({ type, x: 50, y: 50, button: "left", clickCount: 1 });
`;

function readPort(server: Server): number {
  const address = server.address();
  if (Object.isNull(address) || Object.isString(address))
    throw new Error("The server has no port.");
  return address.port;
}

for (const isOwn of [true, false])
  test(`a press opens a pop-up whose page of ${isOwn ? "its opener's site" : "another site"} loads and answers its opener, also when nothing but the app is attached to it`, async () => {
    test.setTimeout(150_000);
    const root = await realpath(await mkdtemp(path.join(os.tmpdir(), "pop-ups-")));
    const said: string[] = [];
    const server = createServer((request, response) => {
      const target = isOwn ? "/pop-up" : `http://localhost:${readPort(server)}/pop-up`;
      const texts = new Map([
        ["/page", `<!doctype html><title>Opener</title><body style="margin:0"><div style="height:100vh">Open</div><script>
          const say = text => fetch("/said", { method: "POST", body: text });
          let popUp;
          addEventListener("message", event => say((event.source === popUp ? "its pop-up says " : "another window says ") + event.data));
          document.querySelector("div").addEventListener("click", () => {
            popUp = open(${JSON.stringify(target)}, "sign-in", "popup,width=480,height=600");
            if (popUp === null)
              say("no pop-up opens");
          });
        </script>`],
        ["/pop-up", "<!doctype html><title>Pop-up</title>Sign in<script>opener.postMessage(\"done\", \"*\");</script>"]
      ]);
      let body = String.empty;
      request.setEncoding("utf8").on("data", (t: string) => body += t).on("end", () => {
        if (request.url === "/said")
          said.push(body);
        response.writeHead(200, { "Content-Type": "text/html" }).end(texts.get(String(request.url)) ?? String.empty);
      });
    });
    server.listen(0);
    await once(server, "listening");
    try {
      await new UnattendedApp(root, `http://127.0.0.1:${readPort(server)}`, `http://localhost:${readPort(server)}`).runAsync(press, async () => {
        await expect.poll(() => said, { message: "the pop-up's page loads and answers", timeout: 15_000 }).toEqual(["its pop-up says done"]);
      });
    }
    finally {
      server.closeAllConnections();
      server.close();
      await rm(root, { recursive: true, force: true, maxRetries: 10 });
    }
  });

test("Ctrl+W, or Cmd+W on macOS, in a pop-up closes the pop-up alone, so its page stays and opens another", async () => {
  test.setTimeout(150_000);
  const root = await realpath(await mkdtemp(path.join(os.tmpdir(), "pop-ups-")));
  const said: string[] = [];
  const server = createServer((request, response) => {
    const texts = new Map([
      ["/page", `<!doctype html><title>Opener</title><body style="margin:0"><div style="height:100vh">Open</div><script>
        document.querySelector("div").addEventListener("click", () => { globalThis.popUp = open("/pop-up", "sign-in", "popup,width=480,height=600"); });
      </script>`],
      ["/pop-up", "<!doctype html><title>Pop-up</title>Sign in"]
    ]);
    said.push(String(request.url));
    response.writeHead(200, { "Content-Type": "text/html" }).end(texts.get(String(request.url)) ?? String.empty);
  });
  server.listen(0);
  await once(server, "listening");
  try {
    await new UnattendedApp(root, `http://127.0.0.1:${readPort(server)}`, `http://localhost:${readPort(server)}`).runAsync(`${press}
      const popUps = () => BrowserWindow.getAllWindows().filter(t => t.getParentWindow() === window && t.webContents.getURL() === address + "/pop-up");
      const popUp = await untilAsync("pop-up", () => popUps().find(t => !t.webContents.isLoading()));
      popUp.webContents.sendInputEvent({ type: "keyDown", keyCode: "W", modifiers: [process.platform === "darwin" ? "meta" : "control"] });
      await untilAsync("closed", () => popUp.isDestroyed());
      await untilAsync("known to its page", () => view.executeJavaScript("popUp.closed"));
      for (const type of ["mouseDown", "mouseUp"])
        view.sendInputEvent({ type, x: 50, y: 50, button: "left", clickCount: 1 });
      await untilAsync("another", () => popUps().length === 1);
    `, () => Promise.resolve());
    expect(said.filter(t => t === "/pop-up")).toHaveLength(2);
  }
  finally {
    server.closeAllConnections();
    server.close();
    await rm(root, { recursive: true, force: true, maxRetries: 10 });
  }
});
