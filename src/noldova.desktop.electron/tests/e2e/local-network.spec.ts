/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */


import "@noldova/context.core";

import { readFile } from "node:fs/promises";

import { expect, test } from "./fixtures/main-process-test.fixture.ts";

const DEVICE_PORT = ":14E9 ";

async function countDevicePortsAsync(): Promise<number> {
  const lists = await Promise.all(["/proc/net/udp", "/proc/net/udp6"].map(t => readFile(t, "utf8")));
  return lists.flatMap(t => t.split("\n")).filter(t => t.includes(DEVICE_PORT)).length;
}

test.describe("local network", () => {
  test("a page that uses WebRTC gets no local address in its connection candidates", async ({ mainProcess }) => {
    const candidates = await mainProcess.window.evaluate(async () => {
      const connection = new RTCPeerConnection();
      const found: string[] = [];
      const gathered = new Promise<void>(resolve => {
        connection.addEventListener("icecandidate", event => {
          if (event.candidate === null)
            resolve();
          else
            found.push(event.candidate.candidate);
        });
      });
      connection.createDataChannel("data");
      await connection.setLocalDescription(await connection.createOffer());
      await gathered;
      connection.close();
      return found.filter(t => t.length > 0);
    });

    expect(candidates).toEqual([]);
  });

  test("a page that uses WebRTC doesn't make the engine look for devices", async ({ mainProcess }) => {
    test.skip(process.platform !== "linux", "Only Linux lists the open sockets in a file.");
    const before = await countDevicePortsAsync();

    await mainProcess.window.evaluate(async () => {
      const connection = new RTCPeerConnection();
      connection.createDataChannel("data");
      await connection.setLocalDescription(await connection.createOffer());
      Reflect.set(globalThis, "kept", connection);
    });
    await mainProcess.application.evaluate(({ session }) => session.defaultSession.resolveHost("localhost"));

    expect(await countDevicePortsAsync()).toBe(before);
  });
});
