/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { DomFixture } from "./dom.fixture";

export class UnlimitedPlacement {
  public readonly after: number;
  public readonly below: number;
  public readonly start: number;
  public readonly centre: number;
  public readonly opacity: string;
  public readonly fits: boolean;

  public constructor(after: number, below: number, start: number, centre: number, opacity: string, fits: boolean) {
    this.after = after;
    this.below = below;
    this.start = start;
    this.centre = centre;
    this.opacity = opacity;
    this.fits = fits;
  }

  public static of(row: HTMLElement, number: string, faded: string): UnlimitedPlacement {
    const control = DomFixture.one(row, ".nol-setting-row-control");
    const shown = DomFixture.one(row, number).getBoundingClientRect();
    const box = DomFixture.one(row, "nol-checkbox").getBoundingClientRect();
    return new UnlimitedPlacement(Math.round(box.left - shown.right), Math.round(box.top - shown.bottom), Math.round(box.left - control.getBoundingClientRect().left),
      Math.round(box.top + box.height / 2 - (shown.top + shown.height / 2)), getComputedStyle(DomFixture.one(row, faded)).opacity, control.scrollWidth <= control.clientWidth);
  }
}
