/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { renameSync, rmSync, rmdirSync } from "node:fs";
import { link, open, rm, rmdir, stat, statfs } from "node:fs/promises";

import "@noldova/context.core";
import { type JsonObject, JsonReader } from "@noldova/context.json";
import type { IWebViewDownloadItem } from "@noldova/desktop.electron";
import { type WebViewDownloadAction, WebViewDownloads, WebViewDownloadState, type WebViewEvent } from "@noldova/desktop.protocol";

import { WebViewDownloadVerdict } from "../../src/enums/web-view-download-verdict.js";
import type { IWebViewDownloadFiles } from "../../src/interfaces/i-web-view-download-files.js";
import { OpenWindow } from "../../src/services/open-window.js";
import { ShellOpener } from "../../src/services/shell-opener.js";
import { WebViewDownloadMark } from "../../src/services/web-view-download-mark.js";
import { WebViewDownloadRegistry } from "../../src/services/web-view-download-registry.js";
import { Condition } from "./condition.fixture.js";
import { FakeCloseGuard } from "./fake-close-guard.fixture.js";
import { FakeDisplayHost } from "./fake-display-host.fixture.js";
import { FakeMainProcessEnvironment } from "./fake-main-process-environment.fixture.js";
import { FakeMainProcessLog } from "./fake-main-process-log.fixture.js";
import { FakeMainProcessWindow } from "./fake-main-process-window.fixture.js";
import { FakeShellHost } from "./fake-shell-host.fixture.js";
import { FakeWebViewEngineFolder } from "./fake-web-view-engine-folder.fixture.js";

export class WebViewDownloadsFixture {
  private static readonly WINDOW: number = 1;
  private static readonly MODULE: string = "browser";

  public readonly registry: WebViewDownloadRegistry;
  public readonly engineFolder: FakeWebViewEngineFolder;
  public readonly shell: FakeShellHost = new FakeShellHost();
  public readonly logged: string[] = [];
  public readonly reports: string[] = [];
  public readonly running: string[] = [];
  public readonly asked: string[] = [];
  public isFolderUnread: boolean = false;
  public waitAsync: (milliseconds: number) => Promise<void> = () => Promise.resolve();
  public choice: PromiseWithResolvers<string | null> = Promise.withResolvers();

  public constructor(folder: string, files: Partial<IWebViewDownloadFiles> = {}) {
    this.engineFolder = new FakeWebViewEngineFolder(() => this.readFolder(folder));
    const environment = new FakeMainProcessEnvironment("linux");
    const opener = new ShellOpener(this.shell, process.platform, environment.files, "logs", "backups", "licenses", () => undefined);
    const window = new OpenWindow(new FakeMainProcessWindow({}, WebViewDownloadsFixture.WINDOW), new FakeDisplayHost(), new FakeMainProcessLog(), new FakeCloseGuard(), "linux");
    this.registry = new WebViewDownloadRegistry(opener, new WebViewDownloadMark(environment, environment.programs, () => undefined),
      { link, open, renameSync, rm, rmSync, rmdir, rmdirSync, stat, statfs, waitSync: () => undefined, ...files }, () => window, this.engineFolder, () => 0,
      t => this.waitAsync(t), (_windowId, path) => {
        this.asked.push(path);
        return this.choice.promise;
      }, (_windowId, event) => this.noteReport(event), event => this.running.push(`${event.view}:${String(event.details["running"])}`), t => this.logged.push(t));
  }

  public start(item: IWebViewDownloadItem, downloads: WebViewDownloads = WebViewDownloads.ToDownloads, isWaiting: boolean = false, view: string = "1"): boolean {
    return this.registry.start(WebViewDownloadsFixture.WINDOW, WebViewDownloadsFixture.MODULE, view, item, downloads, isWaiting ? WebViewDownloadVerdict.Wait : WebViewDownloadVerdict.Start);
  }

  public actAsync(id: string, action: WebViewDownloadAction): Promise<boolean> {
    return this.registry.actAsync(WebViewDownloadsFixture.WINDOW, WebViewDownloadsFixture.MODULE, id, action);
  }

  public list(): readonly JsonObject[] {
    return this.registry.list(WebViewDownloadsFixture.WINDOW, WebViewDownloadsFixture.MODULE);
  }

  public find(id: string): JsonObject {
    return this.list().find(t => t["id"] === id) ?? {};
  }

  public async settledAsync(id: string): Promise<JsonObject> {
    await Condition.waitAsync(() => ![WebViewDownloadState.Waiting, WebViewDownloadState.Progressing].some(t => t === this.find(id)["state"]));
    return this.find(id);
  }

  private readFolder(folder: string): string {
    if (this.isFolderUnread)
      throw new Error("no folder");
    return folder;
  }

  private noteReport(event: WebViewEvent): void {
    const download = JsonReader.fromValue(event.details).readObject("download");
    this.reports.push(`${download.readString("id")}:${download.readString("state")}`);
  }
}
