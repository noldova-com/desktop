/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { DockTurn } from "../../../../src/app/models/layout/dock-turn";

describe("DockTurn", () => {
  it("covers the whole dock unless told less, and never less than nothing or more than all", () => {
    expect([new DockTurn(true).cover, new DockTurn(false, 0.4).cover, new DockTurn(false, -1).cover, new DockTurn(false, 2).cover]).toEqual([1, 0.4, 0, 1]);
    expect([new DockTurn(true).isHiding, new DockTurn(false).isHiding]).toEqual([true, false]);
  });
});
