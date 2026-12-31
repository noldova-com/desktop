/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";

import type { IWebViewAppHost } from "../../src/interfaces/i-web-view-app-host.js";
import { WebViewAppLinkShell } from "../../src/services/web-view-app-link-shell.js";

@TestClass
export class WebViewAppLinkShellTests {
  @TestMethod
  @TestData("darwin", "Example Meetings", "/Applications/Example Meetings.app", "Example Meetings", "/Applications/Example Meetings.app")
  @TestData("win32", " Example Meetings ", "C:\\Apps\\Meetings.exe", "Example Meetings", "C:\\Apps\\Meetings.exe")
  @TestData("win32", "Windows host process", "C:\\Windows\\System32\\RunDLL32.exe", "Windows host process", null)
  @TestData("win32", "Example Meetings", "", "Example Meetings", null)
  @TestData("darwin", "example.desktop", "", "example", null)
  @TestData("linux", "example-meetings.desktop", "/usr/bin/other", "example-meetings", "example-meetings.desktop")
  @TestData("linux", "Example Meetings", "/usr/bin/other", "Example Meetings", null)
  public async namesTheAppTheSystemOpensAndTellsItFromEveryOther(platform: string, name: string, path: string, shown: string, handler: string | null): Promise<void> {
    const asked: string[] = [];
    const shell = WebViewAppLinkShellTests.create(platform, {
      readName: t => {
        asked.push(t);
        return name;
      },
      readPathAsync: () => Promise.resolve(path)
    });

    const app = await shell.findAppAsync("example-meetings:join?secret=1");

    Assert.areEqual(JSON.stringify([shown, handler]), JSON.stringify([app?.name, app?.handler]));
    Assert.areEqual("example-meetings://", asked.join("|"));
  }

  @TestMethod
  @TestData("darwin", "", "/Applications/Example.app")
  @TestData("linux", ".desktop", "")
  @TestData("darwin", "Desktop", "/applications/Desktop.app")
  @TestData("win32", "Desktop", "c:\\apps\\DESKTOP.exe")
  @TestData("linux", "example.desktop.desktop", "")
  public async findsNoAppWithoutANameOrWhereTheLinkWouldComeBackToThisOne(platform: string, name: string, path: string): Promise<void> {
    const shell = WebViewAppLinkShellTests.create(platform, { readName: () => name, readPathAsync: () => Promise.resolve(path) });

    Assert.isNull(await shell.findAppAsync("notes:open"));
  }

  @TestMethod
  public async tellsAnAppFromNoOtherWhenTheSystemDoesNotSayWhereItIs(): Promise<void> {
    const shell = WebViewAppLinkShellTests.create("win32", { readPathAsync: () => Promise.reject(new Error("no information")) });

    const app = await shell.findAppAsync("notes:open");

    Assert.areEqual("Notes", app?.name);
    Assert.isNull(app?.handler);
  }

  @TestMethod
  public async cutsAnEndlessName(): Promise<void> {
    const shell = WebViewAppLinkShellTests.create("darwin", { readName: () => "a".repeat(300) });

    Assert.areEqual(256, (await shell.findAppAsync("notes:open"))?.name.length);
  }

  @TestMethod
  public async findsNoAppForAKindOfLinkThatIsThisAppsOwn(): Promise<void> {
    const shell = WebViewAppLinkShellTests.create("darwin", { isOwn: t => t === "notes" });

    Assert.isNull(await shell.findAppAsync("notes:open"));
    Assert.areEqual("Notes", (await shell.findAppAsync("other:open"))?.name);
  }

  @TestMethod
  public async saysWhetherTheSystemTookTheLinkAndLogsNothingOfItButItsKind(): Promise<void> {
    const opened: string[] = [];
    const logs: string[] = [];
    const taken = WebViewAppLinkShellTests.create("darwin", {
      openAsync: t => {
        opened.push(t);
        return Promise.resolve();
      }
    }, t => logs.push(t));
    const refused = WebViewAppLinkShellTests.create("darwin", { openAsync: () => Promise.reject(new Error("No app for notes:private")) }, t => logs.push(t));

    Assert.isTrue(await taken.openAsync("notes:private"));
    Assert.isFalse(await refused.openAsync("notes:private"));
    Assert.areEqual("notes:private", opened.join("|"));
    Assert.areEqual("The system opened no app for a page's notes: link.", logs.join("|"));
  }

  private static create(platform: string, apps: Partial<IWebViewAppHost>, log: (text: string) => void = () => undefined): WebViewAppLinkShell {
    return new WebViewAppLinkShell({
      programs: ["/Applications/Desktop.app/Contents/MacOS/Desktop", "C:\\Apps\\Desktop.exe", "example.desktop.desktop"],
      readName: () => "Notes",
      readPathAsync: () => Promise.resolve("/Applications/Notes.app"),
      isOwn: () => false,
      openAsync: () => Promise.resolve(),
      ...apps
    }, platform, log);
  }
}
