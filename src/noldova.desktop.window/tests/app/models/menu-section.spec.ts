/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { JsonObject } from "@noldova/context.json";

import { MenuCheck } from "../../../src/app/enums/menu-check";
import { CommandRow } from "../../../src/app/models/command-row";
import type { MenuLine } from "../../../src/app/models/menu-line";
import { MenuSection } from "../../../src/app/models/menu-section";
import { NoteRow } from "../../../src/app/models/note-row";
import { SubmenuRow } from "../../../src/app/models/submenu-row";

describe("MenuSection", () => {
  it("holds a group's rows in a copy of their order", () => {
    const rows = [new CommandRow("notes.newNote", {}, "New note", null, null, true, MenuCheck.None, false), new SubmenuRow("notes.templates", "Templates")];
    const section = new MenuSection("notes.create", rows);
    rows.pop();

    expect(section.group).toBe("notes.create");
    expect(section.rows.map(t => t.title)).toEqual(["New note", "Templates"]);
  });

  it("keeps notes in their order among its entries and out of its rows, also once joined", () => {
    const row = new CommandRow("notes.newNote", {}, "New note", null, null, true, MenuCheck.None, false);
    const note = new NoteRow("No notes yet");
    const sections = [new MenuSection("notes.create", [note, row]), new MenuSection("notes.more", [note])];
    const [joined] = MenuSection.join(sections, new Map([["notes.more", "notes.create"]]));

    expect(joined?.entries).toEqual([note, row, note]);
    expect(joined?.rows).toEqual([row]);
  });

  it("gives each entry a key of its own that stays when a note or another row comes or goes", () => {
    const row = (week: number): CommandRow => new CommandRow("notes.show", { week }, "Show", null, null, true, MenuCheck.None, false);
    const alone = new MenuSection("notes.recent", [row(1), row(2)]);
    const more = new SubmenuRow("notes.show", "More");
    const beside = new MenuSection("notes.recent", [new NoteRow("Loading"), row(1), row(1), new NoteRow("Older"), row(2), more]);
    const keys = beside.lines.map(t => t.key);

    expect(new Set(keys).size).toBe(6);
    expect([keys[1], keys[4]]).toEqual(alone.lines.map(t => t.key));
    expect(beside.lines.map(t => t.entry)).toEqual(beside.entries);
  });

  it("keeps an entry's key, whichever groups of its part show beside it, and sets each later section apart", () => {
    const row = (title: string): CommandRow => new CommandRow("notes.newNote", {}, title, null, null, true, MenuCheck.None, false);
    const before = new MenuSection("notes.recent", [new NoteRow("Loading")]);
    const middle = new MenuSection("notes.more", [row("More")]);
    const after = new MenuSection("notes.create", [row("New note")]);
    const parts = new Map([["notes.recent", "notes.page"], ["notes.create", "notes.page"]]);
    const shown = (...sections: readonly MenuSection[]): readonly MenuLine[] => MenuSection.linesOf(MenuSection.join(sections, parts));

    expect(new Set([shown(after), shown(before, after), shown(before, middle, after)].map(t => t.at(-1)?.key)).size).toBe(1);
    expect(new Set(shown(before, middle, after).map(t => t.key)).size).toBe(3);
    expect(shown(before, after).map(t => t.isApart)).toEqual([false, false]);
    expect(shown(before, middle, after).map(t => t.isApart)).toEqual([false, true, true]);
  });

  it("keeps each entry's key, whichever other entries of its joined section are left out", () => {
    const row = (title: string): CommandRow => new CommandRow("notes.newNote", {}, title, null, null, true, MenuCheck.None, false);
    const note = new NoteRow("Loading");
    const [first, second] = [row("First"), row("Second")];
    const parts = new Map([["notes.recent", "notes.page"], ["notes.create", "notes.page"]]);
    const [joined] = MenuSection.join([new MenuSection("notes.recent", [note]), new MenuSection("notes.create", [first, second])], parts);
    const shown = joined?.where(t => t !== note);

    expect([shown?.group, shown?.entries, shown?.rows]).toEqual(["notes.recent", [first, second], [first, second]]);
    expect(shown?.lines.map(t => t.key)).toEqual(new MenuSection("notes.create", [first, second]).lines.map(t => t.key));
  });

  it("knows a command by its arguments whatever the order of their fields, but not of a list's values", () => {
    const keyOf = (commandArguments: JsonObject): string | undefined =>
      new MenuSection("notes.recent", [new CommandRow("notes.show", commandArguments, "Show", null, null, true, MenuCheck.None, false)]).lines[0]?.key;

    expect(keyOf({ week: 2, view: { days: [1, 5], month: 6 } })).toBe(keyOf({ view: { month: 6, days: [1, 5] }, week: 2 }));
    expect(keyOf({ days: [1, 5] })).not.toBe(keyOf({ days: [5, 1] }));
    expect(keyOf({ view: { month: 6 } })).not.toBe(keyOf({ view: { month: 7 } }));
  });

  it("joins a group to the one of its part right before it, and to nothing else", () => {
    const row = (title: string): CommandRow => new CommandRow("notes.newNote", {}, title, null, null, true, MenuCheck.None, false);
    const docks = new MenuSection("desktop.docks", [row("Left dock")]);
    const maximize = new MenuSection("desktop.maximizeDock", [row("Maximize")]);
    const notes = new MenuSection("notes.create", [row("New note")]);
    const describeJoined = (...sections: readonly MenuSection[]): readonly (readonly string[])[] => MenuSection.join(sections, new Map([["desktop.maximizeDock", "desktop.docks"]])).map(t => [t.group, ...t.rows.map(u => u.title)]);

    expect(describeJoined(notes, docks, maximize)).toEqual([["notes.create", "New note"], ["desktop.docks", "Left dock", "Maximize"]]);
    expect(describeJoined(docks, notes, maximize)).toEqual([["desktop.docks", "Left dock"], ["notes.create", "New note"], ["desktop.maximizeDock", "Maximize"]]);
    expect(describeJoined(maximize, notes)).toEqual([["desktop.maximizeDock", "Maximize"], ["notes.create", "New note"]]);
  });
});
