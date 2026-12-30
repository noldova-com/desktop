/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";
import { WebViewToolsDock } from "@noldova/desktop.protocol";

import { WindowState } from "../../src/models/window-state.js";
import { DeveloperToolsPlaceStore } from "../../src/services/developer-tools-place-store.js";
import { FakeDeviceFileStore } from "../fixtures/fake-device-file-store.fixture.js";

@TestClass
export class DeveloperToolsPlaceStoreTests {
  private readonly file: FakeDeviceFileStore = new FakeDeviceFileStore();
  private readonly logs: string[] = [];
  private readonly store: DeveloperToolsPlaceStore = new DeveloperToolsPlaceStore(this.file, t => this.logs.push(t));

  @TestMethod
  public async readsTheFileOnceAndKeepsAChange(): Promise<void> {
    await this.store.readAsync();
    await this.store.changeAsync(t => t.withDock(WebViewToolsDock.Right));
    const place = await this.store.readAsync();
    const later = await new DeveloperToolsPlaceStore(this.file, t => this.logs.push(t)).readAsync();

    Assert.areEqual("Right Right 2 1 0", `${place.dock} ${later.dock} ${this.file.reads} ${this.file.writes.length} ${this.logs.length}`);
  }

  @TestMethod
  public async keepsEveryOneOfTheChangesMadeAtOnce(): Promise<void> {
    await this.store.readAsync();

    await Promise.all([
      this.store.changeAsync(t => t.withDock(WebViewToolsDock.Right)),
      this.store.changeAsync(t => t.withWindow(new WindowState(5, 6, 700, 500, false))),
      this.store.changeAsync(t => t.withShare(WebViewToolsDock.Bottom, 0.25))
    ]);

    const [last] = this.file.writes.slice(-1);
    Assert.areEqual("Right 5 0.25", `${last?.["dock"]} ${last?.["x"]} ${last?.["bottomShare"]}`);
  }

  @TestMethod
  public async keepsEveryChangeMadeWhileTheFileIsRead(): Promise<void> {
    const read = Promise.withResolvers<null>();
    this.file.heldReads.push(read.promise, read.promise);
    const changes = [this.store.changeAsync(t => t.withDock(WebViewToolsDock.Left)), this.store.changeAsync(t => t.withShare(WebViewToolsDock.Left, 0.3))];
    read.resolve(null);

    await Promise.all(changes);

    const place = await this.store.readAsync();
    Assert.areEqual("Left 0.3", `${place.dock} ${place.sideShare}`);
  }

  @TestMethod
  public async logsAFileItCantReadAndTakesTheUsualPlace(): Promise<void> {
    this.file.readFailure = new Error("no access");

    const place = await this.store.readAsync();

    Assert.areEqual("Bottom 1 true", `${place.dock} ${this.logs.length} ${this.logs[0]?.endsWith("Error: no access")}`);
  }

  @TestMethod
  public async keepsAChangeForThisRunWhenTheFileCantBeWritten(): Promise<void> {
    this.file.writeFailure = new Error("no space");

    await this.store.changeAsync(t => t.withDock(WebViewToolsDock.Window));

    Assert.areEqual("Window 1 true", `${(await this.store.readAsync()).dock} ${this.logs.length} ${this.logs[0]?.endsWith("Error: no space")}`);
  }
}
