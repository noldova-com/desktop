/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { FakeWindowPartContext } from "@noldova/desktop.window/testing";

export class FakeRaiser {
  public readonly name: string;
  public readonly expected: string;
  public readonly listen: (context: FakeWindowPartContext, listener: () => void) => () => void;
  public readonly raise: (context: FakeWindowPartContext) => void;

  public constructor(name: string, expected: string, listen: (context: FakeWindowPartContext, listener: () => void) => () => void, raise: (context: FakeWindowPartContext) => void) {
    this.name = name;
    this.expected = expected;
    this.listen = listen;
    this.raise = raise;
  }
}
