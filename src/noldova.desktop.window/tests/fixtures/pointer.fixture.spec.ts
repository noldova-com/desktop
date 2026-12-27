/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { PointerFixture } from "./pointer.fixture";

describe("PointerFixture", () => {
  it("puts the pointer on a place of the page, and takes it off the page again", async () => {
    const box = document.body.appendChild(document.createElement("div"));
    box.style.cssText = "position: fixed; left: 300px; top: 200px; width: 100px; height: 100px;";
    try {
      const states = [box.matches(":hover")];
      await PointerFixture.moveToAsync(350, 250);
      await expect.poll(() => box.matches(":hover")).toBe(true);
      await PointerFixture.leavePageAsync();
      await expect.poll(() => box.matches(":hover")).toBe(false);
      states.push(document.documentElement.matches(":hover"));

      expect(states).toEqual([false, false]);
    }
    finally {
      box.remove();
    }
  });
});
