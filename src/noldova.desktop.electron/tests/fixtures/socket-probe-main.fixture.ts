/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { once } from "node:events";
import { createServer } from "node:http";

import { app, session } from "electron";

import "@noldova/context.core";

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
  const begun = Date.now();
  let count = 0;
  while (count < 4_000 && Date.now() - begun < 20_000) {
    count++;
    try {
      await (await created.fetch(`http://127.0.0.1:${String(port)}/${String(count)}`)).text();
    }
    catch (error) {
      failures.push(`${String(count)} ${String(error)}`);
    }
  }
  const following = ports.filter((t, i) => i > 0 && Math.abs(t - Number(ports[i - 1])) <= 4).length;
  process.stdout.write(`SOCKETPROBE ${process.arch} ${isFixed ? "fixed" : "random"} connections=${String(count)} accepted=${String(ports.length)} following=${String(following)} ms=${String(Date.now() - begun)} failed=${String(failures.length)} ${JSON.stringify(failures.slice(0, 10))}\n`);
  server.close();
  app.quit();
}).catch((error: unknown) => {
  process.stderr.write(`${String(error)}\n`);
  app.exit(1);
});
