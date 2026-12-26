/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { TestBed } from "@angular/core/testing";

import { AppearanceService, ModePreference } from "@noldova/ui.components.angular";

import { DeveloperToolsLookService } from "../../../src/app/services/developer-tools-look.service";
import { PreloadBridgeFixture } from "../../fixtures/preload-bridge.fixture";

describe("DeveloperToolsLookService", () => {
  let bridge: PreloadBridgeFixture;

  beforeEach(() => {
    bridge = PreloadBridgeFixture.install();
  });

  afterEach(() => {
    TestBed.inject(AppearanceService).setModePreference(ModePreference.System);
    TestBed.tick();
    PreloadBridgeFixture.remove();
  });

  it("tells the main process the look at once when the first view with developer tools opens, and again as the mode changes, but nothing before", () => {
    const appearance = TestBed.inject(AppearanceService);
    const service = TestBed.inject(DeveloperToolsLookService);
    appearance.setModePreference(ModePreference.Light);
    TestBed.tick();
    const before = bridge.developerToolsLooks.length;

    service.start();
    service.start();
    const atStart = bridge.developerToolsLooks.length;
    TestBed.tick();
    const settled = bridge.developerToolsLooks.length;
    appearance.setModePreference(ModePreference.Dark);
    TestBed.tick();
    const [light, dark] = [bridge.developerToolsLooks[0], bridge.developerToolsLooks.at(-1)];

    expect([before, atStart]).toEqual([0, 1]);
    expect(bridge.developerToolsLooks.length).toBe(settled + 1);
    expect(Object.keys(dark ?? {})).toEqual(["colors", "font", "codeFont", "faces"]);
    expect(light).toBeDefined();
  });
});
