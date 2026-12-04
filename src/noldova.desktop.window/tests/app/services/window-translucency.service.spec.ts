/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { type WritableSignal, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";

import type { JsonValue } from "@noldova/context.json";

import { DocumentTab } from "../../../src/app/models/layout/document-tab";
import { ViewTab } from "../../../src/app/models/layout/view-tab";
import { SettingsService } from "../../../src/app/services/settings.service";
import { WindowTranslucencyService } from "../../../src/app/services/window-translucency.service";
import { MediaFixture } from "../../fixtures/media.fixture";
import { PreloadBridgeFixture } from "../../fixtures/preload-bridge.fixture";

class FakeSettingsService {
  public readonly values: WritableSignal<ReadonlyMap<string, JsonValue>> = signal(new Map());
}

describe("WindowTranslucencyService", () => {
  afterEach(async () => {
    PreloadBridgeFixture.remove();
    await MediaFixture.forceColorsAsync("none");
  });

  function start(): readonly [WindowTranslucencyService, FakeSettingsService] {
    const settings = new FakeSettingsService();
    TestBed.configureTestingModule({ providers: [{ provide: SettingsService, useValue: settings }] });
    return [TestBed.inject(WindowTranslucencyService), settings];
  }

  it("fades the window below a window opacity of 100, kept from 0 to 100, and keeps it opaque without a number", () => {
    PreloadBridgeFixture.install();
    const [translucency, settings] = start();
    const read = (value?: JsonValue): readonly (number | boolean)[] => {
      settings.values.set(Object.isUndefined(value) ? new Map() : new Map([["desktop.windowOpacity", value]]));
      return [translucency.opacity(), translucency.isFaded(), translucency.isTranslucent()];
    };

    expect([read(), read(60), read(100), read(0), read(150), read(-5), read("60")]).toEqual([
      [100, false, false], [60, true, true], [100, false, false], [0, true, true], [100, false, false], [0, true, true], [100, false, false]
    ]);
  });

  it("keeps the window opaque, faded by nothing and asked by no part, while forced colors are active, and follows them as they change", async () => {
    PreloadBridgeFixture.install();
    const [translucency, settings] = start();
    settings.values.set(new Map([["desktop.windowOpacity", 60]]));
    translucency.request("notes");
    const read = (): readonly (number | boolean)[] => [translucency.opacity(), translucency.isFaded(), translucency.isTranslucent(), translucency.isSeeThrough(new ViewTab("notes.list"))];

    const switchAsync = async (value: string): Promise<void> => {
      const changed = new Promise(t => matchMedia("(forced-colors: active)").addEventListener("change", t, { once: true }));
      await MediaFixture.forceColorsAsync(value);
      await changed;
    };

    await switchAsync("active");
    const forced = read();
    await switchAsync("none");

    expect([forced, read()]).toEqual([[100, false, false, false], [60, true, true, true]]);
  });

  it("keeps the window opaque at any window opacity where the system can't draw it translucent", () => {
    PreloadBridgeFixture.install().canBeTranslucent = false;
    const [translucency, settings] = start();

    settings.values.set(new Map([["desktop.windowOpacity", 40]]));

    expect([translucency.opacity(), translucency.isFaded(), translucency.isTranslucent()]).toEqual([100, false, false]);
  });

  it("keeps the window translucent while any request holds, and a second release of one request leaves the others", () => {
    PreloadBridgeFixture.install();
    const translucency = TestBed.inject(WindowTranslucencyService);
    const before = translucency.isTranslucent();

    const first = translucency.request("notes");
    const second = translucency.request("notes");
    first();
    first();
    const held = translucency.isTranslucent();
    second();

    expect([before, held, translucency.isTranslucent()]).toEqual([false, true, false]);
  });

  it("sees through the tabs of the modules that ask, views and documents alike, and no others", () => {
    PreloadBridgeFixture.install();
    const translucency = TestBed.inject(WindowTranslucencyService);

    const release = translucency.request("notes");
    const asked = [new ViewTab("notes.list"), new DocumentTab("notes.note", "1"), new ViewTab("clock.face"), null].map(t => translucency.isSeeThrough(t));
    release();

    expect([asked, translucency.isSeeThrough(new ViewTab("notes.list"))]).toEqual([[true, true, false, false], false]);
  });

  it("stays opaque and sees through nothing where the system can't draw the window translucent", () => {
    PreloadBridgeFixture.install().canBeTranslucent = false;
    const translucency = TestBed.inject(WindowTranslucencyService);

    translucency.request("notes");

    expect([translucency.isTranslucent(), translucency.isSeeThrough(new ViewTab("notes.list"))]).toEqual([false, false]);
  });
});
