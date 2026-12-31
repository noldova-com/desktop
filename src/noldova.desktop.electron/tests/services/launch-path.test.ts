/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { resolve } from "node:path";

import "@noldova/context.core";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";

import { LaunchLink } from "../../src/services/launch-link.js";
import { LaunchPath } from "../../src/services/launch-path.js";

@TestClass
export class LaunchPathTests {
  private static readonly FOLDER: string = resolve("launch", "folder");

  @TestMethod
  public separatesALinkFromLaunchOptionsAndFiles(): void {
    const options = ["sample", "--updated"];
    Assert.isNull(LaunchLink.read(options));
    for (const address of ["https://example.test/?x=--command-line#end", "http://localhost:8080/", "http://192.168.1.2/"]) {
      const argv = [...options, "--open-web-link", "--", address];
      const link = LaunchLink.read(argv);

      Assert.areEqual(options.join(), link?.options.join());
      Assert.areEqual(address, link?.addresses.join());
      Assert.isNull(LaunchPath.find(argv, true, LaunchPathTests.FOLDER));
    }
  }

  @TestMethod
  public keepsEveryAddressFromOneLinuxLaunch(): void {
    const addresses = ["http://localhost:8888/", "https://example.test/?q=--updated"];
    const argv = ["sample", "--open-web-link", "--", ...addresses];
    Assert.areEqual(addresses.join(), LaunchLink.read(argv)?.addresses.join());
    Assert.isNull(LaunchPath.find(argv, true, LaunchPathTests.FOLDER));
  }

  @TestMethod
  public readsALinkWithALoginOnlyWhereTheAppOpensOne(): void {
    const addresses = ["http://person:word@192.168.1.1/", "https://example.test/"];
    const argv = ["sample", "--open-web-link", "--", ...addresses];

    Assert.areEqual(addresses.join(), LaunchLink.read(argv, true)?.addresses.join());
    Assert.areEqual(0, LaunchLink.read(argv)?.addresses.length);
    Assert.areEqual(addresses[0], LaunchLink.accept("http://person:word@192.168.1.1/", true));
    Assert.isNull(LaunchLink.accept("http://person:word@192.168.1.1/"));
  }

  @TestMethod
  public neverUsesARejectedLinkAsAFileOrAnOption(): void {
    const address = "https://example.test/";
    const prefix = ["sample", "--open-web-link"];
    const invalid = ["--command-line", "--user-data-dir=other", "file:///a", "javascript:alert(1)", "https://", "https:relative",
      "https://user@example.test/", " https://example.test/", "https://example.test/a\nb", address + "ä".repeat(6000), address.repeat(2000)];
    for (const tail of [[], [address], ["--"], ["--", address, "--updated"], ...invalid.map(t => ["--", t])]) {
      const argv = [...prefix, ...tail];
      const link = LaunchLink.read(argv);

      Assert.areEqual("sample", link?.options.join());
      Assert.areEqual(0, link?.addresses.length);
      Assert.isNull(LaunchPath.find(argv, true, LaunchPathTests.FOLDER));
    }
  }

  @TestMethod
  public findsTheFirstArgumentAfterTheProgramAgainstTheFolderItStartedIn(): void {
    const found = LaunchPath.find(["/opt/app/app", "--updated", "notes/today.md", "other.md"], true, LaunchPathTests.FOLDER);

    Assert.areEqual(resolve(LaunchPathTests.FOLDER, "notes/today.md"), found);
  }

  @TestMethod
  public skipsTheAppFolderElectronRunsInDevelopment(): void {
    const found = LaunchPath.find(["/opt/electron", "--data-dir=/data", "/src/app", "-psn_0_1", "notes"], false, LaunchPathTests.FOLDER);

    Assert.areEqual(resolve(LaunchPathTests.FOLDER, "notes"), found);
  }

  @TestMethod
  public keepsAPathThatIsAlreadyAbsolute(): void {
    const absolute = resolve("elsewhere", "file.txt");

    Assert.areEqual(absolute, LaunchPath.find(["/opt/app/app", absolute], true, LaunchPathTests.FOLDER));
  }

  @TestMethod
  public findsNoPathAmongSwitchesOrInABlankArgument(): void {
    const found = [
      LaunchPath.find(["/opt/app/app", "--updated", "-psn_0_1"], true, LaunchPathTests.FOLDER),
      LaunchPath.find(["/opt/electron", "/src/app"], false, LaunchPathTests.FOLDER),
      LaunchPath.find(["/opt/app/app", " "], true, LaunchPathTests.FOLDER),
      LaunchPath.find([], true, LaunchPathTests.FOLDER)
    ];

    Assert.areEqual(JSON.stringify([null, null, null, null]), JSON.stringify(found));
  }
}
