/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";

import { EngineComponents } from "../../src/services/engine-components.js";

@TestClass
export class EngineComponentsTests {
  @TestMethod
  public findsThePartsOnlyOfAnEngineThatHasThem(): void {
    const components = { whenReady: () => Promise.resolve() };

    Assert.isTrue(EngineComponents.find({ components }) === components);
    for (const engine of [{}, { components: null }, { components: "ready" }, { components: {} }, { components: { whenReady: true } }])
      Assert.isUndefined(EngineComponents.find(engine));
  }

  @TestMethod
  public async writesOnlyAFailureAndNamesEachOfItsReasonsAsync(): Promise<void> {
    const lines: string[] = [];
    const log = (text: string): void => {
      lines.push(text);
    };
    const start = "The engine could not get the parts it loads at the start, so what needs them, such as protected content, may not work until a later start: ";

    await EngineComponents.watchAsync(undefined, log);
    await EngineComponents.watchAsync({ whenReady: () => Promise.resolve("there") }, log);
    await EngineComponents.watchAsync({ whenReady: () => Promise.reject(Object.assign(new Error("Failed"), { errors: [new Error("Update check error"), "no answer"] })) }, log);
    await EngineComponents.watchAsync({ whenReady: () => Promise.reject(new Error("Refused")) }, log);
    await EngineComponents.watchAsync({ whenReady: () => { throw "none"; } }, log);

    Assert.areEqual([`${start}Error: Failed; Error: Update check error; no answer`, `${start}Error: Refused`, `${start}none`].join("|"), lines.join("|"));
  }

  @TestMethod
  public async writesOneLineWithEveryReasonItCanReadAsync(): Promise<void> {
    const lines: string[] = [];
    const log = (text: string): void => {
      lines.push(text);
    };
    const start = "The engine could not get the parts it loads at the start, so what needs them, such as protected content, may not work until a later start: ";
    const unreadable: unknown = Object.create(null);
    const broken = Object.defineProperty([new Error("No connection"), null, "no answer"], 1, { get: () => { throw new Error("No item"); } });
    const closed = Object.defineProperty(new Error("Closed"), "errors", { get: () => { throw new Error("No list"); } });

    await EngineComponents.watchAsync({ whenReady: () => Promise.reject(new Error("First line\r\n  second line\n")) }, log);
    await EngineComponents.watchAsync({ whenReady: () => Promise.reject(new AggregateError([new Error("No connection"), unreadable, "no answer"], "Failed")) }, log);
    await EngineComponents.watchAsync({ whenReady: () => Promise.reject(Object.assign(new Error("Failed"), { errors: broken })) }, log);
    await EngineComponents.watchAsync({ whenReady: () => Promise.reject(closed) }, log);

    Assert.areEqual([`${start}Error: First line second line`, `${start}AggregateError: Failed; Error: No connection; a reason that can't be read; no answer`,
      `${start}Error: Failed; Error: No connection; a reason that can't be read; no answer`, `${start}Error: Closed; Error: No list`].join("|"), lines.join("|"));
  }
}
