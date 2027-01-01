/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import "@noldova/context.core";
import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";
import { WebViewPermission, WebViewPermissionSetting, WebViewSitePermission } from "@noldova/desktop.protocol";

import { WebViewPermissionBook } from "../../src/services/web-view-permission-book.js";
import { WebViewSoundBook } from "../../src/services/web-view-sound-book.js";
import { WebViewSoundRule } from "../../src/services/web-view-sound-rule.js";

@TestClass
export class WebViewSoundRuleTests {
  @TestMethod
  @TestData(WebViewPermissionSetting.Ask, false, true, true)
  @TestData(WebViewPermissionSetting.Allow, true, true, false)
  @TestData(WebViewPermissionSetting.Block, false, false, false)
  public async putsThePersonsChoiceOverWhatItLearnedAndLearnsOnlyWithoutOne(setting: WebViewPermissionSetting, before: boolean, after: boolean, isLearned: boolean): Promise<void> {
    const folder = await mkdtemp(join(tmpdir(), "sound-rule-"));
    try {
      const permissions = new WebViewPermissionBook(null, "browser", () => undefined, () => Promise.resolve());
      const book = new WebViewSoundBook(folder, "browser", () => undefined);
      const rule = new WebViewSoundRule(permissions, book);
      await permissions.setAsync([new WebViewSitePermission("https://example.com", WebViewPermission.Autoplay, setting)]);
      const first = rule.startsByItself("https://example.com/watch");

      await rule.learnAsync("https://example.com/watch");

      Assert.areEqual([before, after, isLearned].join(","), [first, rule.startsByItself("https://example.com/other"), book.has("example.com")].join(","));
    }
    finally {
      await rm(folder, { recursive: true, force: true });
    }
  }

  @TestMethod
  @TestData("none", true)
  @TestData("malformed", false)
  @TestData("unreadable", false)
  public async waitsForThePressWhileTheKeptChoicesAreUnknownUntilThePersonChooses(file: string, startsByItself: boolean): Promise<void> {
    const folder = await mkdtemp(join(tmpdir(), "sound-rule-"));
    try {
      const path = join(folder, "noldova-web-view-permissions.json");
      if (file === "malformed")
        await writeFile(path, "{");
      if (file === "unreadable")
        await mkdir(path);
      const permissions = new WebViewPermissionBook(folder, "browser", () => undefined, () => Promise.resolve());
      const book = new WebViewSoundBook(folder, "browser", () => undefined);
      await permissions.loadAsync();
      await book.noteAsync("example.com");
      const rule = new WebViewSoundRule(permissions, book);

      const before = rule.startsByItself("https://example.com/watch");
      await rule.learnAsync("https://example.net/watch");
      const isLearned = book.has("example.net");
      await permissions.setAsync([new WebViewSitePermission("https://example.com", WebViewPermission.Autoplay, WebViewPermissionSetting.Ask)]);
      const chosen = [rule.startsByItself("https://example.com/watch"), rule.startsByItself("https://www.example.com/watch")];
      await permissions.clearAsync();

      Assert.areEqual([startsByItself, startsByItself, true, startsByItself, true].join(","), [before, isLearned, ...chosen, rule.startsByItself("https://www.example.com/watch")].join(","));
    }
    finally {
      await rm(folder, { recursive: true, force: true });
    }
  }

  @TestMethod
  @TestData("about:blank")
  @TestData("file:///home/user/video.html")
  @TestData("not an address")
  @TestData("")
  public async letsNothingButASiteStartItsSoundOrLearnIt(address: string): Promise<void> {
    const book = new WebViewSoundBook(null, "browser", () => undefined);
    const rule = new WebViewSoundRule(new WebViewPermissionBook(null, "browser", () => undefined, () => Promise.resolve()), book);

    await rule.learnAsync(address);

    Assert.isFalse(rule.startsByItself(address));
  }
}
