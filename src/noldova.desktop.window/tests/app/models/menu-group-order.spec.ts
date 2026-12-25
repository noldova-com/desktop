/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { MenuGroup } from "../../../src/app/models/menu-group";
import { MenuGroupOrder } from "../../../src/app/models/menu-group-order";

describe("MenuGroupOrder", () => {
  const group = (name: string, after: string | null = null, before: string | null = null): MenuGroup => MenuGroup.dynamic(`notes.${name}`, "notes.tools", false, after, before);
  const order = (...groups: readonly MenuGroup[]): string => MenuGroupOrder.of(groups).map(t => t.name.slice("notes.".length)).join(" ");

  it("keeps groups that name no other in their order", () => {
    expect(order(group("a"), group("b"), group("c"))).toBe("a b c");
  });

  it("puts a group right after or before the one it names, and several beside one in their own order", () => {
    expect(order(group("a"), group("b"), group("x", "notes.a"), group("y", "notes.a"))).toBe("a x y b");
    expect(order(group("a"), group("b"), group("x", null, "notes.b"), group("y", null, "notes.b"))).toBe("a x y b");
  });

  it("follows a group that names one which itself names another, whichever comes first", () => {
    expect(order(group("x", "notes.y"), group("y", "notes.a"), group("a"), group("b"))).toBe("a y x b");
    expect(order(group("a"), group("b"), group("x", "notes.a"), group("z", "notes.x"), group("y", "notes.a"))).toBe("a x z y b");
  });

  it("keeps groups after the same one in their order when a group stands before the first of them, or after the last before one", () => {
    expect(order(group("a"), group("x", "notes.a"), group("z", null, "notes.x"), group("y", "notes.a"), group("b"))).toBe("a z x y b");
    expect(order(group("a"), group("b"), group("x", null, "notes.b"), group("z", "notes.x"), group("y", null, "notes.b"))).toBe("a x z y b");
  });

  it("puts a group that names one the place doesn't have last", () => {
    expect(order(group("x", "notes.gone"), group("a"), group("y", null, "notes.gone"), group("b"))).toBe("a b x y");
  });

  it("puts the shell's last group after the modules' groups, with a group that names it beside it", () => {
    const about = MenuGroup.dynamic("desktop.about", "notes.tools", false);

    expect(MenuGroupOrder.of([group("a"), about, group("b"), group("x", null, "desktop.about"), group("y", "notes.gone")]).map(t => t.name))
      .toEqual(["notes.a", "notes.b", "notes.y", "notes.x", "desktop.about"]);
  });

  it("keeps each of the shell's last groups last when a module's group asks to stand after it, or after one that does", () => {
    for (const name of ["desktop.about", "desktop.quit"]) {
      const last = MenuGroup.dynamic(name, "notes.tools", false);

      expect(MenuGroupOrder.of([last, group("a"), group("x", name), group("y", "notes.x"), group("z", null, name)]).map(t => t.name))
        .toEqual(["notes.a", "notes.z", "notes.x", "notes.y", name]);
    }
  });

  it("counts a group as part of the one it stands next to, through others too, and one that names none, or one the place doesn't have, as its own", () => {
    const parts = MenuGroupOrder.partsOf([group("a"), group("x", "notes.a"), group("y", null, "notes.x"), group("b"), group("z", "notes.gone")]);

    expect([...parts]).toEqual([["notes.a", "notes.a"], ["notes.x", "notes.a"], ["notes.y", "notes.a"], ["notes.b", "notes.b"], ["notes.z", "notes.z"]]);
  });
});
