/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Assert, TestClass, TestMethod } from "@noldova/context.testing";

import { PreloadSettings } from "../../src/models/preload-settings.js";

@TestClass
export class PreloadSettingsTests {
  @TestMethod
  public carriesTheBridgeThePasteLimitAndTheChannelsTheMainProcessListensOn(): void {
    const settings = new PreloadSettings(null, false, "main", false, false, false);

    Assert.areEqual("desktop", settings.bridge);
    Assert.areEqual(64 * 1024 * 1024, settings.pastedByteLimit);
    Assert.areEqual("desktop:ready|desktop:closeAnswer", `${settings.channels.ready}|${settings.channels.closeAnswer}`);
    Assert.isNull(settings.appearance);
    Assert.isFalse(settings.isManyWindows);
    Assert.isFalse(settings.isTimingStartup);
    Assert.areEqual("main", settings.windowKey);
    Assert.isFalse(settings.canBeTranslucent);
    Assert.isFalse(settings.canShowClear);
    Assert.isFalse(settings.isElevated);
  }

  @TestMethod
  public writesItselfAsOneArgumentAfterThePreloadPrefix(): void {
    const settings = new PreloadSettings({ background: "#181818" }, true, "window-5d1f0c2e", true, true, true, true);

    const argument = settings.toArgument();

    Assert.areEqual(`--desktop-preload=${JSON.stringify({ bridge: "desktop", pastedByteLimit: 64 * 1024 * 1024, appearance: { background: "#181818" }, isManyWindows: true, isTimingStartup: true, windowKey: "window-5d1f0c2e", canBeTranslucent: true, canShowClear: true, isElevated: true, channels: settings.channels })}`,
      argument);
  }

  @TestMethod
  public writesAMissingAppearanceAsNull(): void {
    Assert.isTrue(new PreloadSettings(null, false, "main", false, false, false).toArgument().includes("\"appearance\":null"), "the appearance is written as null");
  }
}
