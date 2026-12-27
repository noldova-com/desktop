/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";

import { QuitNotice } from "../../src/models/quit-notice.js";
import { QuitNoticeBox } from "../../src/services/quit-notice-box.js";
import { FakeDialogHost } from "../fixtures/fake-dialog-host.fixture.js";

@TestClass
export class QuitNoticeBoxTests {
  @TestMethod
  @TestData(false, 0, "QuitNow", '["Quit now","Cancel"] 0 1')
  @TestData(false, 1, "Cancel", '["Quit now","Cancel"] 0 1')
  @TestData(true, 0, "Cancel", '["Cancel","Quit now"] 0 0')
  @TestData(true, 1, "QuitNow", '["Cancel","Quit now"] 0 0')
  @TestData(true, 9, "Cancel", '["Cancel","Quit now"] 0 0')
  public async makesCancelTheDefaultOnlyWhenTextIsLost(losesText: boolean, response: number, expected: string, buttons: string): Promise<void> {
    const dialog = new FakeDialogHost([response]);
    const { signal } = new AbortController();

    const choice = await new QuitNoticeBox(dialog).askAsync(null, new QuitNotice("Busy", ["One.", "Two."], "Quit now", losesText), signal);

    const [box] = dialog.boxes;
    Assert.areEqual(expected, choice);
    Assert.areEqual(`null warning Busy | One.\n\nTwo. | ${buttons} true`,
      `${box?.windowId} ${box?.options.type} ${box?.options.message} | ${box?.options.detail} | ${JSON.stringify(box?.options.buttons)} ${box?.options.defaultId} ${box?.options.cancelId} ${box?.options.noLink}`);
    Assert.isTrue(box?.options.signal === signal);
  }
}
