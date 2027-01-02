/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { ArgumentException, ExceptionOptions } from "@noldova/context.exceptions";
import { JsonException, JsonReader } from "@noldova/context.json";

import { Resources } from "../resources.js";
import { DeveloperToolsFace } from "./developer-tools-face.js";

export class DeveloperToolsLook {
  public readonly colors: ReadonlyMap<string, string>;
  public readonly font: string;
  public readonly codeFont: string;
  public readonly faces: readonly DeveloperToolsFace[];

  public constructor(colors: ReadonlyMap<string, string>, font: string, codeFont: string, faces: readonly DeveloperToolsFace[]) {
    for (const name of Resources.developerToolsColors.keys())
      if (!Resources.colorPattern.test(colors.get(name) ?? String.empty))
        throw new ArgumentException(Resources.invalidColor, name);
    for (const [value, name] of [[font, Resources.fontField], [codeFont, Resources.codeFontField]] as const)
      if (!Resources.fontTextPattern.test(value))
        throw new ArgumentException(Resources.invalidFont, name);

    this.colors = colors;
    this.font = font;
    this.codeFont = codeFont;
    this.faces = faces;
  }

  public static fromJson(value: unknown): DeveloperToolsLook {
    const json = JsonReader.fromValue(value);
    const colors = json.readObject(Resources.colorsField);
    const read = new Map([...Resources.developerToolsColors.keys()].map(t => [t, colors.readString(t)]));
    const font = json.readString(Resources.fontField);
    const codeFont = json.readString(Resources.codeFontField);
    const faces = json.readObjectArray(Resources.facesField).map(t => DeveloperToolsFace.fromJson(t.toJson(), t.path));
    try {
      return new DeveloperToolsLook(read, font, codeFont, faces);
    }
    catch (error) {
      throw new JsonException(Resources.invalidDeveloperToolsLook, json.path, new ExceptionOptions(error));
    }
  }

  public get background(): string {
    return String(this.colors.get(Resources.panelColor));
  }

  public toStyles(): string {
    const colors = [...Resources.developerToolsColors]
      .flatMap(([name, variables]) => variables.map(t => Resources.formatStyle(t, String(this.colors.get(name)))));
    const overlay = Resources.formatOverlay(String(this.colors.get(Resources.textColor)));
    const overlays = Resources.developerToolsOverlays.map(t => Resources.formatStyle(t, overlay));
    const fonts = Resources.developerToolsFonts.map(t => Resources.formatStyle(t, this.font));
    const codeFonts = Resources.developerToolsCodeFonts.map(t => Resources.formatStyle(t, this.codeFont));
    const sizes = Resources.developerToolsCodeSizes.map(t => Resources.formatStyle(t, Resources.developerToolsCodeSize));
    return Resources.formatDeveloperToolsStyles([...colors, ...overlays, ...fonts, ...codeFonts, ...sizes]);
  }
}
