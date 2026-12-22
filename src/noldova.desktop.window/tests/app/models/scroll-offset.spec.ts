/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { ScrollOffset } from "../../../src/app/models/scroll-offset";

describe("ScrollOffset", () => {
  let root: HTMLElement;

  beforeEach(() => {
    root = document.createElement("div");
    root.style.cssText = "width: 100px; height: 100px; overflow: auto";
    root.innerHTML = "<div style=\"width: 400px; height: 400px\"></div>";
    document.body.append(root);
  });

  afterEach(() => root.remove());

  it("reads an element's offsets and puts them back once the page has dropped them", () => {
    root.scrollTop = 40;
    root.scrollLeft = 30;

    const offset = ScrollOffset.of(root);
    root.remove();
    document.body.append(root);
    const lost = [root.scrollTop, root.scrollLeft];
    offset.restore();

    expect([offset.element, offset.top, offset.left]).toEqual([root, 40, 30]);
    expect(lost).toEqual([0, 0]);
    expect([root.scrollTop, root.scrollLeft]).toEqual([40, 30]);
  });

  it("is lost once an element scrolled down, sideways or both stands at its start on both axes, and never when it was noted at its start", () => {
    const isLostAt = (top: number, left: number): boolean => {
      root.scrollTop = top;
      root.scrollLeft = left;
      return [down, sideways, both].every(t => t.isLost);
    };
    const down = new ScrollOffset(root, 40, 0);
    const sideways = new ScrollOffset(root, 0, 30);
    const both = new ScrollOffset(root, 40, 30);

    expect([isLostAt(0, 0), isLostAt(10, 0), isLostAt(0, 10)]).toEqual([true, false, false]);
    expect(new ScrollOffset(root, 0, 0).isLost).toBe(false);
  });

  it("is reached once an element stands less than a pixel from it on both axes", () => {
    root.scrollTop = 40;
    root.scrollLeft = 30;

    const reached = [new ScrollOffset(root, 40, 30), new ScrollOffset(root, 40.4, 29.6), new ScrollOffset(root, 41, 30), new ScrollOffset(root, 39, 30),
      new ScrollOffset(root, 40, 31), new ScrollOffset(root, 40, 29)].map(t => t.isReached);

    expect(reached).toEqual([true, true, false, false, false, false]);
  });
});
