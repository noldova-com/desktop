/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Assert, TestClass, TestMethod } from "@noldova/context.testing";

import { ClosingNotice } from "../../../src/services/client/closing-notice.js";
import { ClientListenerFixture } from "../../fixtures/client-listener.fixture.js";

@TestClass
export class ClosingNoticeTests {
  @TestMethod
  public tellsOnceThatAnotherRuntimeIsClosingOnlyAfterItsDelayAndWhenItIsGone(): void {
    const told: string[] = [];
    let now = 0;
    const notice = new ClosingNotice(15_000, Object.assign(new ClientListenerFixture(), { onClosing: (isClosing: boolean) => told.push(`${String(isClosing)} ${now}`) }));

    for (const [at, isOwned, isOther] of [[0, true, true], [14_999, true, true], [15_000, true, true], [16_000, true, true], [17_000, false, true], [18_000, true, true], [32_999, true, true], [33_000, true, true]] as const) {
      now = at;
      notice.update(at, isOwned, isOther);
    }

    Assert.areEqual("true 15000,false 17000,true 33000", told.join());
  }

  @TestMethod
  public countsFromWhenTheDirectoryWasFirstOwnedAndStaysQuietAboutARuntimeThatIsStarting(): void {
    const told: string[] = [];
    let now = 0;
    const notice = new ClosingNotice(15_000, Object.assign(new ClientListenerFixture(), { onClosing: (isClosing: boolean) => told.push(`${String(isClosing)} ${now}`) }));

    for (const [at, isOther] of [[0, false], [16_000, false], [16_001, true], [17_000, false]] as const) {
      now = at;
      notice.update(at, true, isOther);
    }
    new ClosingNotice(0, new ClientListenerFixture()).update(0, true, true);

    Assert.areEqual("true 16001,false 17000", told.join());
  }
}
