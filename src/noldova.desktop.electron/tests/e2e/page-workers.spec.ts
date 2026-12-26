/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtemp, readFile, realpath, rm, writeFile } from "node:fs/promises";
import { createServer, type Server } from "node:http";
import os from "node:os";
import path from "node:path";

import "@noldova/context.core";
import { expect, test } from "@playwright/test";

const driver: string = `
const { app, BrowserWindow } = require("electron");
const { setTimeout: pause } = require("node:timers/promises");
const { WORKERS_ADDRESS: address, WORKERS_FRAMES: frames } = process.env;
const untilAsync = async (step, read) => {
  for (;;) {
    const value = await Promise.resolve().then(read).catch(() => undefined);
    if (value)
      return value;
    if (step !== untilAsync.step)
      process.stdout.write(\`STEP \${untilAsync.step = step}\n\`);
    await pause(100);
  }
};
app.whenReady().then(async () => {
  const window = await untilAsync("window", () => BrowserWindow.getAllWindows().find(t => t.webContents.getURL().startsWith("desktop-window:")));
  const page = window.webContents;
  const run = script => page.executeJavaScript(script);
  await untilAsync("notes", () => run('document.querySelector("[data-fixture-content=notes-list]") !== null'));
  const command = process.platform === "darwin" ? "meta" : "control";
  await untilAsync("search", async () => {
    if (await run('document.activeElement?.getAttribute("role") === "combobox"'))
      return true;
    for (const type of ["keyDown", "keyUp"])
      page.sendInputEvent({ type, keyCode: "P", modifiers: [command, "shift"] });
    await pause(1000);
    return false;
  });
  await run('document.activeElement.setSelectionRange(9, 9)');
  await page.insertText("Open the page");
  await untilAsync("command", () => run('document.querySelector("[role=option]")?.getAttribute("data-item") === "desktop.commands/pages.openPage"'));
  for (const type of ["keyDown", "keyUp"])
    page.sendInputEvent({ type, keyCode: "Enter" });
  await untilAsync("view", () => run('Boolean(document.querySelector("[data-fixture-content=pages-view-0]")?.getAttribute("data-view"))'));
  const started = await untilAsync("page", async () => {
    await run(\`desktop.request("pages.allow", \${JSON.stringify([address, frames])})\`);
    const answer = await run(\`desktop.request("pages.navigate", \${JSON.stringify({ view: 0, url: address + "/page" })})\`);
    return answer.kind === "Response" && answer.payload?.kind === "Started" && answer;
  });
  process.stdout.write(\`STARTED \${JSON.stringify(started)}\n\`);
}).catch(error => process.stdout.write(\`FAILED \${error.stack}\n\`));
process.stdin.once("data", () => app.quit());
`;

const load: string = `const reach = address => fetch(address, { mode: "no-cors" }).then(() => "loads", () => "blocked");
const tellAsync = async (own, other) => ({ loads: await reach(own) + " " + await reach(other), agent: navigator.userAgent });`;

function readPort(server: Server): number {
  const address = server.address();
  if (Object.isNull(address) || Object.isString(address))
    throw new Error("The server has no port.");
  return address.port;
}

function write(own: string, other: string): string {
  return `${load}\ntellAsync(${JSON.stringify(`${own}/own`)}, ${JSON.stringify(other)}).then(t => postMessage(t));`;
}

function writeShared(own: string, other: string): string {
  return `${load}\nonconnect = event => tellAsync(${JSON.stringify(`${own}/own`)}, ${JSON.stringify(other)}).then(t => event.ports[0].postMessage(t));`;
}

function writePage(place: string, own: string, other: string, frame: string): string {
  return `<!doctype html><title>${place}</title>${frame}<script>
  ${load}
  const say = text => fetch("/said", { method: "POST", body: "${place} " + text });
  const hear = (name, worker, port = worker) => {
    port.onmessage = ({ data }) => say(name + " " + data.loads + " " + (data.agent === navigator.userAgent ? "same name" : data.agent));
    worker.onerror = () => say(name + " refused");
  };
  const hold = code => URL.createObjectURL(new Blob([code], { type: "text/javascript" }));
  const share = address => {
    const worker = new SharedWorker(address);
    return [worker, worker.port];
  };
  tellAsync("/own", ${JSON.stringify(other)}).then(t => say("itself " + t.loads));
  hear("file", new Worker("/worker"));
  hear("module", new Worker("/worker", { type: "module" }));
  hear("held", new Worker(hold(${JSON.stringify(write(own, other))})));
  hear("inner", new Worker("/outer"));
  hear("shared", ...share("/shared"));
  hear("held-shared", ...share(hold(${JSON.stringify(writeShared(own, other))})));
  navigator.serviceWorker.register("/service").then(() => say("service runs"), () => say("service refused"));
</script>`;
}

