/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { TestBed } from "@angular/core/testing";

import { ModuleState, ModuleStatus } from "@noldova/desktop.protocol";
import { DefaultTheme, ThemeMode } from "@noldova/ui.components.angular";
import { AppearanceFixture } from "@noldova/ui.components.angular/testing";

import { EmptyWindowComponent } from "../../../../src/app/components/empty-window/empty-window.component";
import { ModuleStatusService } from "../../../../src/app/services/module-status.service";
import { WindowPartHostService } from "../../../../src/app/services/window-part-host.service";
import { DomFixture } from "../../../fixtures/dom.fixture";
import { PreloadBridgeFixture } from "../../../fixtures/preload-bridge.fixture";
import { WindowPartHostFixture } from "../../../fixtures/window-part-host.fixture";

describe("EmptyWindowComponent", () => {
  let bridge: PreloadBridgeFixture;
  let parts: WindowPartHostFixture;

  beforeEach(() => {
    bridge = PreloadBridgeFixture.install();
    parts = new WindowPartHostFixture();
    TestBed.configureTestingModule({ providers: [{ provide: WindowPartHostService, useValue: parts }] });
    AppearanceFixture.apply();
  });

  afterEach(() => {
    AppearanceFixture.reset();
    PreloadBridgeFixture.remove();
  });

  function render(): HTMLElement {
    const fixture = TestBed.createComponent(EmptyWindowComponent);
    fixture.detectChanges();
    return DomFixture.host(fixture);
  }

  function linesOf(root: HTMLElement): readonly (string | null)[] {
    return [...root.querySelectorAll("p")].map(t => t.textContent);
  }

  it("shows the product name and that there are no modules, in muted text a small space apart", () => {
    const root = render();

    expect(linesOf(root)).toEqual(["Noldova Desktop Sample", "No modules"]);
    expect(getComputedStyle(root).color).toBe(AppearanceFixture.readColor(DefaultTheme.theme, ThemeMode.Light, "text-muted"));
    AppearanceFixture.expectLook(getComputedStyle(root).rowGap, DefaultTheme.theme, "space-1", "row-gap", "gap");
  });

  it("shows only the product name while the app has modules", () => {
    TestBed.inject(ModuleStatusService).set([new ModuleStatus("notes", "0.0.1", "Notes", "Used by the tests.", [], new Map(), ModuleState.Active, null)]);

    expect(linesOf(render())).toEqual(["Noldova Desktop Sample"]);
  });

  it("says that the window can't show its content and what the person can do, in an app of one window and of many", () => {
    parts.isContentMissing.set(true);
    const one = linesOf(render());
    bridge.isManyWindows = true;

    expect([one, linesOf(render())]).toEqual([
      ["This window can't show its content", "Quit Noldova Desktop Sample and open it again."],
      ["This window can't show its content", "Close it and open a new one. If that doesn't help, quit Noldova Desktop Sample and open it again."]
    ]);
  });
});
