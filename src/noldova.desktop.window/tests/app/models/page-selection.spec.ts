/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { PageSelection } from "../../../src/app/models/page-selection";

describe("PageSelection", () => {
  let page: HTMLElement;
  let blocks: HTMLElement;

  beforeEach(() => {
    page = document.createElement("div");
    blocks = document.createElement("div");
    blocks.style.display = "contents";
    blocks.append(...["one two", "three four"].map(t => {
      const paragraph = document.createElement("p");
      paragraph.textContent = t;
      return paragraph;
    }));
    page.append(blocks);
    document.body.append(page);
  });

  afterEach(() => {
    getSelection()?.removeAllRanges();
    document.documentElement.style.removeProperty("display");
    page.remove();
  });

  it("belongs to the nearest element around it that is drawn, or to the one it's in while the page isn't drawn", () => {
    getSelection()?.selectAllChildren(blocks);
    const drawn = PageSelection.in(document)?.element;
    document.documentElement.style.display = "none";

    expect([drawn, PageSelection.in(document)?.element]).toEqual([page, blocks]);
  });

  it("belongs to the page's body when it's over the whole document", () => {
    getSelection()?.setBaseAndExtent(document, 0, document, document.childNodes.length);

    expect(PageSelection.in(document)?.element).toBe(document.body);
  });
});
