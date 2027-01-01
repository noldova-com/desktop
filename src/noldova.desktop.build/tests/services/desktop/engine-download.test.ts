/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { PassThrough } from "node:stream";
import { text } from "node:stream/consumers";

import "@noldova/context.core";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";

import { BuildException } from "../../../src/exceptions/build.exception.js";
import { EngineDownload } from "../../../src/services/desktop/engine-download.js";
import { ContentHash } from "../../../src/services/packages/content-hash.js";

@TestClass
export class EngineDownloadTests {
  private static readonly ADDRESS: string = "https://example.com/electron.zip";
  private static readonly SUM: string = ContentHash.ofBytes(Buffer.from("archive"));

  @TestMethod
  public async followsSecureRedirectsByItselfAsync(): Promise<void> {
    const seen: string[] = [];
    const answers = [EngineDownloadTests.lead("/next"), EngineDownloadTests.lead("https://files.example.com/electron.zip"), new Response("archive")];

    const data = await EngineDownloadTests.createAsync(answers, seen);

    Assert.areEqual("archive", data.toString());
    Assert.areEqual("manual https://example.com/electron.zip|manual https://example.com/next|manual https://files.example.com/electron.zip", seen.join("|"));
  }

  @TestMethod
  public async refusesARedirectToAnythingElseAndMoreThanFiveAsync(): Promise<void> {
    for (const address of ["http://example.com/electron.zip", "https://person:word@example.com/electron.zip", "https://", "file:///electron.zip"]) {
      const error = await Assert.throwsAsync(() => EngineDownloadTests.createAsync([EngineDownloadTests.lead(address)]), BuildException);

      Assert.areEqual(`${EngineDownloadTests.ADDRESS} leads on to an address that isn't plain https, so nothing was downloaded.`, error.message);
    }
    const seen: string[] = [];
    const error = await Assert.throwsAsync(() => EngineDownloadTests.createAsync(Array.from({ length: 9 }, () => EngineDownloadTests.lead("/again")), seen), BuildException);

    Assert.areEqual(`${EngineDownloadTests.ADDRESS} leads on more than 5 times, so nothing was downloaded.`, error.message);
    Assert.areEqual(6, seen.length);
  }

  @TestMethod
  public async triesAgainAfterAFailureThatMayPassAsync(): Promise<void> {
    const output = new PassThrough();

    const answers = [EngineDownloadTests.fail("ENOTFOUND"), new TypeError("fetch failed"), new Response("busy", { status: 503 }), "cut off", new Response("archive")];

    const data = await EngineDownloadTests.createAsync(answers, [], output);
    output.end();

    Assert.areEqual("archive", data.toString());
    Assert.areEqual(["TypeError: fetch failed (ENOTFOUND)", "TypeError: fetch failed", "HTTP 503", "cut off"]
      .map((t, index) => `Electron from ${EngineDownloadTests.ADDRESS} could not be installed (attempt ${index + 1} of 7): ${t}. Trying again in 0 seconds.\n`).join(String.empty), await text(output));
  }

  @TestMethod
  public async stopsAtOnceOnACertificateThatCannotBeTrustedAsync(): Promise<void> {
    const seen: string[] = [];

    const error = await Assert.throwsAsync(() => EngineDownloadTests.createAsync([EngineDownloadTests.fail("CERT_HAS_EXPIRED")], seen), BuildException);

    Assert.areEqual(1, seen.length);
    Assert.areEqual(`Electron from ${EngineDownloadTests.ADDRESS} could not be installed; it failed with TypeError: fetch failed (CERT_HAS_EXPIRED), `
      + "which isn't a network failure that trying again could fix.", error.message);
  }

  @TestMethod
  public async refusesAMissingFileATooLargeOneAndAnotherOneAtOnceAsync(): Promise<void> {
    const seen: string[] = [];
    const missing = await Assert.throwsAsync(() => EngineDownloadTests.createAsync([new Response("none", { status: 404 })], seen), BuildException);
    const large = await Assert.throwsAsync(() => EngineDownloadTests.createAsync([new Response("archive that is too long")], seen), BuildException);
    const other = await Assert.throwsAsync(() => EngineDownloadTests.createAsync([new Response("other")], seen), BuildException);
    const empty = await Assert.throwsAsync(() => EngineDownloadTests.createAsync([new Response(null)], seen), BuildException);
    const unled = await Assert.throwsAsync(() => EngineDownloadTests.createAsync([new Response(null, { status: 302 })], seen), BuildException);

    Assert.areEqual(5, seen.length);
    Assert.areEqual(`${EngineDownloadTests.ADDRESS} answered with HTTP status 404, so the Electron that desktop.electron names can't be had there.`, missing.message);
    Assert.areEqual(`The file from ${EngineDownloadTests.ADDRESS} is larger than 10 bytes, so it was left.`, large.message);
    Assert.areEqual(`The file from ${EngineDownloadTests.ADDRESS} has the SHA-256 ${ContentHash.ofBytes(Buffer.from("other"))}, not ${EngineDownloadTests.SUM}, as desktop.electron names it. Nothing was unpacked.`,
      other.message);
    Assert.isTrue(empty.message.includes(ContentHash.ofBytes(Buffer.alloc(0))), empty.message);
    Assert.isTrue(unled.message.includes("HTTP status 302"), unled.message);
  }

  private static fail(code: string): Error {
    return new TypeError("fetch failed", { cause: Object.assign(new Error("No connection"), { code }) });
  }

  private static lead(location: string): Response {
    return new Response("moved", { status: 302, headers: { location } });
  }

  private static createAsync(answers: readonly (Response | Error | string)[], seen: string[] = [], output: PassThrough = new PassThrough()): Promise<Buffer> {
    const left = [...answers];
    return new EngineDownload(EngineDownloadTests.ADDRESS, EngineDownloadTests.SUM, (address, options) => {
      seen.push(`${String(options?.redirect)} ${String(address)}`);
      const answer = left.shift();
      return answer instanceof Response ? Promise.resolve(answer) : Promise.reject(answer ?? new Error("No answer is left."));
    }, Array<number>(6).fill(0), 10).runAsync(output);
  }
}
