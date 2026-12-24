/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Assert, TestClass, TestMethod } from "@noldova/context.testing";

import { WebViewRefusals } from "../../src/services/web-view-refusals.js";
import { FakeClock } from "../fixtures/fake-clock.fixture.js";

@TestClass
export class WebViewRefusalsTests {
  private static readonly PAGE: string = "https://example.com";

  private readonly clock: FakeClock = new FakeClock();
  private readonly told: string[] = [];
  private readonly refusals: WebViewRefusals = new WebViewRefusals((t, signal) => this.clock.waitAsync(t, signal), (request, origin) => this.told.push(`${request} ${origin}`));

  private taken: number = 0;

  @TestMethod
  public async tellsTheFirstRefusalAtOnceAndTheOthersOfItsSecondOnceAtItsEnd(): Promise<void> {
    this.note("permission", 3);
    const first = this.take();
    await this.advanceAsync(999);
    const before = this.take();
    await this.advanceAsync(1);
    const end = this.take();
    this.note("permission");
    const held = this.take();
    await this.advanceAsync(1000);
    const next = this.take();
    await this.advanceAsync(1000);
    const quiet = `${this.take()} ${this.clock.pending}`;
    this.note("permission");

    Assert.areEqual("permission https://example.com||permission https://example.com||permission https://example.com| 0|permission https://example.com",
      [first, before, end, held, next, quiet, this.take()].join("|"));
  }

  @TestMethod
  public async tellsEachRefusalThatFollowsAnActionAtOnceAndTheHeldOneWithIt(): Promise<void> {
    this.note("newWindow", 2);
    await this.advanceAsync(400);
    this.note("newWindow", 2, 1);
    const pressed = this.take();
    await this.advanceAsync(999);
    const before = this.take();
    await this.advanceAsync(1);

    Assert.areEqual("newWindow https://example.com,newWindow https://example.com||newWindow https://example.com", [pressed, before, this.take()].join("|"));
  }

  @TestMethod
  public async startsOneSecondOnlyWhenAnActionComesAsTheLastSecondEnds(): Promise<void> {
    this.note("download", 2);
    this.clock.advance(1000);
    this.note("download", 1, 1);
    await this.advanceAsync(0);

    Assert.areEqual("download https://example.com,download https://example.com 1", `${this.take()} ${this.clock.pending}`);
  }

  @TestMethod
  public async judgesEachRequestAndOriginByItself(): Promise<void> {
    this.note("permission", 2);
    this.note("download");
    this.refusals.note("permission", "https://example.net", 0);
    const first = this.take();
    await this.advanceAsync(1000);

    Assert.areEqual("permission https://example.com,download https://example.com,permission https://example.net|permission https://example.com", `${first}|${this.take()}`);
  }

  @TestMethod
  public async raisesFewEventsHoweverManyRefusalsAPageMakes(): Promise<void> {
    for (let index = 0; index < 50; index++) {
      this.note("permission", 200);
      await this.advanceAsync(100);
    }
    const flooded = this.told.length;
    await this.advanceAsync(5000);

    Assert.areEqual("6 6 0", `${flooded} ${this.told.length} ${this.clock.pending}`);
  }

  @TestMethod
  public async dropsAHeldRefusalOnceItsPageIsGoneAndEveryWaitWhenItCloses(): Promise<void> {
    this.note("permission", 2);
    this.refusals.forgetHeld();
    await this.advanceAsync(500);
    this.note("permission");
    const renewed = this.take();
    this.refusals.forgetHeld();
    await this.advanceAsync(500);
    const gone = `${this.take()} ${this.clock.pending}`;
    this.note("permission", 2);
    const again = this.take();
    this.refusals.close();
    const waits = this.clock.pending;
    await this.advanceAsync(1000);

    Assert.areEqual("permission https://example.com| 0|permission https://example.com|0 ", [renewed, gone, again, `${waits} ${this.take()}`].join("|"));
  }

  private note(request: string, count: number = 1, actions: number = 0): void {
    for (let index = 0; index < count; index++)
      this.refusals.note(request, WebViewRefusalsTests.PAGE, actions);
  }

  private take(): string {
    const taken = this.told.slice(this.taken).join();
    this.taken = this.told.length;
    return taken;
  }

  private advanceAsync(milliseconds: number): Promise<void> {
    this.clock.advance(milliseconds);
    return new Promise(resolve => setImmediate(resolve));
  }
}