test("a page's workers run in the page and in a frame of another site, also when nothing but the app is attached to the page", async () => {
  test.setTimeout(150_000);
  const root = await realpath(await mkdtemp(path.join(os.tmpdir(), "page-workers-")));
  const said: string[] = [];
  const reached: string[] = [];
  const kept = createServer((request, response) => {
    reached.push(String(request.url));
    response.end();
  });
  const server = createServer((request, response) => {
    const own = `http://${request.headers.host ?? String.empty}`;
    const other = `http://127.0.0.1:${readPort(kept)}/`;
    const texts = new Map([
      ["/page", writePage("page", own, other, `<iframe src="http://localhost:${readPort(server)}/frame"></iframe>`)],
      ["/frame", writePage("frame", own, other, String.empty)],
      ["/worker", write(own, other)],
      ["/outer", "const inner = new Worker(\"/worker\"); inner.onmessage = event => postMessage(event.data); inner.onerror = () => postMessage({ loads: \"refused\", agent: navigator.userAgent });"],
      ["/shared", writeShared(own, other)],
      ["/service", "addEventListener(\"install\", () => undefined);"]
    ]);
    let body = String.empty;
    request.setEncoding("utf8").on("data", (t: string) => body += t).on("end", () => {
      if (request.url === "/said")
        said.push(body);
      const isPage = request.url === "/page" || request.url === "/frame";
      response.writeHead(200, { "Content-Type": isPage ? "text/html" : "text/javascript" }).end(texts.get(String(request.url)) ?? String.empty);
    });
  });
  for (const each of [server, kept]) {
    each.listen(0);
    await once(each, "listening");
  }
  const port = readPort(server);
  const file = path.join(root, "driver.cjs");
  await writeFile(file, driver);
  const child = spawn(await readFile(path.resolve("_build", "development-app", "path.txt"), "utf8"), ["-r", file, path.resolve("_build", "development-package"),
    `--data-dir=${path.join(root, "data")}`, `--device-dir=${path.join(root, "device")}`, "--disable-gpu", "--disable-software-rasterizer",
    ...process.platform === "darwin" ? ["--use-mock-keychain"] : process.platform === "linux" ? ["--no-sandbox", "--open-sites-without-sandbox", "--password-store=basic"] : []], {
    env: { ...process.env, WORKERS_ADDRESS: `http://127.0.0.1:${port}`, WORKERS_FRAMES: `http://localhost:${port}` },
    stdio: ["pipe", "pipe", "pipe"]
  });
  let output = String.empty;
  for (const stream of [child.stdout, child.stderr])
    stream.setEncoding("utf8").on("data", (t: string) => output += t);
  const closed = once(child, "close");
  try {
    await expect.poll(() => output, { message: "the app opens the page", timeout: 60_000 }).toMatch(/^(?:STARTED|FAILED) /m);
    const told = ["file", "held", "module"].map(t => `${t} loads blocked same name`);
    const expected = [...told, "held-shared blocked blocked same name", "inner refused same name", "itself loads blocked", "service refused",
      "shared blocked blocked same name"];
    await expect.poll(() => said.toSorted(), { message: "each worker says what it could load", timeout: 15_000 })
      .toEqual(["page", "frame"].flatMap(place => expected.map(t => `${place} ${t}`)).toSorted());
    expect(reached).toEqual([]);
  }
  catch (error) {
    throw new Error(`The app's output:\n${output}`, { cause: error });
  }
  finally {
    child.stdin.end("end");
    await Promise.race([closed, once(AbortSignal.timeout(20_000), "abort")]);
    child.kill("SIGKILL");
    await closed;
    for (const each of [server, kept]) {
      each.closeAllConnections();
      each.close();
    }
    await rm(root, { recursive: true, force: true, maxRetries: 10 });
  }
});
