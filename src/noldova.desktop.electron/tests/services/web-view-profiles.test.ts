/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { existsSync } from "node:fs";
import { rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";

import "@noldova/context.core";
import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";
import { FolderCreation } from "@noldova/desktop.runtime";

import type { WebViewProfile } from "../../src/models/web-view-profile.js";
import { ProtectedStorage } from "../../src/services/protected-storage.js";
import { WebViewProfiles } from "../../src/services/web-view-profiles.js";
import { CookiesFileFixture } from "../fixtures/cookies-file.fixture.js";
import { FailingFileCallFixture } from "../fixtures/failing-file-call.fixture.js";
import { FakeSecretStorageHost } from "../fixtures/fake-secret-storage-host.fixture.js";

class ProfilesHarness {
  public readonly storage: FakeSecretStorageHost = new FakeSecretStorageHost();
  public readonly logs: string[] = [];
  public readonly root: string;
  private readonly platform: string;

  public constructor(root: string, platform: string) {
    this.root = root;
    this.platform = platform;
    this.storage.keyMark = platform === "darwin" ? "v10" : "v11";
  }

  public get cookies(): string {
    return join(this.root, "browser.main", "Cookies");
  }

  public get networkCookies(): string {
    return join(this.root, "browser.main", "Network", "Cookies");
  }

  public create(): WebViewProfiles {
    return new WebViewProfiles(() => this.root, new ProtectedStorage(this.storage, this.platform), this.platform, t => this.logs.push(t));
  }

  public readAsync(): Promise<WebViewProfile> {
    return this.create().readAsync("browser", "main");
  }
}

@TestClass
export class WebViewProfilesTests {
  private static readonly TEMPORARY: string = `The sites of module "browser" open without their saved sign-ins, which this start can't decrypt. Nothing they save is kept.`;

  @TestMethod
  @TestData("linux", "gnome_libsecret", true, "v11abc", true)
  @TestData("linux", "gnome_libsecret", false, "v11abc", false)
  @TestData("linux", "gnome_libsecret", true, "v10abc", false)
  @TestData("linux", "gnome_libsecret", true, "", false)
  @TestData("linux", "gnome_libsecret", false, "v12abc", true)
  @TestData("linux", "basic_text", true, "v11abc", true)
  @TestData("linux", "basic_text", false, "v11abc", false)
  @TestData("darwin", "", false, "v10abc", false)
  @TestData("win32", "", true, "v10abc", false)
  public async isTemporaryOnlyWhereTheProfileHoldsProtectedCookiesAndTheStartHasNoKey(platform: string, backend: string, hasFixedKey: boolean, value: string,
    isTemporary: boolean): Promise<void> {
    await WebViewProfilesTests.runAsync(platform, async harness => {
      harness.storage.backend = backend;
      harness.storage.hasFixedKey = hasFixedKey;
      await CookiesFileFixture.writeAsync(harness.cookies, [value]);

      const profile = await harness.readAsync();

      Assert.areEqual(isTemporary, profile.isTemporary);
      Assert.areEqual(isTemporary ? "browser.main" : "persist:browser.main", profile.partition);
      Assert.areEqual("persist:browser.main", profile.id);
      Assert.areEqual(join(harness.root, "browser.main"), profile.folder);
      Assert.areEqual(isTemporary ? WebViewProfilesTests.TEMPORARY : String.empty, harness.logs.join("|"));
    });
  }

  @TestMethod
  @TestData("linux")
  @TestData("darwin")
  public async isTemporaryWhereTheKeyIsRefused(platform: string): Promise<void> {
    await WebViewProfilesTests.runAsync(platform, async harness => {
      harness.storage.encryptFailure = new Error("Error while encrypting the text provided to safeStorage.encryptStringAsync.");
      await CookiesFileFixture.writeAsync(harness.networkCookies, ["v11abc"]);

      Assert.isTrue((await harness.readAsync()).isTemporary);
      harness.storage.encryptFailure = null;
      harness.storage.isAvailable = false;
      Assert.isTrue((await harness.readAsync()).isTemporary);
    });
  }

  @TestMethod
  public async asksForNoKeyWhereNothingIsProtected(): Promise<void> {
    await WebViewProfilesTests.runAsync("darwin", async harness => {
      const fresh = await harness.readAsync();
      await CookiesFileFixture.writeAsync(harness.cookies, ["v10abc"], false);
      const forOneStart = await harness.readAsync();

      Assert.areEqual("false,false", [fresh.isTemporary, forOneStart.isTemporary].join(","));
      Assert.areEqual(0, harness.storage.probes);
    });
  }

  @TestMethod
  public async choosesOnceForAStart(): Promise<void> {
    await WebViewProfilesTests.runAsync("linux", async harness => {
      harness.storage.hasFixedKey = true;
      await CookiesFileFixture.writeAsync(harness.cookies, ["v11abc"]);
      const profiles = harness.create();
      const first = await profiles.readAsync("browser", "main");
      harness.storage.hasFixedKey = false;

      Assert.areEqual(first, await profiles.readAsync("browser", "main"));
      Assert.isFalse((await profiles.readAsync("browser", "other")).isTemporary);
      Assert.isFalse((await harness.readAsync()).isTemporary);
    });
  }

  @TestMethod
  public async countsAFileItCantReadAsProtected(): Promise<void> {
    await WebViewProfilesTests.runAsync("linux", async harness => {
      harness.storage.hasFixedKey = true;
      await FolderCreation.createAsync(join(harness.root, "browser.main"));
      await writeFile(harness.cookies, "no database, only text that is longer than the header of one");

      Assert.isTrue((await harness.readAsync()).isTemporary);
      harness.storage.hasFixedKey = false;
      Assert.isFalse((await harness.readAsync()).isTemporary);
      Assert.isTrue(harness.logs[0]?.startsWith(`The cookies of module "browser" can't be read, so they count as protected: `) === true, harness.logs.join("|"));
    });
  }

  @TestMethod
  public async readsTheCookiesOfAFileItCouldNotFindOutAbout(): Promise<void> {
    await WebViewProfilesTests.runAsync("linux", async harness => {
      harness.storage.hasFixedKey = true;
      await CookiesFileFixture.writeAsync(harness.cookies, ["v11abc"]);
      using _failing = new FailingFileCallFixture("access", harness.cookies, "EIO");

      Assert.isTrue((await harness.readAsync()).isTemporary);
      Assert.areEqual(WebViewProfilesTests.TEMPORARY, harness.logs.join("|"));
    });
  }

  @TestMethod
  public async makesNoCookiesFileWhenItCouldNotFindOutWhetherThereIsOne(): Promise<void> {
    await WebViewProfilesTests.runAsync("linux", async harness => {
      harness.storage.hasFixedKey = true;
      await FolderCreation.createAsync(dirname(harness.networkCookies));
      for (const file of [harness.cookies, harness.networkCookies]) {
        using _failing = new FailingFileCallFixture("access", file, "EIO");
        await harness.readAsync();
      }

      Assert.areEqual("false,false", [harness.cookies, harness.networkCookies].map(t => existsSync(t)).join(","));
    });
  }

  @TestMethod
  public async readsAFileThatACrashLeftWithinAChange(): Promise<void> {
    await WebViewProfilesTests.runAsync("linux", async harness => {
      harness.storage.hasFixedKey = true;
      await CookiesFileFixture.breakOffAsync(harness.root, harness.cookies, "v11abc");

      Assert.isTrue((await harness.readAsync()).isTemporary);
      Assert.areEqual(WebViewProfilesTests.TEMPORARY, harness.logs.join("|"));
    });
  }

  private static async runAsync(platform: string, act: (harness: ProfilesHarness) => Promise<void>): Promise<void> {
    const root = await FolderCreation.createTemporaryAsync("desktop-web-view-profiles-");
    try {
      await act(new ProfilesHarness(root, platform));
    }
    finally {
      await rm(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 });
    }
  }
}
