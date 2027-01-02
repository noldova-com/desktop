/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";

import { WindowNotMovableException } from "../exceptions/window-not-movable.exception.ts";

export interface IPoint {
  readonly x: number;
  readonly y: number;
}

export interface IRectangle extends IPoint {
  readonly width: number;
  readonly height: number;
}

export class OffCursorPlacement {
  private static readonly ROUNDED_CLEARANCE: number = 8;

  public static contains(bounds: IRectangle, cursor: IPoint, clearance: number = 0): boolean {
    return cursor.x >= bounds.x - clearance && cursor.y >= bounds.y - clearance && cursor.x < bounds.x + bounds.width + clearance && cursor.y < bounds.y + bounds.height + clearance;
  }

  public static candidates(bounds: IRectangle, cursor: IPoint, clearance: number = 0): readonly IRectangle[] {
    const shifts: readonly IPoint[] = [
      { x: cursor.x + 1 + clearance - bounds.x, y: 0 },
      { x: cursor.x - clearance - bounds.x - bounds.width, y: 0 },
      { x: 0, y: cursor.y + 1 + clearance - bounds.y },
      { x: 0, y: cursor.y - clearance - bounds.y - bounds.height }
    ];
    return shifts
      .toSorted((a, b) => Math.abs(a.x) + Math.abs(a.y) - Math.abs(b.x) - Math.abs(b.y))
      .map(t => ({ ...bounds, x: bounds.x + t.x, y: bounds.y + t.y }));
  }

  public static fits(bounds: IRectangle, displays: readonly IRectangle[]): boolean {
    return displays.some(t => bounds.x >= t.x && bounds.y >= t.y && bounds.x + bounds.width <= t.x + t.width && bounds.y + bounds.height <= t.y + t.height);
  }

  public static isFittingOnly(platform: string, environment: Readonly<Record<string, string | undefined>>): boolean {
    return platform === "linux" && (environment["XDG_CURRENT_DESKTOP"] ?? String.empty) !== String.empty;
  }

  public static clearanceOn(platform: string): number {
    return platform === "linux" ? 0 : OffCursorPlacement.ROUNDED_CLEARANCE;
  }

  public static async placeAsync(bounds: IRectangle, cursor: IPoint, displays: readonly IRectangle[], moveAsync: (target: IRectangle) => Promise<IRectangle>,
    fittingOnly: boolean, clearance: number = 0): Promise<IRectangle> {
    if (!OffCursorPlacement.contains(bounds, cursor, clearance))
      return bounds;
    const attempts: string[] = [];
    const candidates = OffCursorPlacement.candidates(bounds, cursor, clearance);
    const fitting = candidates.filter(t => OffCursorPlacement.fits(t, displays));
    for (const target of fittingOnly ? fitting : [...fitting, ...candidates.filter(t => !OffCursorPlacement.fits(t, displays))]) {
      const actual = await moveAsync(target);
      if (!OffCursorPlacement.contains(actual, cursor, clearance))
        return actual;
      attempts.push(`${OffCursorPlacement.describe(target)} became ${OffCursorPlacement.describe(actual)}`);
    }
    if (attempts.length > 0)
      await moveAsync(bounds);
    throw new WindowNotMovableException(OffCursorPlacement.describe(bounds), `${cursor.x},${cursor.y}`, attempts, displays.map(t => OffCursorPlacement.describe(t)));
  }

  public static describe(bounds: IRectangle): string {
    return `${bounds.x},${bounds.y} ${bounds.width}x${bounds.height}`;
  }
}
