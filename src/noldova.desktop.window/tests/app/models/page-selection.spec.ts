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

  function one(index: number): Element {
    const paragraph = blocks.children.item(index);
    if (paragraph === null)
      throw new Error(`There is no paragraph ${index}.`);
    return paragraph;
  }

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

  it("finds the element an event is on, also from its text, and none for the window itself", () => {
    const [text] = one(0).childNodes;

    expect([PageSelection.elementOf(text ?? null), PageSelection.elementOf(one(1)), PageSelection.elementOf(window)]).toEqual([one(0), one(1), null]);
  });

  it("is under the pointer on its own text, and not on text beside it", () => {
    page.style.cssText = "position: fixed; top: 40px; left: 40px; font: 16px/24px monospace;";
    const [first, second] = [...blocks.children].map(t => t.getBoundingClientRect());
    getSelection()?.selectAllChildren(one(0));
    const selection = PageSelection.in(document);

    expect([first, second].map(t => selection?.isAt(page, (t?.left ?? Number.NaN) + 12, (t?.top ?? Number.NaN) + 12))).toEqual([true, false]);
  });

  it("reads what the part around its start answers a copy with, asked once, and the text as its Markdown when the part gives no other", () => {
    const answers = [new Map([["text/plain", "one two\nhidden"]]), new Map([["text/plain", "one two\nhidden"], ["text/markdown", "**one** two\n\nhidden"]])];
    const asked: (EventTarget | null)[] = [];
    const read = answers.map(t => {
      const listening = new AbortController();
      page.addEventListener("copy", event => {
        asked.push(event.target);
        t.forEach((text, type) => event.clipboardData?.setData(type, text));
        event.preventDefault();
      }, { signal: listening.signal });
      getSelection()?.selectAllChildren(one(0));
      const selection = PageSelection.in(document);
      const texts = [selection?.readText(), selection?.readMarkdown()];
      listening.abort();
      return texts;
    });

    expect(read).toEqual([["one two\nhidden", "one two\nhidden"], ["one two\nhidden", "**one** two\n\nhidden"]]);
    expect(asked).toEqual([one(0), one(0)]);
  });

  it("asks the page's body when the whole document is selected, which starts in no element", () => {
    const listening = new AbortController();
    document.body.addEventListener("copy", event => {
      event.clipboardData?.setData("text/plain", "whole page");
      event.preventDefault();
    }, { signal: listening.signal });
    getSelection()?.setBaseAndExtent(document, 0, document, document.childNodes.length);
    const text = PageSelection.in(document)?.readText();
    listening.abort();

    expect(text).toBe("whole page");
  });

  it("reads the page when no part answers a copy: one that only looks, and one beside the selection", () => {
    const beside = document.createElement("div");
    page.append(beside);
    page.addEventListener("copy", event => event.clipboardData?.setData("text/plain", "unanswered"), { once: true });
    beside.addEventListener("copy", event => {
      event.clipboardData?.setData("text/plain", "beside");
      event.preventDefault();
    });
    getSelection()?.selectAllChildren(blocks);
    const looked = PageSelection.in(document);
    const read = [looked?.readText(), looked?.readMarkdown()];

    expect(read).toEqual([getSelection()?.toString(), "one two\n\nthree four"]);
  });

  it("reads nothing when the part answers with no text, never only the part of the selection that is drawn", () => {
    page.addEventListener("copy", event => event.preventDefault(), { once: true });
    getSelection()?.selectAllChildren(blocks);
    const selection = PageSelection.in(document);

    expect([selection?.readText(), selection?.readMarkdown()]).toEqual(["", ""]);
  });

  it("ends with its last line once every line is out of view, and with its element when it has no line", () => {
    page.style.cssText = "position: fixed; top: -400px; left: 40px; font: 16px/24px monospace;";
    getSelection()?.selectAllChildren(blocks);
    const above = PageSelection.in(document)?.lastShownLine();
    const last = document.createRange();
    last.selectNodeContents(one(1));
    one(0).replaceChildren(document.createElement("br"));
    getSelection()?.setBaseAndExtent(one(0), 0, one(0), 1);

    expect(above?.toJSON()).toEqual(last.getBoundingClientRect().toJSON());
    expect(PageSelection.in(document)?.lastShownLine().toJSON()).toEqual(one(0).getBoundingClientRect().toJSON());
  });
});
