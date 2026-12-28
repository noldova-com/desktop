/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { ArgumentException, ArgumentOutOfRangeException, ExceptionOptions } from "@noldova/context.exceptions";
import { JsonException, type JsonObject, JsonReader } from "@noldova/context.json";

import { Resources } from "../resources.js";

export class WindowAppearance {
  public readonly background: string;
  public readonly titleBar: string;
  public readonly titleBarText: string;
  public readonly titleBarHeight: number;
  public readonly isTranslucent: boolean;
  public readonly isBlurred: boolean;

  public constructor(background: string, titleBar: string, titleBarText: string, titleBarHeight: number, isTranslucent: boolean = false, isBlurred: boolean = true) {
    WindowAppearance.requireColor(background, Resources.backgroundField);
    WindowAppearance.requireColor(titleBar, Resources.titleBarField);
    WindowAppearance.requireColor(titleBarText, Resources.titleBarTextField);
    ArgumentOutOfRangeException.throwIfNotPositiveInteger(titleBarHeight, Resources.titleBarHeightField);

    this.background = background;
    this.titleBar = titleBar;
    this.titleBarText = titleBarText;
    this.titleBarHeight = titleBarHeight;
    this.isTranslucent = isTranslucent;
    this.isBlurred = isBlurred;
  }

  public static fromJson(value: unknown): WindowAppearance {
    const json = JsonReader.fromValue(value);
    const background = json.readString(Resources.backgroundField);
    const titleBar = json.readString(Resources.titleBarField);
    const titleBarText = json.readString(Resources.titleBarTextField);
    const titleBarHeight = json.readInteger(Resources.titleBarHeightField);
    const isTranslucent = json.hasField(Resources.translucentField) && json.readBoolean(Resources.translucentField);
    const isBlurred = !json.hasField(Resources.blurredField) || json.readBoolean(Resources.blurredField);
    try {
      return new WindowAppearance(background, titleBar, titleBarText, titleBarHeight, isTranslucent, isBlurred);
    }
    catch (error) {
      throw new JsonException(Resources.invalidAppearance, json.path, new ExceptionOptions(error));
    }
  }

  public toJson(): JsonObject {
    return {
      [Resources.backgroundField]: this.background,
      [Resources.titleBarField]: this.titleBar,
      [Resources.titleBarTextField]: this.titleBarText,
      [Resources.titleBarHeightField]: this.titleBarHeight,
      [Resources.translucentField]: this.isTranslucent,
      [Resources.blurredField]: this.isBlurred
    };
  }

  private static requireColor(value: string, name: string): void {
    if (!Resources.colorPattern.test(value))
      throw new ArgumentException(Resources.invalidColor, name);
  }
}
