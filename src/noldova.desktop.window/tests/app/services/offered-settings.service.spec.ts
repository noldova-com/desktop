/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { TestBed } from "@angular/core/testing";

import { SettingEntry, SettingsSnapshot } from "@noldova/desktop.protocol";

import { BuildTokens } from "../../../src/app/models/build-tokens";
import { OfferedSettingsService } from "../../../src/app/services/offered-settings.service";
import { SettingsService } from "../../../src/app/services/settings.service";
import { PreloadBridgeFixture } from "../../fixtures/preload-bridge.fixture";
import { SettingsFixture } from "../../fixtures/settings.fixture";

describe("OfferedSettingsService", () => {
  let bridge: PreloadBridgeFixture;

  beforeEach(() => {
    bridge = PreloadBridgeFixture.install();
  });

  afterEach(() => {
    PreloadBridgeFixture.remove();
  });

  for (const [documentTabs, tabStyle, isOffered] of [[true, "browser", true], [true, "panel", false], [false, "browser", false]] as const)
    it(`${isOffered ? "offers" : "leaves out"} where the tabs stand in an app ${documentTabs ? "with" : "without"} document tabs in the window row in the ${tabStyle} style`, async () => {
      const { mode, tabsSide } = SettingsFixture;
      bridge.responses.set("desktop.settings", { payload: new SettingsSnapshot([mode, tabsSide], [new SettingEntry(tabsSide.name, "Top", false)]).toJson() });
      TestBed.configureTestingModule({ providers: [{ provide: BuildTokens.titleBar, useValue: { ...BuildTokens.noTitleBar, documentTabs, tabStyle } }] });
      await TestBed.inject(SettingsService).loadAsync();

      expect(TestBed.inject(OfferedSettingsService).definitions().map(t => t.name.text)).toEqual(isOffered ? ["desktop.mode", "desktop.tabsSide"] : ["desktop.mode"]);
    });
});
