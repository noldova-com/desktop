/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { MenuCheck } from "../../../src/app/enums/menu-check";
import { CommandRow } from "../../../src/app/models/command-row";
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
