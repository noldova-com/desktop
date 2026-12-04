/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import assert from "node:assert/strict";
import { Writable } from "node:stream";
import { describe, it } from "node:test";

import "@noldova/context.core";

import { LogOnlyLines } from "../log-only-lines.ts";

describe("LogOnlyLines", () => {
  it("forwards whole lines the filter keeps, across chunks that split a line or a character, and the unfinished last line at the end", async () => {
    const written: string[] = [];
    const target = new Writable({ write: (chunk: Buffer, _encoding, callback) => {
      written.push(String(chunk));
      callback();
    } });
    const lines = new LogOnlyLines(target, t => t.includes("vitest:browser:"));
    const text = Buffer.from("kept é one\r\n  vitest:browser:pool dropped\nkept two\n  vitest:browser:api last dropped\nkept tail");
    const split = text.indexOf("é") + 1;

    for (const chunk of [text.subarray(0, split), text.subarray(split, split + 20), text.subarray(split + 20)])
      lines.write(chunk);
    lines.end();
    await new Promise<void>(resolve => target.end(resolve));

    assert.equal(written.join(String.empty), "kept é one\r\nkept two\nkept tail");
  });

  it("writes nothing when every line is the log's alone, or nothing came", async () => {
    const written: string[] = [];
    const target = new Writable({ write: (chunk: Buffer, _encoding, callback) => {
      written.push(String(chunk));
      callback();
    } });
    const lines = new LogOnlyLines(target, t => t.includes("vitest:browser:"));

    lines.write(Buffer.from("  vitest:browser:pool one\n  vitest:browser:pool two"));
    lines.end();
    lines.end();
    await new Promise<void>(resolve => target.end(resolve));

    assert.deepEqual(written, []);
  });
});
