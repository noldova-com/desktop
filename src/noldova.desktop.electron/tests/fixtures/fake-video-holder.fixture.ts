/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { FakeVideoRoot } from "./fake-video-root.fixture.js";

export class FakeVideoHolder {
  public readonly root: FakeVideoRoot;
  public readonly shadowRoot: FakeVideoRoot | null;

  public constructor(inside: object, isOpen: boolean) {
    this.root = new FakeVideoRoot(inside);
    this.shadowRoot = isOpen ? this.root : null;
  }
}
