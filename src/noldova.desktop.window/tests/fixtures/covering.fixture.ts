/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { OverlayContainer } from "@angular/cdk/overlay";
import { TestBed } from "@angular/core/testing";

export class CoveringFixture {
  public readonly cover: HTMLElement | null;
  public readonly isLast: boolean;
  public readonly isInert: boolean;
  public readonly isHit: boolean;

  public constructor(cover: HTMLElement | null, isLast: boolean, isInert: boolean, isHit: boolean) {
    this.cover = cover;
    this.isLast = isLast;
    this.isInert = isInert;
    this.isHit = isHit;
  }

  public static read(dialog: HTMLElement): CoveringFixture {
    const container = TestBed.inject(OverlayContainer).getContainerElement();
    const cover = container.querySelector<HTMLElement>(".nol-window-covering");
    const host = [...container.children].find(t => t.contains(dialog));
    const box = dialog.getBoundingClientRect();
    const hit = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
    return new CoveringFixture(cover, !Object.isNull(cover) && container.lastElementChild?.contains(cover) === true, host?.hasAttribute("inert") === true,
      !Object.isNull(cover) && cover.contains(hit));
  }
}
