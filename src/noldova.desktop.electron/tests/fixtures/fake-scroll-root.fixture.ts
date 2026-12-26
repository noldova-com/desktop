/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { FakeScrollElement } from "./fake-scroll-element.fixture.js";

export class FakeScrollRoot {
  public readonly host: FakeScrollElement | undefined;
  public readonly listeners: ((event: object) => void)[] = [];

  public constructor(host?: FakeScrollElement) {
    this.host = host;
  }

  public addEventListener(_type: string, listener: (event: object) => void): void {
    this.listeners.push(listener);
  }
}
