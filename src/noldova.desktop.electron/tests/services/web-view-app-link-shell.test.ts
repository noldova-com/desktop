/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";

import { WebViewAppLinkShell } from "../../src/services/web-view-app-link-shell.js";

@TestClass
export class WebViewAppLinkShellTests {
  @TestMethod
  @TestData("Example Meetings", "Example Meetings")
  @TestData(" Example Meetings ", "Example Meetings")
  @TestData("example-meetings.desktop", "example-meetings")
  @TestData("", null)
  @TestData(".desktop", null)
  public namesTheAppTheSystemOpens(name: string, expected: string | null): void {
    const asked: string[] = [];
    const shell = new WebViewAppLinkShell({
      readName: t => {
        asked.push(t);
        return name;
      },
      isOwn: () => false,
      openAsync: () => Promise.resolve()
    }, () => undefined);

    Assert.areEqual(expected, shell.findApp("example-meetings:join?secret=1"));
    Assert.areEqual("example-meetings://", asked.join("|"));
  }

  @TestMethod
  public cutsAnEndlessName(): void {
    const shell = new WebViewAppLinkShell({ readName: () => "a".repeat(300), isOwn: () => false, openAsync: () => Promise.resolve() }, () => undefined);

    Assert.areEqual(256, shell.findApp("notes:open")?.length);
  }

  @TestMethod
  public findsNoAppForALinkThatWouldComeBackToThisOne(): void {
    const shell = new WebViewAppLinkShell({ readName: () => "This app", isOwn: t => t === "notes", openAsync: () => Promise.resolve() }, () => undefined);

    Assert.isNull(shell.findApp("notes:open"));
    Assert.areEqual("This app", shell.findApp("other:open"));
  }

  @TestMethod
  public async saysWhetherTheSystemTookTheLinkAndLogsNothingOfItButItsKind(): Promise<void> {
    const opened: string[] = [];
    const logs: string[] = [];
    const taken = new WebViewAppLinkShell({
      readName: () => "Notes",
      isOwn: () => false,
      openAsync: t => {
        opened.push(t);
        return Promise.resolve();
      }
    }, t => logs.push(t));
    const refused = new WebViewAppLinkShell({ readName: () => "Notes", isOwn: () => false, openAsync: () => Promise.reject(new Error("No app for notes:private")) }, t => logs.push(t));

    Assert.isTrue(await taken.openAsync("notes:private"));
    Assert.isFalse(await refused.openAsync("notes:private"));
    Assert.areEqual("notes:private", opened.join("|"));
    Assert.areEqual("The system opened no app for a page's notes: link.", logs.join("|"));
  }
}
