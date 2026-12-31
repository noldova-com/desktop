/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { QualifiedName, WebViewDownload, WebViewDownloadState, WebViewPane, WebViewPermission, WebViewPermissionSetting, WebViewSiteApp, WebViewSitePermission } from "@noldova/desktop.protocol";
import type { IWindowWebViews } from "@noldova/desktop.window";
import { FakeWindowWebViews } from "@noldova/desktop.window/testing";

import { FakeMembersFixture } from "../../fixtures/fake-members.fixture";
import { FakeMember } from "../../models/fake-member";

const MEMBERS: Readonly<Record<keyof IWindowWebViews, FakeMember<IWindowWebViews>>> = {
  openAsync: FakeMember.answered(t => t.openAsync(new WebViewPane(QualifiedName.parse("notes.list")), "workspace-1")),
  onDownload: FakeMember.listened(t => t.onDownload(() => undefined)),
  downloadsAsync: FakeMember.answered(t => t.downloadsAsync()),
  allowDownloadAsync: FakeMember.answered(t => t.allowDownloadAsync("1")),
  pauseDownloadAsync: FakeMember.answered(t => t.pauseDownloadAsync("1")),
  resumeDownloadAsync: FakeMember.answered(t => t.resumeDownloadAsync("1")),
  cancelDownloadAsync: FakeMember.answered(t => t.cancelDownloadAsync("1")),
  openDownloadAsync: FakeMember.answered(t => t.openDownloadAsync("1")),
  showDownloadAsync: FakeMember.answered(t => t.showDownloadAsync("1")),
  removeDownloadAsync: FakeMember.answered(t => t.removeDownloadAsync("1")),
  permissionsAsync: FakeMember.answered(t => t.permissionsAsync("workspace-1")),
  setPermissionAsync: FakeMember.answered(t => t.setPermissionAsync("workspace-1",
    new WebViewSitePermission("https://example.com", WebViewPermission.Camera, WebViewPermissionSetting.Allow))),
  clearPermissionsAsync: FakeMember.answered(t => t.clearPermissionsAsync("workspace-1")),
  appLinksAsync: FakeMember.answered(t => t.appLinksAsync?.("workspace-1")),
  setAppLinkAsync: FakeMember.answered(t => t.setAppLinkAsync?.("workspace-1", new WebViewSiteApp("https://example.com", "notes", "Notes", WebViewPermissionSetting.Allow)))
};

describe("FakeWindowWebViews", () => {
  FakeMembersFixture.check<IWindowWebViews>(() => new FakeWindowWebViews(), MEMBERS);

  it("raises a download to each listener, past one that throws, until the listener's disposer runs", () => {
    const fake = new FakeWindowWebViews();
    const id = "1";
    const download = new WebViewDownload(id, "1", "https://example.com/report.pdf", "report.pdf", "/downloads/report.pdf", "application/pdf", 1024, 2048, true,
      WebViewDownloadState.Progressing);
    const failure = new Error("The listener failed.");
    const heard: WebViewDownload[] = [];
    const stopFailing = fake.onDownload(() => {
      throw failure;
    });
    const stop = fake.onDownload(t => heard.push(t));

    fake.raiseDownload(download);
    stopFailing();
    stop();
    fake.raiseDownload(download);

    expect([heard, fake.errors]).toEqual([[download], [failure]]);
  });
});
