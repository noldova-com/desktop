/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";

import { FileOriginStorage } from "../../src/services/file-origin-storage.js";
import { FailingLoadWindow } from "../fixtures/failing-load-window.fixture.js";
import { FakeElectron } from "../fixtures/fake-electron.fixture.js";

@TestClass
export class FileOriginStorageTests {
  private static readonly ADDRESS: string = "file:///app/services/file-origin-storage.js";

  @TestMethod
  public async readsTheFileOriginsKeysInAHiddenSandboxedPageAtItsAddressAndClosesIt(): Promise<void> {
    const electron = new FakeElectron();
    const storage = new FileOriginStorage(t => FileOriginStorageTests.created(electron, t, "[[\"git.recentRepositories\",\"[\\\"/a\\\"]\"],[\"theme\",\"dark\"]]"), FileOriginStorageTests.ADDRESS, () => undefined);

    const entries = await storage.readAsync();

    const window = electron.windows[0];
    Assert.isDefined(window);
    Assert.areEqual(JSON.stringify([{ key: "git.recentRepositories", value: "[\"/a\"]" }, { key: "theme", value: "dark" }]), JSON.stringify(entries));
    Assert.areEqual(JSON.stringify({ show: false, webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false, webSecurity: true } }), JSON.stringify(window.options));
    Assert.areEqual(FileOriginStorageTests.ADDRESS, window.loadedUrl);
    Assert.areEqual(JSON.stringify([
      "JSON.stringify(Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i)).map(t => [t, localStorage.getItem(t)]))"
    ]), JSON.stringify(window.webContents.ran));
    Assert.isTrue(window.calls.includes("close"));
  }

  @TestMethod
  public async readsOnceForTheWindowsThatAskTogetherAndAgainForALaterAsk(): Promise<void> {
    const electron = new FakeElectron();
    const storage = new FileOriginStorage(t => FileOriginStorageTests.created(electron, t, "[]"), FileOriginStorageTests.ADDRESS, () => undefined);

    const [first, second] = await Promise.all([storage.readAsync(), storage.readAsync()]);
    const together = electron.windows.length;
    const third = await storage.readAsync();

    Assert.areEqual(JSON.stringify([[], [], [], 1, 2]), JSON.stringify([first, second, third, together, electron.windows.length]));
  }

  @TestMethod
  public async leavesOutWhatIsNotAKeyAndItsText(): Promise<void> {
    const electron = new FakeElectron();
    const storage = new FileOriginStorage(t => FileOriginStorageTests.created(electron, t, "[[\"kept\",\"1\"],[\"short\"],[\"number\",2],[3,\"key\"],\"text\",[\"long\",\"1\",\"2\"]]"), FileOriginStorageTests.ADDRESS, () => undefined);

    Assert.areEqual(JSON.stringify([{ key: "kept", value: "1" }]), JSON.stringify(await storage.readAsync()));
  }

  @TestMethod
  public async answersNothingAndLogsWhyWhenThePageDoesNotLoadAndStillClosesIt(): Promise<void> {
    const logged: string[] = [];
    const windows: FailingLoadWindow[] = [];
    const storage = new FileOriginStorage(t => {
      const window = new FailingLoadWindow(t, 1);
      windows.push(window);
      return window;
    }, FileOriginStorageTests.ADDRESS, t => logged.push(t));

    const entries = await storage.readAsync();

    Assert.isNull(entries);
    Assert.areEqual(JSON.stringify([`The window's localStorage under file:// couldn't be read, so its keys stay there for the next start: Error: ${FailingLoadWindow.message}`]), JSON.stringify(logged));
    Assert.areEqual(JSON.stringify([[], true]), JSON.stringify([windows[0]?.webContents.ran, windows[0]?.calls.includes("close")]));
  }

  @TestMethod
  public async answersNothingAndLogsWhyWhenThePageAnswersWithSomethingOtherThanAList(): Promise<void> {
    const logged: string[] = [];
    const electron = new FakeElectron();
    const storage = new FileOriginStorage(t => FileOriginStorageTests.created(electron, t, "{\"key\":\"value\"}"), FileOriginStorageTests.ADDRESS, t => logged.push(t));

    Assert.isNull(await storage.readAsync());
    Assert.areEqual(JSON.stringify(["The window's localStorage under file:// couldn't be read, so its keys stay there for the next start: TypeError: The window session's file:// localStorage didn't read as a list."]), JSON.stringify(logged));
  }

  @TestMethod
  public async answersNothingWhenThePageAnswersWithNoText(): Promise<void> {
    const logged: string[] = [];
    const electron = new FakeElectron();
    const storage = new FileOriginStorage(t => FileOriginStorageTests.created(electron, t, null), FileOriginStorageTests.ADDRESS, t => logged.push(t));

    Assert.isNull(await storage.readAsync());
    Assert.areEqual(1, logged.length);
  }

  @TestMethod
  public async answersNothingAndLogsWhyWhenItsHiddenPageCannotBeOpened(): Promise<void> {
    const logged: string[] = [];
    const storage = new FileOriginStorage(() => {
      throw new Error("No window");
    }, FileOriginStorageTests.ADDRESS, t => logged.push(t));

    Assert.isNull(await storage.readAsync());
    Assert.areEqual(JSON.stringify(["The window's localStorage under file:// couldn't be read, so its keys stay there for the next start: Error: No window"]), JSON.stringify(logged));
  }

  @TestMethod
  public async answersTheKeysWithoutClosingAgainAHiddenPageAlreadyGone(): Promise<void> {
    const electron = new FakeElectron();
    const storage = new FileOriginStorage(t => {
      const window = FileOriginStorageTests.created(electron, t, "[[\"kept\",\"1\"]]");
      window.webContents.script = () => {
        window.destroy();
        return Promise.resolve("[[\"kept\",\"1\"]]");
      };
      return window;
    }, FileOriginStorageTests.ADDRESS, () => undefined);

    const entries = await storage.readAsync();

    Assert.areEqual(JSON.stringify([[{ key: "kept", value: "1" }], false]), JSON.stringify([entries, electron.windows[0]?.calls.includes("close")]));
  }

  private static created(electron: FakeElectron, options: Parameters<FakeElectron["createWindow"]>[0], answer: unknown): ReturnType<FakeElectron["createWindow"]> {
    const window = electron.createWindow(options);
    window.webContents.script = () => Promise.resolve(answer);
    return window;
  }
}
