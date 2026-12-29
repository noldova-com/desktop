/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { PageSheets } from "../../../src/app/models/page-sheets";

describe("PageSheets", () => {
  const added: HTMLLinkElement[] = [];

  afterEach(() => {
    for (const link of added.splice(0)) {
      URL.revokeObjectURL(link.href);
      document.head.querySelectorAll(`link[href="${link.href}"]`).forEach(t => t.remove());
    }
  });

  async function addAsync(css: string): Promise<HTMLLinkElement> {
    const link = document.createElement("link");
    link.rel = "stylesheet";
    link.href = URL.createObjectURL(new Blob([css], { type: "text/css" }));
    const ended = new Promise<void>(resolve => link.addEventListener("load", () => resolve(), { once: true }));
    added.push(link);
    document.head.append(link);
    await ended;
    return link;
  }

  const shown = (link: HTMLLinkElement): HTMLLinkElement[] => [...document.head.querySelectorAll<HTMLLinkElement>(`link[href="${link.href}"]`)];

  it("asks once more for a style sheet the page has no rules of, in its own place, and leaves the others", async () => {
    const lost = await addAsync("");
    const whole = await addAsync(".page-sheet { color: red; }");

    const count = await PageSheets.askForLostAsync();

    const [again, ...more] = shown(lost);
    expect([count, again === lost, again?.sheet === null, more.length]).toEqual([1, false, false, 0]);
    expect(again?.nextElementSibling).toBe(whole);
    expect(shown(whole)).toEqual([whole]);
  });

  it("asks once more for a style sheet whose rules the browser keeps from the page, as it does for one that failed", async () => {
    const lost = await addAsync(".page-sheet { color: red; }");
    if (lost.sheet === null)
      throw new Error("The style sheet has loaded, so the page has it.");
    vi.spyOn(lost.sheet, "cssRules", "get").mockImplementation(() => {
      throw new DOMException("Cannot access rules", "SecurityError");
    });

    await PageSheets.askForLostAsync();

    expect(shown(lost).map(t => [t === lost, t.sheet?.cssRules.length])).toEqual([[false, 1]]);
  });

  it("goes on when the style sheet fails again, and asks for none that is turned off", async () => {
    const lost = await addAsync("");
    const off = await addAsync("");
    off.disabled = true;
    URL.revokeObjectURL(lost.href);

    await PageSheets.askForLostAsync();

    expect(shown(lost).map(t => t === lost)).toEqual([false]);
    expect(shown(off)).toEqual([off]);
  });
});
