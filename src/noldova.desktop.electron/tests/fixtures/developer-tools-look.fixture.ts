/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { JsonObject, JsonValue } from "@noldova/context.json";

import { DeveloperToolsLook } from "../../src/models/developer-tools-look.js";
import { Resources } from "../../src/resources.js";

export class DeveloperToolsLookFixture {
  public static createJson(changes: Readonly<Record<string, JsonValue>> = {}, panel: string = "rgb(16, 32, 48)"): JsonObject {
    const colors = Object.fromEntries([...Resources.developerToolsColors.keys()].map(t => [t, t === "panel" ? panel : "rgba(200, 100, 50, 0.5)"]));
    return {
      colors,
      font: "\"Garden Sans\", sans-serif",
      codeFont: "\"Garden Mono\", monospace",
      faces: [{ family: "Garden Sans", weight: "100 900", style: "normal", address: "app://sample/garden-sans.woff2" }],
      ...changes
    };
  }

  public static create(panel?: string): DeveloperToolsLook {
    return DeveloperToolsLook.fromJson(DeveloperToolsLookFixture.createJson({}, panel));
  }
}
