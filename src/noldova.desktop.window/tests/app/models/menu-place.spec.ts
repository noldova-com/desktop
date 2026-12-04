/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { ArgumentException } from "@noldova/context.exceptions";

import { MenuPlace } from "../../../src/app/models/menu-place";

describe("MenuPlace", () => {
  it("refuses an invalid name, a blank title and a blank icon, and keeps an icon it is given", () => {
    expect(() => new MenuPlace("tools", "Notes", false)).toThrowError(ArgumentException);
    expect(() => new MenuPlace("notes.tools", " ", false)).toThrowError(ArgumentException);
    expect(() => new MenuPlace("notes.tools", "Notes", false, " ")).toThrowError(ArgumentException);
    expect(new MenuPlace("notes.tools", "Notes", false, "build").icon).toBe("build");
  });

  it("takes the letter or digit after the first & as its access key and shows the title without it, && as one &, and keeps any other &", () => {
    const of = (title: string): readonly [string, string | null] => {
      const place = new MenuPlace("notes.tools", title, true);
      return [place.title, place.accessKey];
    };

    expect([of("&File"), of("Too&ls"), of("Save && &Run"), of("&A &B"), of("Notes"), of("R&& D"), of("Tail&"), of("Search & replace"), of("&&&2 up")]).toEqual([
      ["File", "f"], ["Tools", "l"], ["Save & Run", "r"], ["A B", "a"], ["Notes", null], ["R& D", null], ["Tail&", null], ["Search & replace", null], ["&2 up", "2"]
    ]);
  });
});
