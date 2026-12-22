/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import type { JsonValue } from "@noldova/context.json";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";
import { TrashAnswered, TrashFailureKind } from "@noldova/desktop.protocol";

import { MethodFailureException } from "../../../src/exceptions/method-failure.exception.js";
import { EventChannel } from "../../../src/models/event-channel.js";
import { RequestContext } from "../../../src/models/request-context.js";
import { TrashAnsweredMethod } from "../../../src/services/trash/trash-answered-method.js";
import { TrashCenter } from "../../../src/services/trash/trash-center.js";

@TestClass
export class TrashCenterTests {
  private static readonly MAIN: number = 7;
  private static readonly NEEDS_APP: string = "Unavailable: Open Noldova Desktop Sample to move files to the trash: only its main process reaches the system's trash.";
  private static readonly NOT_ANSWERED: string = "Unavailable: Noldova Desktop Sample closed before it said whether the item was moved to the trash.";

  private readonly published: JsonValue[] = [];

  @TestMethod
  public async asksOnlyTheMainProcessAndTakesTheAnswerOnlyFromItsConnection(): Promise<void> {
    const center = this.createCenter();
    const method = new TrashAnsweredMethod(center);
    let isSettled = false;

    const move = center.moveAsync("/data/notes", "draft.txt").finally(() => {
      isSettled = true;
    });
    const ignored = await method.handleAsync(TrashCenterTests.context(TrashCenterTests.MAIN + 1, new TrashAnswered(1)));
    await method.handleAsync(TrashCenterTests.context(TrashCenterTests.MAIN, new TrashAnswered(9)));
    const isSettledByAnother = isSettled;
    const answer = await method.handleAsync(TrashCenterTests.context(TrashCenterTests.MAIN, new TrashAnswered(1)));
    await move;

    Assert.areEqual(JSON.stringify([[{ call: 1, folder: "/data/notes", name: "draft.txt" }, TrashCenterTests.MAIN, null]]), JSON.stringify(this.published));
    Assert.isNull(ignored);
    Assert.isNull(answer);
    Assert.isFalse(isSettledByAnother);
    Assert.isTrue(isSettled);
  }

  @TestMethod
  public async givesEachCallItsOwnAnswerInAnyOrder(): Promise<void> {
    const center = this.createCenter();

    const moves = [center.moveAsync("/data", "a"), center.moveAsync("/data", "b"), center.moveAsync("/data", "c"), center.moveAsync("/data", "d")]
      .map(t => TrashCenterTests.outcomeAsync(t));
    center.answer(TrashCenterTests.MAIN, new TrashAnswered(4, TrashFailureKind.Refused));
    center.answer(TrashCenterTests.MAIN, new TrashAnswered(3, TrashFailureKind.Unsafe));
    center.answer(TrashCenterTests.MAIN, new TrashAnswered(2, TrashFailureKind.Missing));
    center.answer(TrashCenterTests.MAIN, new TrashAnswered(1));

    Assert.areEqual([
      "moved",
      "NotFound: The item is no longer there, so nothing was moved to the trash.",
      "InvalidParams: The item's folder changed or can't be used, so nothing was moved to the trash.",
      "Unavailable: The system did not move the item to its trash, and nothing was deleted instead."
    ].join("\n"), (await Promise.all(moves)).join("\n"));
  }

  @TestMethod
  public async failsWithoutAMainProcessAndWhenItGoesOrAnotherComesWhileACallWaits(): Promise<void> {
    const center = this.createCenter(null);

    const before = await TrashCenterTests.outcomeAsync(center.moveAsync("/data", "a"));
    center.check(TrashCenterTests.MAIN);
    const waiting = TrashCenterTests.outcomeAsync(center.moveAsync("/data", "b"));
    center.check(TrashCenterTests.MAIN);
    const sent = this.published.length;
    center.check(null);
    const gone = await waiting;
    const after = await TrashCenterTests.outcomeAsync(center.moveAsync("/data", "c"));
    center.check(TrashCenterTests.MAIN);
    const replaced = TrashCenterTests.outcomeAsync(center.moveAsync("/data", "d"));
    center.check(TrashCenterTests.MAIN + 1);
    center.answer(TrashCenterTests.MAIN, new TrashAnswered(2));

    Assert.areEqual([TrashCenterTests.NEEDS_APP, TrashCenterTests.NOT_ANSWERED, TrashCenterTests.NEEDS_APP, TrashCenterTests.NOT_ANSWERED].join("\n"),
      [before, gone, after, await replaced].join("\n"));
    Assert.areEqual("1,2", [sent, this.published.length].join(","));
  }

  @TestMethod
  public async failsWithNoChannelAndRefusesAPayloadThatIsNoAnswer(): Promise<void> {
    const center = new TrashCenter();
    center.check(TrashCenterTests.MAIN);

    Assert.areEqual(TrashCenterTests.NEEDS_APP, await TrashCenterTests.outcomeAsync(center.moveAsync("/data", "a")));
    await Assert.throwsAsync(async () => new TrashAnsweredMethod(center).handleAsync(new RequestContext("main", { call: 0 }, new AbortController().signal, TrashCenterTests.MAIN)), Error);
  }

  private createCenter(connection: number | null = TrashCenterTests.MAIN): TrashCenter {
    const center = new TrashCenter(new EventChannel((payload, target, window) => this.published.push([payload, target ?? null, window ?? null]), () => undefined));
    center.check(connection);
    return center;
  }

  private static outcomeAsync(move: Promise<void>): Promise<string> {
    return move.then(() => "moved", (error: unknown) => error instanceof MethodFailureException ? `${error.failure.code}: ${error.failure.message}` : String(error));
  }

  private static context(connection: number, answered: TrashAnswered): RequestContext {
    return new RequestContext("main", answered.toJson(), new AbortController().signal, connection);
  }
}
