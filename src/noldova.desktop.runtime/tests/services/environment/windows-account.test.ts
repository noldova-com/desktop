/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Assert, TestClass, TestMethod } from "@noldova/context.testing";
import { SystemRootMissingException, UserIdentityUnreadableException, WindowsAccount } from "@noldova/desktop.runtime";

import { SystemCommandFixture } from "../../fixtures/system-command.fixture.js";

@TestClass
export class WindowsAccountTests {
  @TestMethod
  public async readsTheAccountsIdentifierWithTheSystemsOwnTool(): Promise<void> {
    const command = new SystemCommandFixture(["\"main process\\person\",\"S-1-5-21-1-2-3-1001\"\r\n"]);

    Assert.areEqual("S-1-5-21-1-2-3-1001", await new WindowsAccount(command, { SYSTEMROOT: "C:\\Windows" }).readIdentifierAsync());
    Assert.areEqual("C:\\Windows\\System32\\whoami.exe /user /fo csv /nh", command.calls.map(t => t.join(" ")).join());
  }

  @TestMethod
  public async failsWithoutTheSystemsFolderOrAnIdentifier(): Promise<void> {
    await Assert.throwsAsync(() => new WindowsAccount(new SystemCommandFixture([]), {}).readIdentifierAsync(), SystemRootMissingException);
    await Assert.throwsAsync(() => new WindowsAccount(new SystemCommandFixture(["person"]), { SystemRoot: "C:\\Windows" }).readIdentifierAsync(), UserIdentityUnreadableException);
  }
}
