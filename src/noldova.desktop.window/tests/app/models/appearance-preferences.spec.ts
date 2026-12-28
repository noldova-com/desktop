/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { FontChoice, ModePreference } from "@noldova/ui.components.angular";
import type { JsonValue } from "@noldova/context.json";

import { AppearancePreferences } from "../../../src/app/models/appearance-preferences";

class AppearanceValuesFixture {
  private readonly values: Readonly<Record<string, JsonValue>>;

  public constructor(values: Readonly<Record<string, JsonValue>>) {
    this.values = values;
  }

  public readWith(name: string, value?: JsonValue): AppearancePreferences | null {
    return AppearancePreferences.fromSettings(t => t === name ? value : this.values[t]);
  }
}

describe("AppearancePreferences", () => {
  const values: Record<string, JsonValue> = {
    "desktop.theme": "desktop.default",
    "desktop.mode": "Dark",
    "desktop.interfaceFont": "System",
    "desktop.codeFont": "Noldova",
    "desktop.panelSize": 15,
    "desktop.messageSize": 16,
    "desktop.codeSize": 12
  };

  it("reads the appearance settings, writes them under their names and reads them back", () => {
    const preferences = AppearancePreferences.fromSettings(name => values[name]);
    const again = AppearancePreferences.fromJson(preferences?.toJson());

    expect([preferences?.theme, preferences?.mode, preferences?.typography.interfaceFont, preferences?.typography.panelSize, preferences?.typography.codeSize])
      .toEqual(["desktop.default", ModePreference.Dark, FontChoice.System, 15, 12]);
    expect(preferences?.toJson()).toEqual({ ...values, "desktop.windowOpacity": 100, "desktop.windowBlur": true });
    expect(preferences?.equals(again ?? null)).toBe(true);
    expect(preferences?.equals(null)).toBe(false);
    expect(preferences?.equals(AppearancePreferences.fromSettings(name => name === "desktop.mode" ? "Light" : values[name]))).toBe(false);
  });

  it("reads the window opacity with the appearance, 100 when the app offers none, and tells two opacities apart", () => {
    const faded = AppearancePreferences.fromSettings(name => name === "desktop.windowOpacity" ? 60 : values[name]);
    const stored = AppearancePreferences.fromJson({ ...values, "desktop.windowOpacity": 35 });

    expect([faded?.windowOpacity, faded?.toJson()["desktop.windowOpacity"], stored?.windowOpacity, AppearancePreferences.fromJson(values)?.windowOpacity]).toEqual([60, 60, 35, 100]);
    expect(faded?.equals(AppearancePreferences.fromSettings(name => values[name]))).toBe(false);
    expect([AppearancePreferences.fromSettings(name => name === "desktop.windowOpacity" ? "60" : values[name])?.windowOpacity, AppearancePreferences.fromJson({ ...values, "desktop.windowOpacity": "60" })])
      .toEqual([100, null]);
  });

  it("reads whether the window blurs with the appearance, on when the app offers no choice, and tells the two apart", () => {
    const clear = AppearancePreferences.fromSettings(name => name === "desktop.windowBlur" ? false : values[name]);
    const stored = AppearancePreferences.fromJson(clear?.toJson());

    expect([clear?.hasWindowBlur, stored?.hasWindowBlur, AppearancePreferences.fromJson(values)?.hasWindowBlur]).toEqual([false, false, true]);
    expect(clear?.equals(AppearancePreferences.fromSettings(name => values[name]))).toBe(false);
    expect([AppearancePreferences.fromSettings(name => name === "desktop.windowBlur" ? "no" : values[name])?.hasWindowBlur, AppearancePreferences.fromJson({ ...values, "desktop.windowBlur": "no" })])
      .toEqual([true, null]);
  });

  it("reads nothing from values that are missing, of another type, not a choice, out of range or not an object", () => {
    const fixture = new AppearanceValuesFixture(values);

    expect([
      fixture.readWith("desktop.theme"),
      fixture.readWith("desktop.theme", 1),
      fixture.readWith("desktop.mode", "Sepia"),
      fixture.readWith("desktop.codeFont", "Comic"),
      fixture.readWith("desktop.panelSize", "15"),
      fixture.readWith("desktop.messageSize", 30),
      AppearancePreferences.fromJson(["Dark"]),
      AppearancePreferences.fromJson(null)
    ]).toEqual([null, null, null, null, null, null, null, null]);
  });
});
