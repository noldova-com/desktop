/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { setImmediate as yieldTurn } from "node:timers/promises";

import "@noldova/context.core";
import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";

import { WebViewPageReplacement } from "../../src/services/web-view-page-replacement.js";
import { FakeClock } from "../fixtures/fake-clock.fixture.js";
import { FakeWebViewContents } from "../fixtures/fake-web-view-contents.fixture.js";

@TestClass
export class WebViewPageReplacementTests {
  private readonly clock: FakeClock = new FakeClock();
  private readonly guest: FakeWebViewContents = new FakeWebViewContents(5);
  private readonly replacement: WebViewPageReplacement = new WebViewPageReplacement((t, signal) => this.clock.waitAsync(t, signal));
  private starts: number = 0;
  private isNewest: boolean = true;

  public constructor() {
    this.guest.debugger.attach("1.3");
    this.guest.title = "Call <b>\"1\" & more";
  }

  @TestMethod
  public async showsAnEmptyPageWithTheSameTitleAndNoneOfTheSitesOwn(): Promise<void> {
    const replacing = this.replaceAsync();
    await yieldTurn();
    const isTaken = this.pause("1", "main", "empty");
    this.replacement.noteCommit(this.guest, "empty");
    this.replacement.noteDocument(this.guest);

    Assert.isTrue(await replacing);
    const answer = this.guest.debugger.sent.find(t => t.method === "Fetch.fulfillRequest")?.params;
    const page = Buffer.from(String(Reflect.get(answer ?? {}, "body")), "base64").toString("utf8");
    Assert.areEqual("true 1", `${isTaken} ${this.starts}`);
    Assert.areEqual("1 200", `${Reflect.get(answer ?? {}, "requestId")} ${Reflect.get(answer ?? {}, "responseCode")}`);
    Assert.isTrue(page.includes("<title>Call &lt;b&gt;&quot;1&quot; &amp; more</title>"), page);
    Assert.isFalse(page.includes("<script"));
    Assert.areEqual("true,false", [this.replacement.takeEmpty(this.guest), this.replacement.takeEmpty(this.guest)].join(","));
  }

  @TestMethod
  @TestData("frame", true)
  @TestData("main", false)
  public async letsAFramesRequestAndANewerLoadThrough(frame: string, isNewest: boolean): Promise<void> {
    const replacing = this.replaceAsync();
    await yieldTurn();
    this.isNewest = isNewest;
    const isTaken = this.pause("1", frame, "other");
    this.replacement.noteCommit(this.guest, "other");
    this.replacement.noteDocument(this.guest);
    await replacing;

    Assert.isTrue(isTaken);
    Assert.areEqual("Fetch.enable,Fetch.continueRequest,Fetch.disable", this.guest.debugger.methods().join(","));
    Assert.isFalse(this.replacement.takeEmpty(this.guest));
  }

  @TestMethod
  public async hearsOnlyThePageItReplacesAndOnlyMeanwhile(): Promise<void> {
    const other = new FakeWebViewContents(6);
    const before = this.pause("1", "main", "early");
    const replacing = this.replaceAsync();
    await yieldTurn();
    const others = [this.replacement.receive(other, "Fetch.requestPaused", {}, "main"), this.replacement.receive(this.guest, "Page.frameNavigated", {}, "main"), this.replacement.leaves(other)];
    this.replacement.noteDocument(other);
    const during = this.replacement.leaves(this.guest);
    this.clock.advance(1000);
    const isReplaced = await replacing;

    Assert.areEqual("false,false,false,false,true,false,false", [before, ...others, during, isReplaced, this.replacement.leaves(this.guest)].join(","));
  }

  @TestMethod
  public async startsNothingWhenANewerLoadCameFirst(): Promise<void> {
    const replacing = this.replaceAsync();
    this.isNewest = false;
    await yieldTurn();
    this.replacement.noteDocument(this.guest);

    Assert.areEqual("true 0", `${await replacing} ${this.starts}`);
  }

  @TestMethod
  public async saysAtOnceThatAPageStaysWhenTheEngineRefuses(): Promise<void> {
    for (const method of ["Fetch.enable", "Fetch.disable"])
      this.guest.debugger.replies.set(method, () => Promise.reject(new Error("The target is gone.")));

    Assert.areEqual("false 0", `${await this.replaceAsync()} ${this.starts}`);
  }

  @TestMethod
  @TestData("frame", "Fetch.continueRequest")
  @TestData("main", "Fetch.fulfillRequest")
  public async goesOnWhenAnAnswerToTheEngineFails(frame: string, method: string): Promise<void> {
    this.guest.debugger.replies.set(method, () => Promise.reject(new Error("The request is gone.")));
    const replacing = this.replaceAsync();
    await yieldTurn();
    this.pause("1", frame, "empty");
    await yieldTurn();
    this.replacement.noteDocument(this.guest);

    Assert.isTrue(await replacing);
  }

  private replaceAsync(): Promise<boolean> {
    return this.replacement.replaceAsync(this.guest, () => this.isNewest, () => {
      this.starts += 1;
    });
  }

  private pause(requestId: string, frameId: string, networkId: string): boolean {
    return this.replacement.receive(this.guest, "Fetch.requestPaused", { requestId, frameId, networkId }, "main");
  }
}
