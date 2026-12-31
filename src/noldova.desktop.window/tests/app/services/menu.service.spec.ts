/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { ErrorHandler, computed, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";

import { type JsonObject, JsonReader, type JsonValue } from "@noldova/context.json";

import { MenuCheck } from "../../../src/app/enums/menu-check";
import { BuildTokens } from "../../../src/app/models/build-tokens";
import { CommandContribution } from "../../../src/app/models/command-contribution";
import { CommandRow } from "../../../src/app/models/command-row";
import { MenuDeclarations } from "../../../src/app/models/menu-declarations";
import { MenuGroup } from "../../../src/app/models/menu-group";
import { MenuItem } from "../../../src/app/models/menu-item";
import { MenuPlace } from "../../../src/app/models/menu-place";
import type { MenuSection } from "../../../src/app/models/menu-section";
import { NoteRow } from "../../../src/app/models/note-row";
import { SubmenuRow } from "../../../src/app/models/submenu-row";
import { CommandService } from "../../../src/app/services/command.service";
import { MenuService } from "../../../src/app/services/menu.service";
import { PreloadBridgeFixture } from "../../fixtures/preload-bridge.fixture";

describe("MenuService", () => {
  const notes = MenuDeclarations.fromJson("notes", {
    places: [{ name: "notes.listItem", title: "Note", shows: "menu" }, { name: "notes.templates", title: "New from template", shows: "menu" }],
    groups: [
      { name: "notes.open", place: "notes.listItem", exclusive: false, items: [{ command: "notes.openNote", arguments: { pinned: true, week: 0 } }, { submenu: "notes.templates" }] },
      { name: "notes.sorting", place: "notes.listItem", exclusive: true, items: [{ command: "notes.sortBy", arguments: { by: "title" } }, { command: "notes.sortBy", arguments: { by: "week" } }] },
      { name: "notes.display", place: "notes.listItem", exclusive: false, items: [{ command: "notes.wrapLines", arguments: {} }, { command: "notes.missing", arguments: {} }] },
      { name: "notes.create", place: "desktop.file", exclusive: false, items: [{ command: "notes.newNote", arguments: {} }] },
      { name: "notes.nowhere", place: "notes.listItem", exclusive: false, items: [{ submenu: "notes.gone" }] }
    ]
  });
  const tasks = MenuDeclarations.fromJson("tasks", {
    places: [],
    groups: [{ name: "tasks.share", place: "notes.listItem", exclusive: false, items: [{ command: "tasks.add", arguments: {} }] }]
  });
  let sortBy: string;
  let bridge: PreloadBridgeFixture;

  function start(...declarations: readonly MenuDeclarations[]): MenuService {
    bridge = PreloadBridgeFixture.install();
    TestBed.configureTestingModule({ providers: [{ provide: BuildTokens.menus, useValue: declarations }] });
    const reader = (value: JsonValue): JsonReader => JsonReader.fromValue(value);
    TestBed.inject(CommandService).setCommands([
      new CommandContribution("notes.openNote", "Open note", "open_in_new", "Mod+Alt+O", () => Promise.resolve(null), t => reader(t).readInteger("week") > 0),
      new CommandContribution("notes.sortBy", "Sort by", null, null, () => Promise.resolve(null), () => true, t => reader(t).readString("by") === sortBy),
      new CommandContribution("notes.wrapLines", "Wrap lines", null, null, () => Promise.resolve(null), () => true, () => true),
      new CommandContribution("notes.newNote", "New note", null, null, () => Promise.resolve(null)),
      new CommandContribution("tasks.add", "Add a task", null, null, () => Promise.resolve(null))
    ]);
    return TestBed.inject(MenuService);
  }

  function describeSections(sections: readonly MenuSection[]): readonly (readonly string[])[] {
    return sections.map(t => t.rows.map(u => u instanceof CommandRow
      ? `${u.title}${u.isEnabled ? String.empty : " (disabled)"}${u.check === MenuCheck.None ? String.empty : ` ${u.check}:${u.isChecked}`}${Object.isNull(u.key) ? String.empty : ` ${u.key}`}`
      : `${u.title} >`));
  }

  beforeEach(() => sortBy = "week");

  afterEach(() => PreloadBridgeFixture.remove());

  it("shows only the shell's own places until modules are active, then theirs in module order", () => {
    const menus = start(notes, tasks);

    const before = menus.resolve("notes.listItem", { week: 3 });
    menus.setActiveModules(["tasks", "notes"]);

    expect(before).toEqual([]);
    expect(menus.findPlace("desktop.file")?.title).toBe("File");
    expect(menus.findPlace("notes.listItem")?.title).toBe("Note");
    expect(menus.findPlace("clock.face")).toBeNull();
    expect(menus.active().map(t => t.moduleId)).toEqual(["desktop", "tasks", "notes"]);
    expect(describeSections(menus.resolve("notes.listItem", { week: 3 }))).toEqual([
      ["Add a task"],
      ["Open note (disabled) Ctrl+Alt+O"],
      ["Sort by Radio:false", "Sort by Radio:true"],
      ["Wrap lines Checkbox:true"]
    ]);
  });

  it("keeps a place, its submenus and its choices to the shell's groups and one module's when it is asked for that module's alone", () => {
    const menus = start(notes, MenuDeclarations.fromJson("tasks", {
      places: [{ name: "tasks.sizes", title: "Size", shows: "menu" }],
      groups: [
        { name: "tasks.file", place: "desktop.file", exclusive: false, items: [{ command: "tasks.add", arguments: {} }, { choice: "tasks.sizes" }, { submenu: "tasks.sizes" }] },
        { name: "tasks.size", place: "tasks.sizes", exclusive: false, items: [{ command: "tasks.add", arguments: {}, label: "Small" }] },
        { name: "tasks.template", place: "notes.listItem", exclusive: false, items: [{ command: "tasks.add", arguments: {} }] }
      ]
    }), MenuDeclarations.fromJson("clock", {
      places: [],
      groups: [{ name: "clock.size", place: "tasks.sizes", exclusive: false, items: [{ command: "notes.newNote", arguments: {}, label: "Large" }] }]
    }));
    menus.setActiveModules(["notes", "tasks", "clock"]);
    const groups = (owner: string | null): readonly string[] => menus.resolve("desktop.file", {}, owner).map(t => t.group).filter(t => !t.startsWith("desktop."));

    expect([groups(null), groups("notes"), groups("tasks")]).toEqual([["notes.create", "tasks.file"], ["notes.create"], ["tasks.file"]]);
    expect(describeSections(menus.resolve("tasks.sizes", {}, "tasks"))).toEqual([["Small"]]);
    expect(menus.resolve("tasks.sizes", {}, "tasks").length + menus.resolve("tasks.sizes").length).toBe(3);
    expect(menus.resolve("desktop.file", {}, "tasks").find(t => t.group === "tasks.file")?.rows.length).toBe(3);
    expect([menus.findPlace("tasks.sizes", "notes"), menus.findPlace("tasks.sizes", "tasks")?.title]).toEqual([null, "Size"]);
  });

  it("shows a module's group next to the one it names, and leaves out the app's hidden groups, next to which a group still stands", () => {
    const group = (name: string, place: string, anchor: JsonObject): JsonObject =>
      ({ name, place, exclusive: false, items: [{ command: "notes.newNote", arguments: {}, label: name }], ...anchor });
    TestBed.configureTestingModule({ providers: [{ provide: BuildTokens.hiddenMenuGroups, useValue: ["desktop.close", "desktop.docks"] }] });
    const menus = start(MenuDeclarations.fromJson("notes", {
      places: [],
      groups: [group("notes.last", "desktop.file", {}), group("notes.first", "desktop.file", { before: "desktop.new" }), group("notes.closing", "desktop.file", { after: "desktop.close" }),
        group("notes.look", "desktop.view", { after: "desktop.search" })]
    }));
    menus.setActiveModules(["notes"]);

    expect(menus.resolve("desktop.file").map(t => t.group)).toEqual(["notes.first", "notes.closing", "notes.last", "desktop.quit"]);
    const view = menus.resolve("desktop.view").map(t => t.group);
    expect(view.slice(0, 2)).toEqual(["desktop.search", "notes.look"]);
    expect(view).not.toContain("desktop.docks");
    expect(view).toContain("desktop.maximizeDock");
  });

  for (const hidden of [[], ["desktop.search"]])
    it(`keeps a module's groups after Search in their order when another stands before the first, with Search ${hidden.length === 0 ? "shown" : "hidden"}`, () => {
      const group = (name: string, anchor: JsonObject): JsonObject =>
        ({ name, place: "desktop.view", exclusive: false, items: [{ command: "notes.newNote", arguments: {}, label: name }], ...anchor });
      TestBed.configureTestingModule({ providers: [{ provide: BuildTokens.hiddenMenuGroups, useValue: hidden }] });
      const menus = start(MenuDeclarations.fromJson("notes", {
        places: [],
        groups: [group("notes.x", { after: "desktop.search" }), group("notes.z", { before: "notes.x" }), group("notes.y", { after: "desktop.search" })]
      }));
      menus.setActiveModules(["notes"]);

      const shown = hidden.length === 0 ? ["desktop.search"] : [];
      expect(menus.resolve("desktop.view").map(t => t.group).slice(0, shown.length + 3)).toEqual([...shown, "notes.z", "notes.x", "notes.y"]);
    });

  it("keeps Maximize or restore the dock in the docks' section while both show", () => {
    const sections = start().resolve("desktop.view");

    expect(sections.map(t => t.group)).not.toContain("desktop.maximizeDock");
    expect(sections.find(t => t.group === "desktop.docks")?.rows.length).toBe(4);
  });

  it("merges the menu's context with an item's arguments, the item's own fields winning", () => {
    const menus = start(notes);
    menus.setActiveModules(["notes"]);

    const [opening] = menus.resolve("notes.listItem", { week: 3, title: "Week 3" }).flatMap(t => t.rows).filter(t => t instanceof CommandRow);
    const [closed] = menus.resolve("notes.listItem", { title: "Week 3" }).flatMap(t => t.rows).filter(t => t instanceof CommandRow);

    expect(opening?.commandArguments).toEqual({ week: 0, title: "Week 3", pinned: true });
    expect(opening?.isEnabled).toBe(false);
    expect(closed?.commandArguments).toEqual({ title: "Week 3", pinned: true, week: 0 });
  });

  it("shows a submenu with its place's icon, none for a place without one or with a name the kit doesn't have, and logs that name once", () => {
    const menus = start(MenuDeclarations.fromJson("notes", {
      places: [
        { name: "notes.listItem", title: "Note", shows: "menu" },
        { name: "notes.recent", title: "Recent", shows: "menu", icon: "history" },
        { name: "notes.templates", title: "New from template", shows: "menu" },
        { name: "notes.archive", title: "Archive", shows: "menu", icon: "not_an_icon" }
      ],
      groups: [
        { name: "notes.open", place: "notes.listItem", exclusive: false, items: [{ submenu: "notes.recent" }, { submenu: "notes.templates" }, { submenu: "notes.archive" }] },
        { name: "notes.recentItems", place: "notes.recent", exclusive: false, items: [{ command: "notes.newNote", arguments: {} }] },
        { name: "notes.templateItems", place: "notes.templates", exclusive: false, items: [{ command: "notes.newNote", arguments: {} }] },
        { name: "notes.archiveItems", place: "notes.archive", exclusive: false, items: [{ command: "notes.newNote", arguments: {} }] }
      ]
    }));
    menus.setActiveModules(["notes"]);
    menus.setActiveModules(["notes"]);

    const rows = menus.resolve("notes.listItem").flatMap(t => t.rows);

    expect(rows.map(t => [t.title, t.icon])).toEqual([["Recent", "history"], ["New from template", null], ["Archive", null]]);
    expect(bridge.logged).toEqual(["notes: The icon not_an_icon isn't one of the kit's icon names, so it shows as if no icon were given."]);
  });

  it("offers a submenu with rows by its place's title, and leaves out one whose place has no rows or is not active", () => {
    const filled = MenuDeclarations.fromJson("notes", {
      places: [
        { name: "notes.listItem", title: "Note", shows: "menu" },
        { name: "notes.templates", title: "New from template", shows: "menu" },
        { name: "notes.archive", title: "Archive", shows: "menu" }
      ],
      groups: [
        { name: "notes.open", place: "notes.listItem", exclusive: false, items: [{ submenu: "notes.templates" }, { submenu: "notes.archive" }, { submenu: "notes.gone" }] },
        { name: "notes.fromTemplate", place: "notes.templates", exclusive: false, items: [{ command: "notes.newNote", arguments: { template: "plan" } }] }
      ]
    });
    const menus = start(filled);
    menus.setActiveModules(["notes"]);

    const rows = menus.resolve("notes.listItem").flatMap(t => t.rows);

    expect(rows.filter(t => t instanceof SubmenuRow).map(t => [t.title, t.place])).toEqual([["New from template", "notes.templates"]]);
    expect(describeSections(menus.resolve("notes.templates"))).toEqual([["New note"]]);
    expect(menus.resolve("notes.archive")).toEqual([]);
  });

  it("shows an item's own label, leaves out a row whose command does not apply or is not registered, and fills a dynamic group from its provider until it is withdrawn", () => {
    const menus = start(new MenuDeclarations("notes", [new MenuPlace("notes.recent", "Recent", false)], [
      new MenuGroup("notes.labelled", "desktop.file", false, [MenuItem.ofCommand("notes.newNote", {}, "New"), MenuItem.ofCommand("notes.missing", {}, "Gone"),
        MenuItem.ofCommand("notes.archive", {}, "Archive")]),
      MenuGroup.dynamic("notes.recentNotes", "notes.recent", false)
    ]));
    TestBed.inject(CommandService).setCommands([
      new CommandContribution("notes.newNote", "New note", null, null, () => Promise.resolve(null)),
      new CommandContribution("notes.archive", "Archive the note", null, null, () => Promise.resolve(null), () => true, null, () => false),
      new CommandContribution("notes.openNote", "Open note", null, null, () => Promise.resolve(null))
    ]);
    menus.setActiveModules(["notes"]);
    const before = menus.resolve("notes.recent");

    const withdraw = menus.provideGroup("notes.recentNotes", t => [MenuItem.ofCommand("notes.openNote", { week: 3 }, `Week 3 for ${String(t["by"])}`)]);
    const provided = menus.resolve("notes.recent", { by: "Alex" });
    withdraw();

    expect(describeSections(menus.resolve("desktop.file"))).toEqual([["New"], ["Exit"]]);
    expect([before, menus.resolve("notes.recent")]).toEqual([[], []]);
    expect(describeSections(provided)).toEqual([["Week 3 for Alex"]]);
  });

  it("shows a row once its command registers and leaves it out again, with its group's separator, once the command is withdrawn", () => {
    const menus = start(new MenuDeclarations("notes", [], [
      new MenuGroup("notes.create", "desktop.file", false, [MenuItem.ofCommand("notes.newNote", {}, "New")]),
      new MenuGroup("notes.share", "desktop.file", false, [MenuItem.ofCommand("notes.export", {}, "Export")])
    ]));
    const commands = TestBed.inject(CommandService);
    const newNote = new CommandContribution("notes.newNote", "New note", null, null, () => Promise.resolve(null));
    commands.setCommands([newNote]);
    menus.setActiveModules(["notes"]);
    const file = computed(() => describeSections(menus.resolve("desktop.file")));
    const before = file();

    commands.setCommands([newNote, new CommandContribution("notes.export", "Export the note", null, null, () => Promise.resolve(null))]);
    const registered = file();
    commands.setCommands([newNote]);

    expect([before, registered, file()]).toEqual([[["New"], ["Exit"]], [["New"], ["Export"], ["Exit"]], [["New"], ["Exit"]]]);
  });

  it("shows a row's own icon in place of its command's, and its command's when it has none", () => {
    const menus = start(new MenuDeclarations("notes", [new MenuPlace("notes.recent", "Recent", false)], [MenuGroup.dynamic("notes.recentNotes", "notes.recent", false)]));
    menus.setActiveModules(["notes"]);

    menus.provideGroup("notes.recentNotes", () => [
      MenuItem.ofCommand("notes.openNote", { week: 1 }, "Week 1", "calendar_month"), MenuItem.ofCommand("notes.openNote", { week: 2 }, "Week 2"),
      MenuItem.ofCommand("notes.newNote", {}, null, "note_add")
    ]);
    const rows = menus.resolve("notes.recent").flatMap(t => t.rows);

    expect(rows.map(t => [t.title, t.icon])).toEqual([["Week 1", "calendar_month"], ["Week 2", "open_in_new"], ["New note", "note_add"]]);
  });

  it("resolves a choice as a row for its place, labelled by the checked row or else by the place's title, and leaves out a choice with no rows or no place", () => {
    const choices = MenuDeclarations.fromJson("notes", {
      places: [{ name: "notes.main", title: "Main", shows: "toolbar", shown: true }, { name: "notes.sortChoice", title: "Sort" }, { name: "notes.emptyChoice", title: "Empty" }],
      groups: [
        { name: "notes.mainSort", place: "notes.main", exclusive: false, items: [{ choice: "notes.sortChoice" }, { choice: "notes.emptyChoice" }, { choice: "notes.gone" }] },
        { name: "notes.sortItems", place: "notes.sortChoice", exclusive: true,
          items: [{ command: "notes.sortBy", arguments: { by: "title" }, label: "By title" }, { command: "notes.sortBy", arguments: { by: "week" }, label: "By week" }] }
      ]
    });
    const menus = start(choices);
    menus.setActiveModules(["notes"]);

    const checked = menus.resolve("notes.main");
    sortBy = "none";
    const unchecked = menus.resolve("notes.main");

    expect(checked.map(t => t.rows)).toEqual([[new SubmenuRow("notes.sortChoice", "By week")]]);
    expect(unchecked.map(t => t.rows)).toEqual([[new SubmenuRow("notes.sortChoice", "Sort")]]);
  });

  it("shows on a choice the checked row's own icon, the place's icon when the checked row has none, and the place's icon when no row is checked", () => {
    const menus = start(new MenuDeclarations("notes", [new MenuPlace("notes.main", "Main", false), new MenuPlace("notes.shellChoice", "Shell", false, "terminal")],
      [new MenuGroup("notes.mainShell", "notes.main", false, [MenuItem.ofChoice("notes.shellChoice")]), MenuGroup.dynamic("notes.shells", "notes.shellChoice", true)]));
    menus.setActiveModules(["notes"]);
    menus.provideGroup("notes.shells", () => [MenuItem.ofCommand("notes.sortBy", { by: "week" }, "PowerShell", "code"), MenuItem.ofCommand("notes.sortBy", { by: "title" }, "Bash")]);
    const choiceAt = (by: string): readonly SubmenuRow[] => {
      sortBy = by;
      return menus.resolve("notes.main").flatMap(t => t.rows).filter(t => t instanceof SubmenuRow);
    };

    expect([choiceAt("week"), choiceAt("title"), choiceAt("none")]).toEqual([
      [new SubmenuRow("notes.shellChoice", "PowerShell", "code")],
      [new SubmenuRow("notes.shellChoice", "Bash", "terminal")],
      [new SubmenuRow("notes.shellChoice", "Shell", "terminal")]
    ]);
  });

  it("shows a group whose only content is a note, and the submenu and the choice that hold it, and none of them once the note is gone", () => {
    const menus = start(MenuDeclarations.fromJson("notes", {
      places: [{ name: "notes.main", title: "Main" }, { name: "notes.recent", title: "Recent" }],
      groups: [
        { name: "notes.mainRecent", place: "notes.main", exclusive: false, items: [{ submenu: "notes.recent" }, { choice: "notes.recent" }] },
        { name: "notes.recentNotes", place: "notes.recent", exclusive: false, dynamic: true }
      ]
    }));
    menus.setActiveModules(["notes"]);
    const withdraw = menus.provideGroup("notes.recentNotes", () => [MenuItem.ofNote("No notes yet")]);
    const recent = menus.resolve("notes.recent");
    const main = menus.resolve("notes.main");
    withdraw();

    expect(recent.map(t => [t.entries, t.rows])).toEqual([[[new NoteRow("No notes yet")], []]]);
    expect(main.flatMap(t => t.rows)).toEqual([new SubmenuRow("notes.recent", "Recent"), new SubmenuRow("notes.recent", "Recent")]);
    expect(menus.resolve("notes.main")).toEqual([]);
  });

  it("tells which dynamic groups a module declares", () => {
    const dynamic = MenuDeclarations.fromJson("notes", {
      places: [{ name: "notes.recent", title: "Recent" }],
      groups: [{ name: "notes.recentNotes", place: "notes.recent", exclusive: false, dynamic: true }, { name: "notes.fixed", place: "notes.recent", exclusive: false, items: [{ command: "notes.newNote", arguments: {} }] }]
    });
    const menus = start(dynamic, tasks);

    expect([menus.declaresDynamicGroup("notes", "notes.recentNotes"), menus.declaresDynamicGroup("notes", "notes.fixed"), menus.declaresDynamicGroup("tasks", "notes.recentNotes"),
      menus.declaresDynamicGroup("notes", "notes.gone")]).toEqual([true, false, false, false]);
  });

  it("shows a row whose command's enabled check throws as disabled and reports the failure", () => {
    const menus = start(notes);
    const reported = vi.spyOn(TestBed.inject(ErrorHandler), "handleError").mockImplementation(() => undefined);
    TestBed.inject(CommandService).setCommands([new CommandContribution("notes.newNote", "New note", null, null, () => Promise.resolve(null), () => {
      throw new Error("No note to start from.");
    })]);
    menus.setActiveModules(["notes"]);

    expect(describeSections(menus.resolve("desktop.file"))).toEqual([["New note (disabled)"], ["Exit"]]);
    expect(reported).toHaveBeenCalledOnce();
  });

  it("leaves out a dynamic group whose rows function throws, shows a row whose checked state throws as unchecked, and reports each failure", () => {
    const menus = start(new MenuDeclarations("notes", [new MenuPlace("notes.recent", "Recent", false)], [
      new MenuGroup("notes.display", "desktop.file", false, [MenuItem.ofCommand("notes.wrapLines"), MenuItem.ofCommand("notes.newNote")]),
      MenuGroup.dynamic("notes.recentNotes", "desktop.file", false)
    ]));
    const reported = vi.spyOn(TestBed.inject(ErrorHandler), "handleError").mockImplementation(() => undefined);
    TestBed.inject(CommandService).setCommands([
      new CommandContribution("notes.wrapLines", "Wrap lines", null, null, () => Promise.resolve(null), () => true, () => {
        throw new Error("No wrapping state.");
      }),
      new CommandContribution("notes.newNote", "New note", null, null, () => Promise.resolve(null))
    ]);
    menus.setActiveModules(["notes"]);
    menus.provideGroup("notes.recentNotes", () => {
      throw new Error("No recent notes.");
    });

    expect(describeSections(menus.resolve("desktop.file"))).toEqual([["Wrap lines Checkbox:false", "New note"], ["Exit"]]);
    expect(reported).toHaveBeenCalledTimes(2);
  });

  it("shows a row's own count and a submenu's count from its place's provider, given the rows' context, follows the provider's signals, and shows none for null, blank or no provider", () => {
    const menus = start(MenuDeclarations.fromJson("ssh", {
      places: [{ name: "ssh.root", title: "Connect" }, { name: "ssh.machines", title: "SSH" }, { name: "ssh.saved", title: "Saved" }, { name: "ssh.plain", title: "Plain" }],
      groups: [
        { name: "ssh.open", place: "ssh.root", exclusive: false, items: [{ submenu: "ssh.machines" }, { submenu: "ssh.saved" }, { submenu: "ssh.plain" }] },
        { name: "ssh.list", place: "ssh.machines", exclusive: false, dynamic: true },
        { name: "ssh.savedList", place: "ssh.saved", exclusive: false, items: [{ command: "notes.newNote", arguments: {} }] },
        { name: "ssh.plainList", place: "ssh.plain", exclusive: false, items: [{ command: "notes.newNote", arguments: {} }] }
      ]
    }));
    menus.setActiveModules(["ssh"]);
    const machines = signal(["build", "web", "db"]);
    const contexts: JsonObject[] = [];
    menus.provideGroup("ssh.list", () => machines().map(t => MenuItem.ofCommand("notes.newNote", { host: t }, t, null, t === "build" ? "3 open" : t === "web" ? " " : null)));
    menus.provideCount("ssh.machines", t => {
      contexts.push(t);
      return `${machines().length} machines`;
    });
    menus.provideCount("ssh.saved", () => String.empty);
    const counts = computed(() => menus.resolve("ssh.root", { tabGroup: 4 }).flatMap(t => t.rows).map(t => [t.title, t.count]));
    const first = counts();

    machines.set(["build"]);

    expect(first).toEqual([["SSH", "3 machines"], ["Saved", null], ["Plain", null]]);
    expect(counts()).toEqual([["SSH", "1 machines"], ["Saved", null], ["Plain", null]]);
    expect(contexts[0]).toEqual({ tabGroup: 4 });
    expect(menus.resolve("ssh.machines").flatMap(t => t.rows).map(t => [t.title, t.count])).toEqual([["build", "3 open"]]);
    machines.set(["build", "web", "db"]);
    expect(menus.resolve("ssh.machines").flatMap(t => t.rows).map(t => [t.title, t.count])).toEqual([["build", "3 open"], ["web", null], ["db", null]]);
  });

  it("shows a choice's count, none from a count provider that throws, reporting the failure, and drops a count only while its own provider is still the one supplying it", () => {
    const menus = start(MenuDeclarations.fromJson("notes", {
      places: [{ name: "notes.main", title: "Main" }, { name: "notes.sortChoice", title: "Sort" }, { name: "notes.templates", title: "Templates" }],
      groups: [
        { name: "notes.mainSort", place: "notes.main", exclusive: false, items: [{ choice: "notes.sortChoice" }, { submenu: "notes.templates" }] },
        { name: "notes.sortItems", place: "notes.sortChoice", exclusive: true, items: [{ command: "notes.sortBy", arguments: { by: "week" }, label: "By week" }] },
        { name: "notes.templateItems", place: "notes.templates", exclusive: false, items: [{ command: "notes.newNote", arguments: {} }] }
      ]
    }));
    const reported = vi.spyOn(TestBed.inject(ErrorHandler), "handleError").mockImplementation(() => undefined);
    menus.setActiveModules(["notes"]);
    const counts = (): readonly (readonly (string | null)[])[] => menus.resolve("notes.main").flatMap(t => t.rows).map(t => [t.title, t.count]);
    const old = menus.provideCount("notes.sortChoice", () => "2 ways");
    const current = menus.provideCount("notes.sortChoice", () => "1 way");
    menus.provideCount("notes.templates", () => {
      throw new Error("No templates.");
    });

    old();
    const kept = counts();
    current();

    expect(kept).toEqual([["By week", "1 way"], ["Templates", null]]);
    expect(counts()).toEqual([["By week", null], ["Templates", null]]);
    expect(reported).toHaveBeenCalledTimes(2);
  });

  it("tells which places a module declares", () => {
    const menus = start(notes, tasks);

    expect([menus.declaresPlace("notes", "notes.templates"), menus.declaresPlace("tasks", "notes.templates"), menus.declaresPlace("notes", "notes.gone")]).toEqual([true, false, false]);
  });

  it("withdraws a dynamic group's rows only while the withdrawing function's own provider is still the one supplying them", () => {
    const menus = start(new MenuDeclarations("notes", [], [MenuGroup.dynamic("notes.recentNotes", "desktop.file", false)]));
    TestBed.inject(CommandService).setCommands([new CommandContribution("notes.newNote", "New note", null, null, () => Promise.resolve(null))]);
    menus.setActiveModules(["notes"]);

    const old = menus.provideGroup("notes.recentNotes", () => [MenuItem.ofCommand("notes.newNote", {}, "Old")]);
    const current = menus.provideGroup("notes.recentNotes", () => [MenuItem.ofCommand("notes.newNote", {}, "Current")]);
    old();

    expect(describeSections(menus.resolve("desktop.file"))).toEqual([["Current"], ["Exit"]]);
    current();
    expect(describeSections(menus.resolve("desktop.file"))).toEqual([["Exit"]]);
  });
});
