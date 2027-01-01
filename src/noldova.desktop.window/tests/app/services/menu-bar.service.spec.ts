/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";

import { DialogService } from "@noldova/ui.components.angular";
import { JsonReader, type JsonValue } from "@noldova/context.json";

import { BuildTokens } from "../../../src/app/models/build-tokens";
import { CommandContribution } from "../../../src/app/models/command-contribution";
import { MenuDeclarations } from "../../../src/app/models/menu-declarations";
import { MenuItem } from "../../../src/app/models/menu-item";
import { CommandService } from "../../../src/app/services/command.service";
import { MenuBarService } from "../../../src/app/services/menu-bar.service";
import { MenuService } from "../../../src/app/services/menu.service";
import { PersonPressService } from "../../../src/app/services/person-press.service";
import { UndoService } from "../../../src/app/services/undo.service";
import { PreloadBridgeFixture } from "../../fixtures/preload-bridge.fixture";
import { ViewDialogFixture } from "../../fixtures/view-dialog.fixture";

describe("MenuBarService", () => {
  let runs: string[];
  let sortBy: string;

  function start(isDialogOpen: boolean = false, viewModule: string | null = null, toolsTitle: string = "Notes", hasRecent: boolean = false): MenuBarService {
    runs = [];
    sortBy = "week";
    PreloadBridgeFixture.install();
    TestBed.configureTestingModule({
      providers: [{ provide: DialogService, useValue: { isOpen: isDialogOpen } }, ViewDialogFixture.provideShowing(viewModule), {
        provide: BuildTokens.menus, useValue: [MenuDeclarations.fromJson("notes", {
          places: [{ name: "notes.tools", title: toolsTitle, shows: "menuBar" }, { name: "notes.templates", title: "New from template", shows: "menu" }],
          groups: [
            { name: "notes.create", place: "desktop.file", exclusive: false, items: [{ command: "notes.newNote", arguments: {} }] },
            { name: "notes.sorting", place: "notes.tools", exclusive: true, items: [{ command: "notes.sortBy", arguments: { by: "title" } }, { command: "notes.sortBy", arguments: { by: "week" } }] },
            { name: "notes.more", place: "notes.tools", exclusive: false, items: [{ submenu: "notes.templates" }, { command: "notes.locked", arguments: {} }] },
            { name: "notes.fromTemplate", place: "notes.templates", exclusive: false, items: [{ command: "notes.newNote", arguments: { template: "plan" } }] },
            ...hasRecent ? [{ name: "notes.recent", place: "notes.tools", exclusive: false, dynamic: true }] : []
          ]
        })]
      }]
    });
    const record = (t: JsonValue): Promise<JsonValue> => {
      runs.push(JSON.stringify(t));
      return Promise.resolve(null);
    };
    TestBed.inject(CommandService).setCommands([
      new CommandContribution("notes.newNote", "New note", "note_add", "Mod+Alt+N", record),
      new CommandContribution("notes.sortBy", "Sort by", null, null, record, () => true, t => JsonReader.fromValue(t).readString("by") === sortBy),
      new CommandContribution("notes.locked", "Locked", null, "Mod+E L", record, () => false)
    ]);
    TestBed.inject(MenuService).setActiveModules(["notes"]);
    return TestBed.inject(MenuBarService);
  }

  afterEach(() => PreloadBridgeFixture.remove());

  it("orders the menu bar File, Edit, View, then the modules' menus, then Window and Help, and shows only those with rows", () => {
    const bar = start();

    expect(bar.places().map(t => t.name)).toEqual(["desktop.file", "desktop.edit", "desktop.view", "notes.tools", "desktop.window", "desktop.help"]);
    expect(bar.shownPlaces().map(t => t.title)).toEqual(["File", "Edit", "View", "Notes", "Help"]);
  });

  it("gives each shown menu its marked access letter, the first in the bar's order keeping one two menus mark, and the rest their title's first free letter, or none when no letter of it is free", () => {
    const keysOf = (bar: MenuBarService): readonly (readonly [string, string])[] => [...bar.accessKeys()];

    expect(keysOf(start())).toEqual([["f", "desktop.file"], ["e", "desktop.edit"], ["v", "desktop.view"], ["h", "desktop.help"], ["n", "notes.tools"]]);
    TestBed.resetTestingModule();
    expect(keysOf(start(false, null, "&Help desk"))).toEqual([["f", "desktop.file"], ["e", "desktop.edit"], ["v", "desktop.view"], ["h", "notes.tools"], ["l", "desktop.help"]]);
    TestBed.resetTestingModule();
    expect(keysOf(start(false, null, "Edits 2"))).toEqual([["f", "desktop.file"], ["e", "desktop.edit"], ["v", "desktop.view"], ["h", "desktop.help"], ["d", "notes.tools"]]);
    TestBed.resetTestingModule();
    expect(keysOf(start(false, null, "F.E.V"))).toEqual([["f", "desktop.file"], ["e", "desktop.edit"], ["v", "desktop.view"], ["h", "desktop.help"]]);
  });

  it("opens a menu by key only through the opener set last, and none once that opener stops, though an earlier one stops after it", () => {
    const bar = start();
    const event = new KeyboardEvent("keydown", { key: "f", altKey: true });
    const stopFirst = bar.setOpener(() => false);
    const stopSecond = bar.setOpener(() => true);

    const opened = [bar.openByKey(event)];
    stopFirst();
    opened.push(bar.openByKey(event));
    stopSecond();
    opened.push(bar.openByKey(event));

    expect(opened).toEqual([true, true, false]);
  });

  it("describes each menu's rows for the main process, with ids, keys, enabled and checked state, separators and submenus", () => {
    const tree = start().tree();
    const menus = JsonReader.fromValue(tree).readObjectArray("menus").map(t => t.toJson());

    expect(menus.map(t => t["place"])).toEqual(["desktop.app", "desktop.file", "desktop.edit", "desktop.view", "notes.tools", "desktop.window", "desktop.help"]);
    expect(menus[0]).toEqual({
      place: "desktop.app", title: "Noldova Desktop Sample", rows: [
        { type: "Command", id: "desktop.app/desktop.settings/0", command: "desktop.openSettings", label: "Settings…", key: "Mod+Comma", enabled: false, check: "None", checked: false }
      ]
    });
    expect(menus[4]).toEqual({
      place: "notes.tools", title: "Notes", rows: [
        { type: "Command", id: "notes.tools/notes.sorting/0", command: "notes.sortBy", label: "Sort by", key: null, enabled: true, check: "Radio", checked: false },
        { type: "Command", id: "notes.tools/notes.sorting/1", command: "notes.sortBy", label: "Sort by", key: null, enabled: true, check: "Radio", checked: true },
        { type: "Separator" },
        {
          type: "Submenu", label: "New from template", rows: [
            { type: "Command", id: "notes.tools/notes.more/0/notes.templates/notes.fromTemplate/0", command: "notes.newNote", label: "New note", key: "Mod+Alt+N", enabled: true, check: "None", checked: false }
          ]
        },
        { type: "Command", id: "notes.tools/notes.more/1", command: "notes.locked", label: "Locked", key: null, enabled: false, check: "None", checked: false }
      ]
    });
    expect(menus[2]).toEqual({
      place: "desktop.edit", title: "Edit", rows: [["undo", "Undo"], ["redo", "Redo"], ["cut", "Cut"], ["copy", "Copy"], ["paste", "Paste"], ["selectAll", "Select all"]]
        .map(([command, label], i) => ({ type: "Command", id: `desktop.edit/desktop.editing/${i}`, command: `desktop.${command}`, label, key: null, enabled: false, check: "None", checked: false }))
    });
  });

  it("describes a note as a row of its own without an id, and keeps the ids of the rows after it", async () => {
    const bar = start(false, null, "Notes", true);
    const items = [MenuItem.ofNote("No older notes"), MenuItem.ofCommand("notes.newNote", { template: "week" })];
    TestBed.inject(MenuService).provideGroup("notes.recent", () => items);
    const tools = JsonReader.fromValue(bar.tree()).readObjectArray("menus").map(t => t.toJson()).find(t => t["place"] === "notes.tools");

    bar.run("notes.tools/notes.recent/0");
    await Promise.resolve();

    expect(tools?.["rows"]).toEqual(expect.arrayContaining([
      { type: "Note", label: "No older notes" },
      expect.objectContaining({ type: "Command", id: "notes.tools/notes.recent/0", command: "notes.newNote", label: "New note" })
    ]));
    expect(runs).toEqual([JSON.stringify({ template: "week" })]);
  });

  it("names the Undo row that replaces the native one while the window's undo provider takes Undo, greyed with nothing to undo, and runs it", async () => {
    const bar = start();
    const undoable = signal(true);
    let reach: () => void = () => undefined;
    const reached = new Promise<void>(resolve => {
      reach = resolve;
    });
    const button = document.createElement("button");
    document.body.append(button);
    button.focus();
    window.dispatchEvent(new FocusEvent("focus"));
    const undoOf = (): JsonValue => bar.tree()["undo"] ?? null;

    const withoutProvider = undoOf();
    const withdraw = TestBed.inject(UndoService).provide({ canUndo: () => undoable(), undoAsync: () => Promise.resolve(reach()) });
    const provided = undoOf();
    bar.run("desktop.undo");
    await reached;
    undoable.set(false);
    const nothingToUndo = undoOf();
    withdraw();
    button.remove();

    expect(withoutProvider).toBeNull();
    expect([provided, nothingToUndo]).toEqual([{ id: "desktop.undo", enabled: true }, { id: "desktop.undo", enabled: false }]);
    expect(undoOf()).toBeNull();
  });

  it("runs the row an id names with its arguments, including one in a submenu", async () => {
    const bar = start();

    bar.run("notes.tools/notes.sorting/0");
    bar.run("notes.tools/notes.more/0/notes.templates/notes.fromTemplate/0");
    await Promise.resolve();

    expect(runs).toEqual([JSON.stringify({ by: "title" }), JSON.stringify({ template: "plan" })]);
  });

  it("lists each enabled row that passes arguments for search, under its menu and submenu, and leaves out disabled rows and rows without arguments", () => {
    const rows = start().searchRows();

    expect(rows.map(t => [t.id, t.title, t.menu])).toEqual([
      ["notes.tools/notes.sorting/0", "Sort by", "Notes"],
      ["notes.tools/notes.sorting/1", "Sort by", "Notes"],
      ["notes.tools/notes.more/0/notes.templates/notes.fromTemplate/0", "New note", "Notes › New from template"]
    ]);
  });

  it("runs no row while a modal dialog is open, so the window behind it doesn't change", async () => {
    const bar = start(true);

    bar.run("notes.tools/notes.sorting/0");
    await Promise.resolve();

    expect(runs).toEqual([]);
  });

  it("runs the rows of the module whose view a dialog shows", async () => {
    const bar = start(true, "notes");

    bar.run("notes.tools/notes.sorting/0");
    await Promise.resolve();

    expect(runs).toEqual([JSON.stringify({ by: "title" })]);
  });

  it("runs no row of another module while a dialog shows a view", async () => {
    const bar = start(true, "clock");

    bar.run("notes.tools/notes.sorting/0");
    await Promise.resolve();

    expect(runs).toEqual([]);
  });

  it("counts a row the person chose in the system's menu bar as a press for the module that added it", async () => {
    const bar = start();
    const presses = TestBed.inject(PersonPressService);

    bar.run("notes.tools/notes.sorting/0");
    await Promise.resolve();

    expect([presses.take("notes"), presses.take("notes")]).toEqual([true, false]);
  });

  it("ignores an id for a disabled row or a row that no longer exists", async () => {
    const bar = start();

    for (const id of ["notes.tools/notes.more/1", "notes.tools", "notes.tools/notes.gone/0", "notes.tools/notes.sorting/7", "notes.tools/notes.more/0",
      "notes.tools/notes.sorting/0/notes.templates/notes.fromTemplate/0", "notes.tools/notes.more/0/notes.other/notes.fromTemplate/0"])
      bar.run(id);
    await Promise.resolve();

    expect(runs).toEqual([]);
  });

  it("describes the rows again when the commands change", () => {
    const bar = start();
    const checked = (): readonly boolean[] | undefined => JsonReader.fromValue(bar.tree()).readObjectArray("menus")[4]?.readObjectArray("rows").slice(0, 2)
      .map(t => t.readBoolean("checked"));
    const before = checked();

    sortBy = "title";
    TestBed.inject(CommandService).setCommands([...TestBed.inject(CommandService).commands().filter(t => t.name.startsWith("notes."))]);

    expect([before, checked()]).toEqual([[false, true], [true, false]]);
  });
});
