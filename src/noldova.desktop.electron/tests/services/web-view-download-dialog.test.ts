/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";

import { OpenWindow } from "../../src/services/open-window.js";
import { WebViewDownloadDialog } from "../../src/services/web-view-download-dialog.js";
import { FakeCloseGuard } from "../fixtures/fake-close-guard.fixture.js";
import { FakeDialogHost } from "../fixtures/fake-dialog-host.fixture.js";
import { FakeDisplayHost } from "../fixtures/fake-display-host.fixture.js";
import { FakeMainProcessLog } from "../fixtures/fake-main-process-log.fixture.js";
import { FakeMainProcessWindow } from "../fixtures/fake-main-process-window.fixture.js";

@TestClass
export class WebViewDownloadDialogTests {
  @TestMethod
  public async asksInTheDownloadsWindowWarnsBeforeReplacingAndGivesTheChosenPathOnly(): Promise<void> {
    const host = new FakeDialogHost();
    const window = new FakeMainProcessWindow({}, 3);
    const open = new OpenWindow(window, new FakeDisplayHost(), new FakeMainProcessLog(), new FakeCloseGuard(), "linux");
    const dialog = new WebViewDownloadDialog(host, () => open);

    const answers = ["first", "second", "third"].map(t => dialog.askAsync(3, t));
    host.saveDialogs[0]?.answer({ canceled: false, filePath: "/chosen/mine.pdf" });
    host.saveDialogs[1]?.answer({ canceled: true, filePath: "/chosen/mine.pdf" });
    host.saveDialogs[2]?.answer({ canceled: false, filePath: String.empty });

    Assert.areEqual(JSON.stringify(["/chosen/mine.pdf", null, null]), JSON.stringify(await Promise.all(answers)));
    Assert.areEqual(JSON.stringify(["first", "second", "third"].map(t => [3, { defaultPath: t, properties: ["showOverwriteConfirmation"] }])),
      JSON.stringify(host.saveDialogs.map(t => [t.windowId, t.options])));
    Assert.areEqual(3, window.webContents.sent.filter(t => t[0] === "desktop:fileDialogOpened").length);
  }

  @TestMethod
  public async asksNothingForAWindowThatIsGone(): Promise<void> {
    const host = new FakeDialogHost();

    const answer = await new WebViewDownloadDialog(host, () => null).askAsync(3, "report.pdf");

    Assert.areEqual("null 0", `${String(answer)} ${host.saveDialogs.length}`);
  }
}
