/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { once } from "node:events";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { app, session } from "electron";

import "@noldova/context.core";
import { DailyCheckMark, FeedRequestGuard, FeedSession } from "@noldova/desktop.electron";

const isFixed = process.argv.at(-1) === "fixed";
if (isFixed)
  app.commandLine.appendSwitch("disable-features", "TcpPortRandomizationWin");

void app.whenReady().then(async () => {
  const ports: number[] = [];
  const server = createServer((request, response) => {
    ports.push(Number(request.socket.remotePort));
    response.writeHead(200, { Connection: "close" }).end("ok");
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  const port = Object.isNull(address) || Object.isString(address) ? 0 : address.port;
  const created = session.fromPartition("socket-probe", { cache: false });
  const failures: string[] = [];
  const isSession = process.argv.at(-1) === "session";
  const mark = new DailyCheckMark(join(tmpdir(), `socket-probe-${String(process.pid)}`), () => new Date(), () => undefined);
  let raw = 0;
  let refused = 0;
  const feedSession = new FeedSession(() => ({
    webRequest: {
      onBeforeRequest: t => created.webRequest.onBeforeRequest((details, callback) => t(details, callback)),
      onBeforeSendHeaders: t => created.webRequest.onBeforeSendHeaders((details, callback) => t(details, callback)),
      onResponseStarted: t => created.webRequest.onResponseStarted(details => t(details)),
      onErrorOccurred: t => created.webRequest.onErrorOccurred(details => t(details))
    },
    fetch: async (url, init) => {
      raw++;
      try {
        return await created.fetch(url, init);
      }
      catch (error) {
        refused++;
        throw error;
      }
    }
  }), new FeedRequestGuard(`http://127.0.0.1:${String(port)}/`, ["sample-app", "1.2.3", process.platform, process.arch], mark, () => undefined));
  const begun = Date.now();
  let count = 0;
  while (count < 4_000 && Date.now() - begun < 20_000) {
    count++;
    try {
      const url = `http://127.0.0.1:${String(port)}/${String(count)}`;
      await (isSession ? await feedSession.fetchAsync(url, AbortSignal.timeout(20_000)) : await created.fetch(url)).text();
    }
    catch (error) {
      failures.push(`${String(count)} ${String(error)}`);
    }
  }
  const following = ports.filter((t, i) => i > 0 && Math.abs(t - Number(ports[i - 1])) <= 4).length;
  process.stdout.write(`SOCKETPROBE ${process.arch} ${isFixed ? "fixed" : isSession ? "session" : "random"} connections=${String(count)} accepted=${String(ports.length)} following=${String(following)} ms=${String(Date.now() - begun)} failed=${String(failures.length)} ${JSON.stringify(failures.slice(0, 10))} raw=${String(raw)} refused=${String(refused)}\n`);
  server.close();
  app.quit();
}).catch((error: unknown) => {
  process.stderr.write(`${String(error)}\n`);
  app.exit(1);
});
