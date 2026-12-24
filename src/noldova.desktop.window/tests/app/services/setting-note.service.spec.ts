/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { TestBed } from "@angular/core/testing";

import { SettingEntry, SettingsSnapshot } from "@noldova/desktop.protocol";

import { SettingNoteAction } from "../../../src/app/models/setting-note-action";
import { SettingNoteService } from "../../../src/app/services/setting-note.service";
import { SettingsService } from "../../../src/app/services/settings.service";
import { PreloadBridgeFixture } from "../../fixtures/preload-bridge.fixture";
import { SettingsFixture } from "../../fixtures/settings.fixture";

describe("SettingNoteService", () => {
  beforeEach(async () => {
    const bridge = PreloadBridgeFixture.install();
    bridge.responses.set("desktop.settings", {
      payload: new SettingsSnapshot([SettingsFixture.greeting], [new SettingEntry(SettingsFixture.greeting.name, "Noon", false)]).toJson()
    });
    await TestBed.inject(SettingsService).loadAsync();
  });

  afterEach(() => PreloadBridgeFixture.remove());

  it("tells a declared setting from an unknown one", () => {
    const service = TestBed.inject(SettingNoteService);

    expect(["clock.greeting", "clock.unknown"].map(t => service.isSetting(t))).toEqual([true, false]);
  });

  it("keeps each setting's last note until it is removed", () => {
    const service = TestBed.inject(SettingNoteService);

    expect(service.read("clock.greeting")).toBeNull();
    service.set("clock.greeting", "Said at noon.", null);
    service.set("clock.sound", "Off at night.", null);
    service.set("clock.greeting", "Said at one.", null);
    expect([service.read("clock.greeting"), service.read("clock.sound")]).toEqual(["Said at one.", "Off at night."]);
    service.set("clock.greeting", null, null);
    expect([service.read("clock.greeting"), service.read("clock.sound")]).toEqual([null, "Off at night."]);
  });

  it("keeps a note's action with the note, and drops it with the note or by a note without one", () => {
    const service = TestBed.inject(SettingNoteService);
    const action = new SettingNoteAction("Say again", "clock.sayAgain");

    expect(service.readAction("clock.greeting")).toBeNull();
    service.set("clock.greeting", "Said at noon.", action);
    expect(service.readAction("clock.greeting")).toBe(action);
    service.set("clock.greeting", "Said at one.", null);
    expect(service.readAction("clock.greeting")).toBeNull();
    service.set("clock.greeting", "Said at two.", action);
    service.set("clock.greeting", null, action);
    expect([service.read("clock.greeting"), service.readAction("clock.greeting")]).toEqual([null, null]);
  });
});
