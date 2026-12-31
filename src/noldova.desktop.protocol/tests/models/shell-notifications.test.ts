/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Assert, TestClass, TestMethod } from "@noldova/context.testing";
import { ShellNotifications } from "@noldova/desktop.protocol";

@TestClass
export class ShellNotificationsTests {
  @TestMethod
  public namesTheShellsOwnNotificationKinds(): void {
    const names = [
      "saveFailed", "saveUnfinished", "updateReady", "support", "databaseDamaged", "databaseNotRestored", "permissionNotSaved", "settingNotSaved", "otherTerminals",
      "olderTerminals", "terminalsUnavailable"
    ];

    Assert.areEqual(names.map(t => `desktop.${t}`).join(","), ShellNotifications.all.map(t => t.text).join(","));
    Assert.isTrue(ShellNotifications.all.every(t => t.isShell));
  }
}
