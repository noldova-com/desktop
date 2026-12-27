/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

import "@noldova/context.core";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";

import { LaunchFile } from "../../src/services/launch-file.js";
import { LaunchLink } from "../../src/services/launch-link.js";

@TestClass
export class LaunchFileTests {
  @TestMethod
  public takesAWebPageFileByItsPathOrItsAddress(): void {
    for (const name of ["page.html", "Page One.HTM", "50% off #1.xhtml", "süß.html"]) {
      const path = resolve("folder", name);
      const address = pathToFileURL(path).href;

      Assert.areEqual(address, LaunchFile.addressOf(path));
      Assert.areEqual(address, LaunchFile.addressOf(address));
      Assert.areEqual(address, LaunchLink.read(["sample", "--open-web-link", "--", path])?.addresses.join());
    }
  }

  @TestMethod
  public leavesOutThePartOfAnAddressThatNamesNoFile(): void {
    const address = pathToFileURL(resolve("page.html")).href;

    Assert.areEqual(address, LaunchFile.addressOf(`${address}?q=1#part`));
  }

  @TestMethod
  public refusesWhatIsNoWebPageFile(): void {
    const folder = pathToFileURL(resolve("folder")).href;
    const refused = [String.empty, "page.html", resolve("notes.txt"), resolve("folder"), resolve("a\nb.html"), "https://example.test/page.html", "javascript:page.html",
      `${folder}/a%2Fb.html`, `${folder}/notes.txt`, resolve("a".repeat(40_000) + ".html"), resolve("ä".repeat(6_000) + ".html")];

    for (const argument of refused)
      Assert.isNull(LaunchFile.addressOf(argument));
  }

  @TestMethod
  public takesAFileOnADriveOfWindows(): void {
    const address = "file:///C:/Users/user-1/Page%20One.html";

    for (const argument of ["C:\\Users\\user-1\\Page One.html", "C:/Users//user-1/Page One.html", address])
      Assert.areEqual(address, LaunchFile.addressOf(argument, "win32"));
    Assert.areEqual("file:///srv/con/a:b.html", LaunchFile.addressOf("/srv/con/a:b.html", "linux"));
    Assert.areEqual("file:///srv/page%3F.xhtml", LaunchFile.addressOf("/srv/page?.xhtml", "linux"));
  }

  @TestMethod
  public refusesWhatIsNoOrdinaryFileOfWindows(): void {
    const refused = ["\\\\host-1\\share\\page.html", "//host-1/share/page.html", "file://host-1/share/page.html", "\\\\?\\C:\\page.html", "\\\\.\\C:\\page.html", "\\page.html",
      "C:page.html", "C:\\con.html", "C:\\NUL\\page.html", "C:\\com1.x.html", "C:\\notes.txt:page.html", "C:\\folder.\\page.html"];

    for (const argument of refused)
      Assert.isNull(LaunchFile.addressOf(argument, "win32"));
  }
}
