/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Assert, TestClass, TestMethod } from "@noldova/context.testing";

import { ObservedPreventableEvent } from "../../src/models/observed-preventable-event.js";
import { FakePreventableEvent } from "../fixtures/fake-preventable-event.fixture.js";

@TestClass
export class ObservedPreventableEventTests {
  @TestMethod
  public saysItIsPreventedOnlyOnceItsHandlerPreventsItAndPreventsTheEventItWatches(): void {
    const watched = new FakePreventableEvent();
    const observed = new ObservedPreventableEvent(watched);
    const before = [observed.isPrevented, watched.isPrevented];

    observed.preventDefault();

    Assert.areEqual("false,false,true,true", [...before, observed.isPrevented, watched.isPrevented].join(","));
  }
}
