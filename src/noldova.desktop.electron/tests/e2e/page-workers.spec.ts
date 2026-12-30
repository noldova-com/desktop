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

import { BuildVariantFixture } from "./fixtures/build-variant.fixture.ts";
import { UnattendedApp } from "./fixtures/unattended-app.fixture.ts";

const register: string = `
  await view.executeJavaScriptInIsolatedWorld(77, [{ code: 'navigator.serviceWorker.register("/service").then(() => "service runs", () => "service refused").then(t => fetch("/said", { method: "POST", body: "host " + t })).then(() => true)' }]);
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

function writePage(place: string, own: string, other: string, frame: string): string {
  return `<!doctype html><title>${place}</title>${frame}<script>
  ${load}
  const say = text => fetch("/said", { method: "POST", body: "${place} " + text });
  const hear = (name, worker) => {
    worker.onmessage = ({ data }) => say(name + " " + data.loads + " " + (data.agent === navigator.userAgent ? "same name" : data.agent));
    worker.onerror = () => say(name + " refused");
  };
  const hold = code => URL.createObjectURL(new Blob([code], { type: "text/javascript" }));
  tellAsync("/own", ${JSON.stringify(other)}).then(t => say("itself " + t.loads));
  hear("file", new Worker("/worker"));
  hear("module", new Worker("/worker", { type: "module" }));
  hear("held", new Worker(hold(${JSON.stringify(write(own, other))})));
  hear("data", new Worker("data:text/javascript," + encodeURIComponent(${JSON.stringify(write(own, other))})));
  hear("inner", new Worker("/outer"));
  say("serviceWorker" in navigator ? "service workers" : "no service workers");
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
      ["/service", "addEventListener(\"install\", () => undefined);"]
    ]);
    let body = String.empty;
    request.setEncoding("utf8").on("data", (t: string) => body += t).on("end", () => {
      if (request.url === "/said")
        said.push(body);
      const isPage = request.url === "/page" || request.url === "/frame";
      response.writeHead(200, { "Content-Type": isPage ? "text/html" : "text/javascript", "Access-Control-Allow-Origin": "*" }).end(texts.get(String(request.url)) ?? String.empty);
    });
  });
  for (const each of [server, kept]) {
    each.listen(0);
    await once(each, "listening");
  }
  const port = readPort(server);
  try {
    await BuildVariantFixture.changeProductAsync(t => JSON.stringify({ ...JSON.parse(t), permissionsModule: "notes" }));
    await new UnattendedApp(root, `http://127.0.0.1:${port}`, `http://localhost:${port}`).runAsync(register, async () => {
      const told = ["data", "file", "held", "inner", "module"].map(t => `${t} loads blocked same name`);
      const expected = [...told, "itself loads blocked", "no service workers"];
      await expect.poll(() => said.toSorted(), { message: "each worker says what it could load", timeout: 15_000 })
        .toEqual(["page", "frame"].flatMap(place => expected.map(t => `${place} ${t}`)).concat("host service refused").toSorted());
      expect(reached).toEqual([]);
    });
  }
  finally {
    await BuildVariantFixture.restoreAsync();
    for (const each of [server, kept]) {
      each.closeAllConnections();
      each.close();
    }
    await rm(root, { recursive: true, force: true, maxRetries: 10 });
  }
});
