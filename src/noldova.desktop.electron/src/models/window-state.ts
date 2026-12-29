/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { ArgumentException, ArgumentOutOfRangeException, ExceptionOptions } from "@noldova/context.exceptions";
import { JsonException, type JsonObject, JsonReader } from "@noldova/context.json";

import { Resources } from "../resources.js";
import { ScreenArea } from "./screen-area.js";

export class WindowState {
  public readonly x: number | null;
  public readonly y: number | null;
  public readonly width: number;
  public readonly height: number;
  public readonly isMaximized: boolean;

  public constructor(x: number | null, y: number | null, width: number, height: number, isMaximized: boolean) {
    if (Object.isNull(x) !== Object.isNull(y))
      throw new ArgumentException(Resources.positionPairMessage, Resources.xField);
    if (!Object.isNull(x) && !Number.isInteger(x))
      throw new ArgumentOutOfRangeException(Resources.xField, x);
    if (!Object.isNull(y) && !Number.isInteger(y))
      throw new ArgumentOutOfRangeException(Resources.yField, y);
    if (!Number.isInteger(width) || width < Resources.windowMinimumWidth)
      throw new ArgumentOutOfRangeException(Resources.widthField, width, Resources.formatWindowSize(Resources.widthField, Resources.windowMinimumWidth));
    if (!Number.isInteger(height) || height < Resources.windowMinimumHeight)
      throw new ArgumentOutOfRangeException(Resources.heightField, height, Resources.formatWindowSize(Resources.heightField, Resources.windowMinimumHeight));

    this.x = x;
    this.y = y;
    this.width = width;
    this.height = height;
    this.isMaximized = isMaximized;
  }

  public static createDefault(area: ScreenArea): WindowState {
    return new WindowState(null, null, WindowState.shareOf(Resources.windowWidth, area.width, Resources.windowMinimumWidth),
      WindowState.shareOf(Resources.windowHeight, area.height, Resources.windowMinimumHeight), false);
  }

  public static cascadeFrom(source: ScreenArea, workAreas: readonly ScreenArea[], primary: ScreenArea): WindowState {
    const area = WindowState.mostOverlapped(workAreas, source.x, source.y, source.width, source.height) ?? primary;
    const width = Math.max(Resources.windowMinimumWidth, Math.min(source.width, area.width));
    const height = Math.max(Resources.windowMinimumHeight, Math.min(source.height, area.height));
    const x = source.x + Resources.windowCascadeStep;
    const y = source.y + Resources.windowCascadeStep;
    return new WindowState(x + width > area.x + area.width ? area.x : x, y + height > area.y + area.height ? area.y : y, width, height, false);
  }

  public static fromJson(value: unknown): WindowState {
    const json = JsonReader.fromValue(value);
    const x = json.readNullableInteger(Resources.xField);
    const y = json.readNullableInteger(Resources.yField);
    const width = Math.max(Resources.windowMinimumWidth, json.readInteger(Resources.widthField));
    const height = Math.max(Resources.windowMinimumHeight, json.readInteger(Resources.heightField));
    const isMaximized = json.readBoolean(Resources.maximizedField);
    try {
      return new WindowState(x, y, width, height, isMaximized);
    }
    catch (error) {
      throw new JsonException(Resources.invalidWindowState, json.path, new ExceptionOptions(error));
    }
  }

  public placeOn(workAreas: readonly ScreenArea[], primary: ScreenArea): ScreenArea {
    const { x, y } = this;
    if (Object.isNull(x) || Object.isNull(y))
      return this.centerOn(primary);
    const shown = WindowState.mostOverlapped(workAreas, x, y, this.width, this.height);
    if (Object.isNull(shown))
      return this.centerOn(primary);
    if (!shown.fits(this.width, this.height))
      return this.centerOn(shown);
    if (this.isInReach(workAreas))
      return new ScreenArea(x, y, this.width, this.height);
    return new ScreenArea(WindowState.within(x, shown.x, shown.x + shown.width - this.width), WindowState.within(y, shown.y, shown.y + shown.height - this.height),
      this.width, this.height);
  }

  public isInReach(workAreas: readonly ScreenArea[]): boolean {
    const { x, y } = this;
    return !Object.isNull(x) && !Object.isNull(y) && workAreas.some(t => t.overlapArea(x, y, this.width, 1) >= Resources.windowRowReach);
  }

  public toJson(): JsonObject {
    return {
      [Resources.xField]: this.x,
      [Resources.yField]: this.y,
      [Resources.widthField]: this.width,
      [Resources.heightField]: this.height,
      [Resources.maximizedField]: this.isMaximized
    };
  }

  private static within(value: number, lowest: number, highest: number): number {
    return Math.min(Math.max(value, lowest), highest);
  }

  private static shareOf(size: number, available: number, minimum: number): number {
    return Math.max(minimum, Math.min(size, Math.floor(available * Resources.windowAreaShare)));
  }

  private centerOn(area: ScreenArea): ScreenArea {
    const isFitting = area.fits(this.width, this.height);
    const width = isFitting ? this.width : WindowState.shareOf(this.width, area.width, Resources.windowMinimumWidth);
    const height = isFitting ? this.height : WindowState.shareOf(this.height, area.height, Resources.windowMinimumHeight);
    return new ScreenArea(area.x + Math.floor((area.width - width) / 2), area.y + Math.floor((area.height - height) / 2), width, height);
  }

  private static mostOverlapped(workAreas: readonly ScreenArea[], x: number, y: number, width: number, height: number): ScreenArea | null {
    let shown: ScreenArea | null = null;
    let most = 0;
    for (const area of workAreas) {
      const shared = area.overlapArea(x, y, width, height);
      if (shared > most) {
        shown = area;
        most = shared;
      }
    }
    return shown;
  }
}
