/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { TestBed } from "@angular/core/testing";

import { DocumentTab } from "../../../src/app/models/layout/document-tab";
import { ViewTab } from "../../../src/app/models/layout/view-tab";
import { WindowTranslucencyService } from "../../../src/app/services/window-translucency.service";
import { PreloadBridgeFixture } from "../../fixtures/preload-bridge.fixture";

describe("WindowTranslucencyService", () => {
  afterEach(() => PreloadBridgeFixture.remove());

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
