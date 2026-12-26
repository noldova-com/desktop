/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { FakeScrollRoot } from "./fake-scroll-root.fixture.js";

export class FakeScrollElement {
  public readonly clientWidth: number = 500;
  public readonly scrollWidth: number;
  public readonly overflowX: string;
  public readonly parentElement: FakeScrollElement | null;
  public assignedSlot: FakeScrollElement | null = null;
  public direction: string = "ltr";
  public overscrollBehaviorX: string = "auto";
  public root: FakeScrollRoot = new FakeScrollRoot();
  public scrollLeft: number = 0;

  public constructor(scrollWidth: number, overflowX: string, parentElement: FakeScrollElement | null = null) {
    this.scrollWidth = scrollWidth;
    this.overflowX = overflowX;
    this.parentElement = parentElement;
  }

  public getRootNode(): FakeScrollRoot {
    return this.root;
  }
}
