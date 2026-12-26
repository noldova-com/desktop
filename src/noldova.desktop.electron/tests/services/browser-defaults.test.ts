/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";

import { BrowserDefaults } from "../../src/services/browser-defaults.js";

class BrowserSystem {
  public readonly errors: string[] = [];
  public readonly log = (message: string): void => { this.errors.push(message); };
  public readonly calls: string[] = [];
  public unknown: boolean = false;
  public installed: boolean = true;
  public refused: boolean = false;

  public create(platform: string): BrowserDefaults {
    return new BrowserDefaults(platform, "example.browser", "C:/Example.exe", () => this.installed, async args => {
      this.calls.push(args.join(" "));
      if (this.unknown)
        return "  ";
      return args.at(-1) === "x-scheme-handler/http" ? "example.browser.desktop\n" : "other.desktop";
    }, async url => {
      if (this.refused)
        throw new Error("No association");
      if (this.unknown)
        return String.empty;
      return url.startsWith("http:") ? "c:/example.EXE" : "C:/Other.exe";
    }, async url => {
      this.calls.push(url);
      if (this.refused)
        throw new Error("Dismissed");
    }, scheme => scheme === "http", scheme => {
      this.calls.push(scheme);
      return false;
    });
  }
}

@TestClass
export class BrowserDefaultsTests {
  @TestMethod
  public async asksWindowsThroughSettingsAndReadsEachHandlerIndependently(): Promise<void> {
    const system = new BrowserSystem();
    const browser = system.create("win32");

    Assert.areEqual("[true,false]", JSON.stringify(await browser.readAsync(false, system.log)));
    Assert.areEqual(0, system.calls.length);
    Assert.areEqual("[true,false]", JSON.stringify(await browser.readAsync(true, system.log)));
    Assert.areEqual("ms-settings:defaultapps?registeredAppUser=example.browser", system.calls.join());
    Assert.areEqual(0, system.errors.length);
    system.refused = true;
    Assert.areEqual("[null,null]", JSON.stringify(await browser.readAsync(true, system.log)));
    Assert.isTrue(system.errors.join().includes("Dismissed"));
  }

  @TestMethod
  public async reportsUnknownForMissingHandlersAndUnsupportedSystems(): Promise<void> {
    const system = new BrowserSystem();
    system.unknown = true;
    for (const platform of ["linux", "win32", "other"]) {
      const browser = system.create(platform);
      Assert.areEqual("[null,null]", JSON.stringify(await browser.readAsync(true, system.log)));
    }
    Assert.areEqual(0, system.errors.length);
  }

  @TestMethod
  public async keepsTheMacsActualChoiceAfterARefusal(): Promise<void> {
    const system = new BrowserSystem();
    const browser = system.create("darwin");

    Assert.areEqual("[true,false]", JSON.stringify(await browser.readAsync(false, system.log)));
    Assert.areEqual(0, system.calls.length);
    Assert.areEqual("[true,false]", JSON.stringify(await browser.readAsync(true, system.log)));
    Assert.areEqual("http,https", system.calls.join());
  }

  @TestMethod
  public async onlyOffersAnInstalledLinuxEntryForTheTwoWebSchemes(): Promise<void> {
    const system = new BrowserSystem();
    const browser = system.create("linux");

    system.installed = false;
    Assert.areEqual("[null,null]", JSON.stringify(await browser.readAsync(true, system.log)));
    Assert.areEqual(0, system.calls.length);
    system.installed = true;
    Assert.areEqual("[true,false]", JSON.stringify(await browser.readAsync(false, system.log)));
    Assert.areEqual("[true,false]", JSON.stringify(await browser.readAsync(true, system.log)));
    const queries = ["query default x-scheme-handler/http", "query default x-scheme-handler/https"];
    Assert.areEqual([...queries, "default example.browser.desktop x-scheme-handler/http x-scheme-handler/https", ...queries].join(), system.calls.join());
  }
}
