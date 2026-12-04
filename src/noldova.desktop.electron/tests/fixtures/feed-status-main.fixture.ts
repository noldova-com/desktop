/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { once } from "node:events";
import { createServer } from "node:http";
import { join } from "node:path";

import { app, session } from "electron";

import "@noldova/context.core";
import { DailyCheckMark, FeedRequestGuard, FeedSession } from "@noldova/desktop.electron";

class FeedStatusMarks {
  private readonly begun: number = Date.now();

  public write(text: string): void {
    process.stderr.write(`feed-status ${String(Date.now() - this.begun)} ms: ${text}\n`);
  }
}

const folder = String(process.argv.at(-1));
const fetches = 20;
const marks = new FeedStatusMarks();
marks.write("main loaded");
process.on("exit", () => marks.write("exit"));

void app.whenReady().then(async () => {
  marks.write("ready");
  const server = createServer((request, response) => {
    if (request.url === "/latest-linux-x64.yml")
      response.writeHead(302, { Location: "/answer" }).end();
    else
      response.writeHead(600).end("odd");
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  marks.write("listening");
  const address = server.address();
  const port = Object.isNull(address) || Object.isString(address) ? 0 : address.port;
  const feed = `http://127.0.0.1:${String(port)}/`;
  const lines: string[] = [];
  const guard = new FeedRequestGuard(feed, ["sample-app", "1.2.3", process.platform, process.arch],
    new DailyCheckMark(join(folder, "last-daily-update-check"), () => new Date(), t => lines.push(t)), t => lines.push(t));
  const feedSession = new FeedSession(() => {
    const created = session.fromPartition("feed-status", { cache: false });
    return {
      webRequest: {
        onBeforeRequest: t => created.webRequest.onBeforeRequest((details, callback) => t(details, callback)),
        onBeforeSendHeaders: t => created.webRequest.onBeforeSendHeaders((details, callback) => t(details, callback)),
        onResponseStarted: t => created.webRequest.onResponseStarted(details => t(details)),
        onErrorOccurred: t => created.webRequest.onErrorOccurred(details => t(details))
      },
      fetch: (url, init) => created.fetch(url, init)
    };
  }, guard);
  const answers: string[] = [];
  for (let i = 0; i < fetches; i++) {
    try {
      const response = await feedSession.fetchAsync(`${feed}latest-linux-x64.yml`, AbortSignal.timeout(20_000));
      answers.push(`${String(response.ok)} ${String(response.status)} ${new URL(response.url).pathname}`);
    }
    catch (error) {
      answers.push(String(error));
    }
    marks.write(`answered ${String(i + 1)} of ${String(fetches)}`);
  }
  server.close();
  process.stdout.write(`${JSON.stringify({ answers, lines: lines.map(t => t.replace(`127.0.0.1:${String(port)}`, "<host>")) })}\n`);
  marks.write("written, quitting");
  app.quit();
}).catch((error: unknown) => {
  process.stderr.write(`${String(error)}\n`);
  app.exit(1);
});
