/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";

import { GraphicsStarts } from "../../src/services/graphics-starts.js";
import { FakeApplicationHost } from "../fixtures/fake-application-host.fixture.js";

@TestClass
export class GraphicsStartsTests {
  private static readonly LIFTED: string = "appendSwitch disable-gpu-process-crash-limit";
  private static readonly RESTORED: string = "removeSwitch disable-gpu-process-crash-limit";

  private readonly app: FakeApplicationHost = new FakeApplicationHost(true, false);
  private readonly waits: PromiseWithResolvers<void>[] = [];
  private readonly milliseconds: number[] = [];
  private readonly starts: GraphicsStarts = new GraphicsStarts(this.app.commandLine, t => this.waitAsync(t), () => void this.app.calls.push("give up"));

  @TestMethod
  public liftsChromiumsLimitAtTheFirstFailedStartAndGivesUpOnceAtTheThird(): void {
    this.fail(1);
    const first = this.app.calls.join();
    this.fail(1);
    const second = this.app.calls.join();
    this.fail(3);

    Assert.areEqual(GraphicsStartsTests.LIFTED, first);
    Assert.areEqual(GraphicsStartsTests.LIFTED, second);
    Assert.areEqual(`${GraphicsStartsTests.LIFTED},give up`, this.app.calls.join());
  }

  @TestMethod
  public async putsTheLimitBackAndCountsAnewWhenAStartWorksAgainWithinASecond(): Promise<void> {
    this.fail(2);
    await this.elapseAsync(0);
    this.fail(2);

    Assert.areEqual([GraphicsStartsTests.LIFTED, GraphicsStartsTests.RESTORED, GraphicsStartsTests.LIFTED].join(), this.app.calls.join());
    Assert.areEqual("1000,1000", this.milliseconds.join());
  }

  @TestMethod
  public async leavesTheLimitLiftedOnceItGaveUp(): Promise<void> {
    this.fail(3);
    await this.elapseAsync(0);

    Assert.areEqual(`${GraphicsStartsTests.LIFTED},give up`, this.app.calls.join());
  }

  @TestMethod
  public leavesACrashAndAnotherProcessToChromium(): void {
    for (let count = 0; count < 3; count += 1) {
      this.starts.note({ type: "GPU", reason: "crashed" });
      this.starts.note({ type: "Utility", reason: "launch-failed" });
    }

    Assert.areEqual(0, this.app.calls.length);
  }

  private fail(count: number): void {
    for (let failed = 0; failed < count; failed += 1)
      this.starts.note({ type: "GPU", reason: "launch-failed" });
  }

  private waitAsync(milliseconds: number): Promise<void> {
    const wait = Promise.withResolvers<void>();
    this.milliseconds.push(milliseconds);
    this.waits.push(wait);
    return wait.promise;
  }

  private async elapseAsync(index: number): Promise<void> {
    this.waits[index]?.resolve();
    await Promise.resolve();
  }
}
