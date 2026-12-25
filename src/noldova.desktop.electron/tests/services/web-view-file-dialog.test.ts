/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { mkdir, rm, writeFile } from "node:fs/promises";
import { basename, join } from "node:path";

import "@noldova/context.core";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";
import { FolderCreation } from "@noldova/desktop.runtime";

import { WebViewFileRequest } from "../../src/models/web-view-file-request.js";
import { OpenWindow } from "../../src/services/open-window.js";
import { PageFolderReader } from "../../src/services/page-folder.reader.js";
import { WebViewFileDialog } from "../../src/services/web-view-file-dialog.js";
import { Condition } from "../fixtures/condition.fixture.js";
import { FakeCloseGuard } from "../fixtures/fake-close-guard.fixture.js";
import { FakeDialogHost } from "../fixtures/fake-dialog-host.fixture.js";
import { FakeDisplayHost } from "../fixtures/fake-display-host.fixture.js";
import { FakeMainProcessLog } from "../fixtures/fake-main-process-log.fixture.js";
import { FakeMainProcessWindow } from "../fixtures/fake-main-process-window.fixture.js";
import { FakeWindowSession } from "../fixtures/fake-window-session.fixture.js";

@TestClass
export class WebViewFileDialogTests {
  @TestMethod
  public async asksForOneFileOrSeveralOfTheKindsThePageNames(): Promise<void> {
    const host = new FakeDialogHost();
    const dialog = WebViewFileDialogTests.create(host);

    const answers = [new WebViewFileRequest(".txt", false, false, "a"), new WebViewFileRequest("", true, false, "a"), new WebViewFileRequest("", false, false, "a")].map(t => dialog.askAsync(3, t));
    host.openDialogs[0]?.answer({ canceled: false, filePaths: ["/chosen/one.txt"] });
    host.openDialogs[1]?.answer({ canceled: false, filePaths: ["/chosen/one.txt", "/chosen/two.txt"] });
    host.openDialogs[2]?.answer({ canceled: true, filePaths: ["/chosen/one.txt"] });

    Assert.areEqual(JSON.stringify([["/chosen/one.txt"], ["/chosen/one.txt", "/chosen/two.txt"], []]), JSON.stringify(await Promise.all(answers)));
    Assert.areEqual(JSON.stringify([
      { properties: ["openFile"], filters: [{ name: "Files this page accepts", extensions: ["txt"] }, { name: "All files", extensions: ["*"] }] },
      { properties: ["openFile", "multiSelections"] },
      { properties: ["openFile"] }
    ]), JSON.stringify(host.openDialogs.map(t => t.options)));
    Assert.areEqual("8,8,8", host.openDialogs.map(t => t.windowId).join(","));
  }

  @TestMethod
  public async givesAFolderOnlyAfterAYesAndSaysWhyItGivesNone(): Promise<void> {
    const folder = await FolderCreation.createTemporaryAsync("page-folder-");
    try {
      const host = new FakeDialogHost([0, 0, 1]);
      const dialog = WebViewFileDialogTests.create(host);
      const chooseAsync = async (canceled: boolean, filePaths: string[]): Promise<string> => {
        const count = host.openDialogs.length;
        const answer = dialog.askAsync(3, new WebViewFileRequest("", false, true, "example.com"));
        await Condition.waitAsync(() => host.openDialogs.length > count);
        host.openDialogs[count]?.answer({ canceled, filePaths });
        return (await answer).join(",");
      };

      Assert.areEqual(String.empty, await chooseAsync(false, [folder]));
      await writeFile(join(folder, "one.txt"), "one");
      Assert.areEqual(folder, await chooseAsync(false, [folder]));
      await mkdir(join(folder, "inner"));
      await writeFile(join(folder, "inner", "two.txt"), "two");
      Assert.areEqual(String.empty, await chooseAsync(false, [folder]));
      Assert.areEqual(String.empty, await chooseAsync(true, [folder]));
      Assert.areEqual(String.empty, await chooseAsync(false, []));

      const name = basename(folder);
      const question = { type: "warning", message: `Upload all files in “${name}” to example.com?` };
      const choices = { buttons: ["Upload", "Cancel"], defaultId: 1, cancelId: 1, noLink: true };
      Assert.areEqual(JSON.stringify([
        { type: "warning", message: `“${name}” can’t be uploaded`, detail: "It has no files.", buttons: ["OK"], defaultId: 0, cancelId: 0, noLink: true },
        { ...question, detail: "The page gets 1 file with its name.", ...choices },
        { ...question, detail: "The page gets 2 files with their names. Files in the folders inside are included.", ...choices }
      ]), JSON.stringify(host.boxes.map(t => t.options)));
      Assert.areEqual("8,8,8", host.boxes.map(t => t.windowId).join(","));
      Assert.isTrue(host.openDialogs.every(t => t.windowId === 8));
    }
    finally {
      await rm(folder, { recursive: true, force: true });
    }
  }

  @TestMethod
  public async asksNothingForAWindowThatIsGoneOrThatAsksAlready(): Promise<void> {
    const host = new FakeDialogHost();
    const request = new WebViewFileRequest("", false, false, "a");
    const gone = new WebViewFileDialog(host, () => null, (_, askAsync) => askAsync(), new PageFolderReader(() => undefined));

    Assert.areEqual("0 0 0", `${(await gone.askAsync(3, request)).length} ${(await WebViewFileDialogTests.create(host, () => Promise.resolve(null)).askAsync(3, request)).length} ${host.openDialogs.length}`);
  }

  private static create(host: FakeDialogHost, askOnceAsync: (open: OpenWindow, askAsync: () => Promise<readonly string[]>) => Promise<readonly string[] | null> = (_, askAsync) => askAsync()): WebViewFileDialog {
    const open = new OpenWindow(new FakeMainProcessWindow({}, 3, new FakeWindowSession(), 8), new FakeDisplayHost(), new FakeMainProcessLog(), new FakeCloseGuard(), "linux");
    return new WebViewFileDialog(host, () => open, askOnceAsync, new PageFolderReader(() => undefined));
  }
}
