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
const CALL_NAME = "0f8fad5b-d9cb-469f-a165-70867728950e.local";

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

test.describe("a name of the local network", () => {
  test.use({ mainProcessArguments: ["--host-resolver-rules=MAP *.local 127.0.0.1,MAP *.local. 127.0.0.1"] });

  test("is looked up unless another person's browser made it up for a call", async ({ mainProcess }) => {
    const names = ["box.local", "my-mac-pro-16-inch.local", CALL_NAME, `${CALL_NAME}.`];

    const found = await mainProcess.application.evaluate(({ session }, all) =>
      Promise.all(all.map(t => session.defaultSession.resolveHost(t).then(u => u.endpoints.map(v => v.address).join(","), () => "not found"))), names);

    expect(found).toEqual(["127.0.0.1", "127.0.0.1", "not found", "not found"]);
  });

  test("is looked up in a call only when no browser made it up for one", async ({ mainProcess }) => {
    test.skip(process.platform !== "linux", "The lookups are counted on Linux only.");

    await mainProcess.window.evaluate(async names => {
      const connection = new RTCPeerConnection();
      const other = new RTCPeerConnection();
      connection.createDataChannel("data");
      await connection.setLocalDescription(await connection.createOffer());
      await other.setRemoteDescription(connection.localDescription ?? { type: "offer" });
      const answer = await other.createAnswer();
      await connection.setRemoteDescription(answer);
      const usernameFragment = /a=ice-ufrag:(\S+)/.exec(answer.sdp ?? "")?.[1] ?? null;
      for (const [index, name] of names.entries())
        await connection.addIceCandidate({ candidate: `candidate:${index + 1} 1 tcp 2113937151 ${name} ${5000 + index} typ host tcptype passive`, sdpMLineIndex: 0, usernameFragment });
      Reflect.set(globalThis, "readFound", async () => [...(await connection.getStats()).values()].filter(t => t.type === "remote-candidate").map(t => t.port).sort());
    }, [CALL_NAME, "box.local"]);

    await expect.poll(() => mainProcess.window.evaluate(() => Reflect.get(globalThis, "readFound")())).toContain(5001);
    expect(await mainProcess.window.evaluate(() => Reflect.get(globalThis, "readFound")())).toEqual([5001]);
  });
});
