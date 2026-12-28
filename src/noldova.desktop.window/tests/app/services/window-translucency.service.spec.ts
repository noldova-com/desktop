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
import type { SettingDefinition } from "@noldova/desktop.protocol";

import { DocumentTab } from "../../../src/app/models/layout/document-tab";
import { ViewTab } from "../../../src/app/models/layout/view-tab";
import { SettingsService } from "../../../src/app/services/settings.service";
import { WindowTranslucencyService } from "../../../src/app/services/window-translucency.service";
import { MediaFixture } from "../../fixtures/media.fixture";
import { PreloadBridgeFixture } from "../../fixtures/preload-bridge.fixture";
import { SettingsFixture } from "../../fixtures/settings.fixture";

class FakeSettingsService {
  public readonly definitions: WritableSignal<readonly SettingDefinition[]> = signal([]);
  public readonly values: WritableSignal<ReadonlyMap<string, JsonValue>> = signal(new Map());
}

class TranslucencyState {
  public static readonly opaque: TranslucencyState = new TranslucencyState(100, false, false);

  public readonly opacity: number;
  public readonly isFaded: boolean;
  public readonly isTranslucent: boolean;
  public readonly isSeeThrough: boolean | null;

  public constructor(opacity: number, isFaded: boolean, isTranslucent: boolean, isSeeThrough: boolean | null = null) {
    this.opacity = opacity;
    this.isFaded = isFaded;
    this.isTranslucent = isTranslucent;
    this.isSeeThrough = isSeeThrough;
  }
}

class TranslucencyFixture {
  private readonly settings: FakeSettingsService = new FakeSettingsService();

  public readonly service: WindowTranslucencyService;

  public constructor() {
    TestBed.configureTestingModule({ providers: [{ provide: SettingsService, useValue: this.settings }] });
    this.service = TestBed.inject(WindowTranslucencyService);
  }

  public load(value?: JsonValue): void {
    this.settings.definitions.set([SettingsFixture.windowOpacity]);
    this.settings.values.set(Object.isUndefined(value) ? new Map() : new Map([["desktop.windowOpacity", value]]));
  }

  public loadBlur(opacity: number, blur?: JsonValue): boolean {
    this.settings.definitions.set([SettingsFixture.windowOpacity]);
    this.settings.values.set(new Map([["desktop.windowOpacity", opacity], ...Object.isUndefined(blur) ? [] : [["desktop.windowBlur", blur] as const]]));
    return this.service.isBlurred();
  }

  public read(): TranslucencyState {
    return new TranslucencyState(this.service.opacity(), this.service.isFaded(), this.service.isTranslucent());
  }

  public readLoaded(value?: JsonValue): TranslucencyState {
    this.load(value);
    return this.read();
  }

  public readSeeThrough(): TranslucencyState {
    return new TranslucencyState(this.service.opacity(), this.service.isFaded(), this.service.isTranslucent(), this.service.isSeeThrough(new ViewTab("notes.list")));
  }

  public static async forceColorsAsync(value: string): Promise<void> {
    const changed = new Promise(t => matchMedia("(forced-colors: active)").addEventListener("change", t, { once: true }));
    await MediaFixture.forceColorsAsync(value);
    await changed;
  }
}

describe("WindowTranslucencyService", () => {
  const stored = {
    "desktop.theme": "desktop.default", "desktop.mode": "Dark", "desktop.interfaceFont": "System", "desktop.codeFont": "Noldova",
    "desktop.panelSize": 15, "desktop.messageSize": 14, "desktop.codeSize": 14, "desktop.windowOpacity": 60
  };

  afterEach(async () => {
    PreloadBridgeFixture.remove();
    await MediaFixture.forceColorsAsync("none");
  });

  it("fades the window below a window opacity of 100, kept from 0 to 100, and keeps it opaque without a number", () => {
    PreloadBridgeFixture.install();
    const fixture = new TranslucencyFixture();

    expect([undefined, 60, 100, 0, 150, -5, "60"].map(t => fixture.readLoaded(t))).toEqual([
      TranslucencyState.opaque, new TranslucencyState(60, true, true), TranslucencyState.opaque, new TranslucencyState(0, true, true),
      TranslucencyState.opaque, new TranslucencyState(0, true, true), TranslucencyState.opaque
    ]);
  });

  it("starts from the window opacity the device kept with its appearance until the settings load, then follows the setting", () => {
    PreloadBridgeFixture.install().appearance = stored;
    const fixture = new TranslucencyFixture();

    const before = fixture.read();
    const loaded = fixture.readLoaded();

    expect([before, loaded]).toEqual([new TranslucencyState(60, true, true), TranslucencyState.opaque]);
  });

  it("blurs what shows through unless the setting turns it off below a window opacity of 100, and starts as the device kept it", () => {
    PreloadBridgeFixture.install().appearance = { ...stored, "desktop.windowBlur": false };
    const fixture = new TranslucencyFixture();
    const kept = fixture.service.isBlurred();

    expect([kept, fixture.loadBlur(60), fixture.loadBlur(60, true), fixture.loadBlur(60, false), fixture.loadBlur(100, false)]).toEqual([false, true, true, false, true]);
  });

  it("starts blurred with an appearance kept before there was a choice", () => {
    PreloadBridgeFixture.install().appearance = stored;

    expect(new TranslucencyFixture().service.isBlurred()).toBe(true);
  });

  it("starts opaque without a kept appearance or with one it cannot read", () => {
    PreloadBridgeFixture.install().appearance = { ...stored, "desktop.windowOpacity": "60" };
    const unreadable = new TranslucencyFixture().read();
    PreloadBridgeFixture.remove();
    TestBed.resetTestingModule();
    PreloadBridgeFixture.install();

    expect([unreadable, new TranslucencyFixture().read()]).toEqual([TranslucencyState.opaque, TranslucencyState.opaque]);
  });

  it("keeps the window opaque, faded by nothing and asked by no part, while forced colors are active, and follows them as they change", async () => {
    PreloadBridgeFixture.install();
    const fixture = new TranslucencyFixture();
    fixture.load(60);
    fixture.service.request("notes");

    await TranslucencyFixture.forceColorsAsync("active");
    const forced = fixture.readSeeThrough();
    await TranslucencyFixture.forceColorsAsync("none");

    expect([forced, fixture.readSeeThrough()]).toEqual([new TranslucencyState(100, false, false, false), new TranslucencyState(60, true, true, true)]);
  });

  it("keeps the window opaque at any window opacity where the system can't draw it translucent", () => {
    PreloadBridgeFixture.install().canBeTranslucent = false;
    const fixture = new TranslucencyFixture();

    expect(fixture.readLoaded(40)).toEqual(TranslucencyState.opaque);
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
