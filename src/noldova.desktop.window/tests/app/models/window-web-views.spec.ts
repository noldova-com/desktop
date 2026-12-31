/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { QualifiedName, WebViewDownload, WebViewDownloads, WebViewDownloadState, WebViewPane, WebViewPermission, WebViewPermissionSetting, WebViewSiteApp, WebViewSitePermission } from "@noldova/desktop.protocol";

import { WebViewClosedException } from "../../../src/app/exceptions/web-view-closed.exception";
import type { IOwnedWebView } from "../../../src/app/interfaces/i-owned-web-view";
import type { IWebViewHandle } from "../../../src/app/interfaces/i-web-view-handle";
import type { IWindowWebViews } from "../../../src/app/interfaces/i-window-web-views";
import { WindowWebViews } from "../../../src/app/models/window-web-views";
import { FakeWindowWebViews } from "../../../src/testing/models/fake-window-web-views";
import { FakeWebViewHandle } from "../../fixtures/fake-web-view-handle.fixture";
import { WebViewHandleFixture } from "../../fixtures/web-view-handle.fixture";
import { WindowPartContextHostFixture } from "../../fixtures/window-part-context-host.fixture";

describe("WindowWebViews", () => {
  const list = new WebViewPane(QualifiedName.parse("notes.list"));
  let opened: WebViewHandleFixture[];
  let opens: string[];
  let host: WindowPartContextHostFixture;

  function views(): WindowWebViews {
    return new WindowWebViews("notes", host, (pane, profileKey, name, downloads, history, allowsDeveloperTools) => {
      opens.push(`${pane.name.text} ${profileKey} ${name} ${Object.values(downloads.toJson()).join("/")} ${Object.values(history.toJson()).join("/")}${allowsDeveloperTools ? " with developer tools" : String.empty}`);
      const handle = new WebViewHandleFixture(`view-${opened.length + 1}`, pane, profileKey);
      opened.push(handle);
      return Promise.resolve(handle);
    });
  }

  function download(id: string): WebViewDownload {
    return new WebViewDownload(id, "1", "https://example.com/report.pdf", "report.pdf", "/downloads/report.pdf", "application/pdf", 1024, 2048, true,
      WebViewDownloadState.Progressing);
  }

  beforeEach(() => {
    opened = [];
    opens = [];
    host = new WindowPartContextHostFixture();
  });

  it("opens a web view in the pane with the profile, the name the module gives its pages or none, and its choice for downloads or their refusal, what it does with the history or nothing, and developer tools only when asked for, and hands it back", async () => {
    const webViews = views();
    const handle: IWebViewHandle = await webViews.openAsync(list, "workspace-1");
    await webViews.openAsync(list, "workspace-2", { name: "Notes' browser", downloads: WebViewDownloads.Ask, downloadsWait: true, downloadsNeedPermit: true, sessionKey: "tab-1", keepsFormText: true, historyOf: "7", startsFresh: true, keepsClosedHistory: true });
    await webViews.openAsync(list, "workspace-3", {});
    await webViews.openAsync(list, "workspace-4", { developerTools: true });

    expect(opens).toEqual(["notes.list workspace-1 null Refuse/false/false /false//false/false", "notes.list workspace-2 Notes' browser Ask/true/true tab-1/true/7/true/true",
      "notes.list workspace-3 null Refuse/false/false /false//false/false", "notes.list workspace-4 null Refuse/false/false /false//false/false with developer tools"]);
    expect(handle).toBe(opened[0]);
  });

  it("lets go of every web view it opened that is still open when withdrawn, keeping its session, and of none twice", async () => {
    const webViews = views();
    await webViews.openAsync(list, "workspace-1");
    await webViews.openAsync(list, "workspace-2");
    opened[0]?.close();

    webViews.withdraw();

    expect(opened.map(t => t.calls)).toEqual([["close"], ["withdraw"]]);
  });

  it("forgets web views closed since, so a later withdrawal closes only the open ones", async () => {
    const webViews = views();
    await webViews.openAsync(list, "workspace-1");
    opened[0]?.close();
    await webViews.openAsync(list, "workspace-2");

    webViews.withdraw();

    expect(opened.map(t => t.calls)).toEqual([["close"], ["withdraw"]]);
  });

  it("lets go of a web view that finishes opening after the withdrawal and refuses it", async () => {
    let finish: (handle: IOwnedWebView) => void = () => undefined;
    const late = new WebViewHandleFixture("view-late", list, "workspace-1");
    const webViews = new WindowWebViews("notes", host, () => new Promise(resolve => {
      finish = resolve;
    }));

    const opening = webViews.openAsync(list, "workspace-1");
    webViews.withdraw();
    finish(late);

    await expect(opening).rejects.toThrowError("The web view is closed.");
    await expect(opening).rejects.toBeInstanceOf(WebViewClosedException);
    expect(late.calls).toEqual(["withdraw"]);
  });

  it("lets go of and refuses a web view opened once withdrawn", async () => {
    const webViews = views();
    webViews.withdraw();

    await expect(webViews.openAsync(list, "workspace-1")).rejects.toBeInstanceOf(WebViewClosedException);
    expect(opened.map(t => t.calls)).toEqual([["withdraw"]]);
  });

  it("tells each listener of the module's downloads until its release or the withdrawal, and none added after", () => {
    const webViews = views();
    const heard: string[] = [];
    const stop = webViews.onDownload(t => heard.push(`first ${t.id}`));
    webViews.onDownload(t => heard.push(`second ${t.id}`));

    host.raiseDownload("notes", download("1"));
    host.raiseDownload("tasks", download("2"));
    stop();
    stop();
    host.raiseDownload("notes", download("3"));
    webViews.withdraw();
    webViews.onDownload(t => heard.push(`late ${t.id}`))();
    host.raiseDownload("notes", download("4"));

    expect(heard).toEqual(["first 1", "second 1", "second 3"]);
    expect(host.downloadListeners.size).toBe(0);
  });

  it("lists the module's downloads and allows, pauses, resumes, cancels, opens, shows and removes one, answering what the host did, and does none of it once withdrawn", async () => {
    const webViews = views();
    host.downloads = [download("1")];
    const listed = await webViews.downloadsAsync();
    const acts = [await webViews.allowDownloadAsync("1"), await webViews.pauseDownloadAsync("1"), await webViews.resumeDownloadAsync("1"), await webViews.cancelDownloadAsync("1"),
      await webViews.openDownloadAsync("1"), await webViews.showDownloadAsync("1"),
      await webViews.removeDownloadAsync("1")];
    host.isDownloadActed = false;
    const refused = await webViews.pauseDownloadAsync("1");
    const calls = host.calls.splice(0);
    host.isDownloadActed = true;
    webViews.withdraw();
    const late = [await webViews.downloadsAsync(), await webViews.openDownloadAsync("1")];

    expect(listed).toEqual([download("1")]);
    expect([acts, refused]).toEqual([[true, true, true, true, true, true, true], false]);
    expect(calls).toEqual(["listDownloads notes", "download notes 1 Allow", "download notes 1 Pause", "download notes 1 Resume", "download notes 1 Cancel", "download notes 1 Open",
      "download notes 1 ShowInFolder", "download notes 1 Remove", "download notes 1 Pause"]);
    expect([late, host.calls]).toEqual([[[], false], []]);
  });

  it("is still implemented by a type written before links opened apps", () => {
    const before: Omit<IWindowWebViews, "appLinksAsync" | "setAppLinkAsync"> = new FakeWindowWebViews();
    const handleBefore: Omit<IWebViewHandle, "answerAppLinkAsync"> = new FakeWebViewHandle();

    const webViews: IWindowWebViews = before;
    const handle: IWebViewHandle = handleBefore;

    expect([webViews, handle]).toEqual([before, handleBefore]);
  });

  it("lists and sets which apps the links of the module's sites open, and does neither once withdrawn", async () => {
    const webViews = views();
    const choice = new WebViewSiteApp("https://example.com", "notes", "Notes", WebViewPermissionSetting.Allow);
    host.appLinks = [choice];

    const listed = await webViews.appLinksAsync("one");
    const isSet = await webViews.setAppLinkAsync("one", choice);
    const calls = host.calls.splice(0);
    webViews.withdraw();
    const late = [await webViews.appLinksAsync("one"), await webViews.setAppLinkAsync("one", choice)];

    expect([listed, isSet]).toEqual([[choice], true]);
    expect(calls).toEqual(["appLinks notes one", "setAppLink notes one https://example.com notes Notes Allow"]);
    expect([late, host.calls]).toEqual([[[], false], []]);
  });

  it("lists, sets and clears what the person chose for the module's sites, and does none of it once withdrawn", async () => {
    const webViews = views();
    const choice = new WebViewSitePermission("https://example.com", WebViewPermission.ClipboardRead, WebViewPermissionSetting.Allow);
    host.permissions = [choice];

    const listed = await webViews.permissionsAsync("one");
    const done = [await webViews.setPermissionAsync("one", choice), await webViews.clearPermissionsAsync("one", "https://example.com"), await webViews.clearPermissionsAsync("one")];
    const calls = host.calls.splice(0);
    webViews.withdraw();
    const late = [await webViews.permissionsAsync("one"), await webViews.setPermissionAsync("one", choice), await webViews.clearPermissionsAsync("one")];

    expect([listed, done]).toEqual([[choice], [true, true, true]]);
    expect(calls).toEqual(["permissions notes one", "setPermission notes one https://example.com ClipboardRead Allow", "clearPermissions notes one https://example.com",
      "clearPermissions notes one null"]);
    expect([late, host.calls]).toEqual([[[], false, false], []]);
  });
});
