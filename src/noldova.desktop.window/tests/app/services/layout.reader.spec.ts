/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { ArgumentException, ArgumentOutOfRangeException } from "@noldova/context.exceptions";
import { JsonException, JsonReader } from "@noldova/context.json";

import { BottomDockSpan } from "../../../src/app/enums/bottom-dock-span";
import { DockSide } from "../../../src/app/enums/dock-side";
import { SplitAxis } from "../../../src/app/enums/split-axis";
import { Dock } from "../../../src/app/models/layout/dock";
import { DocumentGroup } from "../../../src/app/models/layout/document-group";
import { Layout } from "../../../src/app/models/layout/layout";
import { ToolbarLayout } from "../../../src/app/models/layout/toolbar-layout";
import { TabGroup } from "../../../src/app/models/layout/tab-group";
import { ViewTab } from "../../../src/app/models/layout/view-tab";
import { LayoutReader } from "../../../src/app/services/layout.reader";
import { LayoutFixture } from "../../fixtures/layout.fixture";

describe("LayoutReader", () => {
  const { files, search, changes, terminal, secondTerminal, plan, createSplit } = LayoutFixture;
  const gone = new ViewTab("gone.view");
  const documents = { tabs: [], active: null, documents: true };
  const dock = (root: unknown = null, size: unknown = null, collapsed: unknown = false): Record<string, unknown> => ({ root, size, collapsed });
  const saved = (docks: Record<string, unknown> = {}, middle: unknown = documents, version: unknown = 2, bottomSpan: unknown = "Full"): Record<string, unknown> => ({
    version,
    docks: { Left: dock(), Right: dock(), Bottom: dock(), ...docks },
    middle,
    bottomSpan,
    activeDocuments: 0
  });
  const group = (...tabs: readonly unknown[]): Record<string, unknown> => ({ tabs, active: 0 });
  const failure = (value: unknown): JsonException => {
    try {
      LayoutReader.read(value);
    }
    catch (error) {
      if (error instanceof JsonException)
        return error;
      throw error;
    }
    throw new Error("The layout was read without a failure.");
  };
  const full = saved({
    Left: dock({
      axis: "Vertical",
      children: [
        { tabs: [{ view: "files.tree" }, { view: "files.search" }], active: 1, weight: 0.25 },
        { tabs: [{ view: "gone.view" }], active: 0, weight: 0.75 }
      ]
    }, 30),
    Right: dock(null, null, true),
    Bottom: dock(group({ view: "terminal.shell", instance: "1" }), 12.5)
  }, {
    axis: "Horizontal",
    children: [
      { tabs: [{ document: "notes.note", instance: "plan" }, { view: "git.changes" }], active: 0, documents: true, weight: 0.5 },
      { tabs: [{ view: "terminal.shell", instance: "2" }], active: 0, weight: 0.5 }
    ]
  }, 2, "Between");

  it("reads every dock and the middle, numbering groups and splits in reading order", () => {
    expect(LayoutReader.read(full)).toEqual(new Layout([
      new Dock(DockSide.Left, createSplit(1, SplitAxis.Vertical, [new TabGroup(2, [files, search], search), new TabGroup(3, [gone], gone)], [1, 3]), 30, false),
      new Dock(DockSide.Right, null, null, true),
      new Dock(DockSide.Bottom, new TabGroup(4, [terminal], terminal), 12.5, false)
    ], createSplit(5, SplitAxis.Horizontal, [new DocumentGroup([plan, changes], plan), new TabGroup(6, [secondTerminal], secondTerminal)], [1, 1]), BottomDockSpan.Between));
  });

  it("reads a layout saved without a bottom dock span as full width, and refuses an unknown span", () => {
    const { bottomSpan, ...older } = saved();

    expect([bottomSpan, LayoutReader.read(older).bottomSpan]).toEqual(["Full", BottomDockSpan.Full]);
    expect(failure(saved({}, documents, 2, "Wide")).path).toBe("$.bottomSpan");
  });

  it("reads the toolbar arrangement when the layout has one, and refuses one that is not valid", () => {
    const arrangement = { rows: [{ toolbars: ["notes.main", "notes.second"] }], hidden: ["notes.spare"] };

    expect(LayoutReader.read({ ...saved(), toolbars: arrangement }).toolbars).toEqual(new ToolbarLayout([["notes.main", "notes.second"]], ["notes.spare"]));
    expect(LayoutReader.read(saved()).toolbars).toBe(ToolbarLayout.EMPTY);
    expect(LayoutReader.read({ ...saved(), toolbars: arrangement }).toJson()).toEqual({ ...saved(), toolbars: arrangement });
    expect(failure({ ...saved(), toolbars: { rows: [{ toolbars: [] }], hidden: [] } }).path).toBe("$");
    expect(failure({ ...saved(), toolbars: { rows: [{ toolbars: ["main"] }], hidden: [] } }).message).toBe("$: The value does not describe a valid part of a layout.");
  });

  it("reads each view's toolbar arrangement when the layout has them, and refuses a view or an arrangement that is not valid", () => {
    const arrangement = { rows: [{ toolbars: ["notes.pageMain"] }], hidden: ["notes.pageMore"] };
    const read = LayoutReader.read({ ...saved(), viewToolbars: { "notes.page": arrangement } });

    expect([read.toolbarsOf("notes.page"), read.toolbars, LayoutReader.read(saved()).viewToolbars.size])
      .toEqual([new ToolbarLayout([["notes.pageMain"]], ["notes.pageMore"]), ToolbarLayout.EMPTY, 0]);
    expect(read.toJson()).toEqual({ ...saved(), viewToolbars: { "notes.page": arrangement } });
    expect(failure({ ...saved(), viewToolbars: { page: arrangement } }).path).toBe("$.viewToolbars");
    expect(failure({ ...saved(), viewToolbars: { "notes.page": { rows: [{ toolbars: [] }], hidden: [] } } }).path).toBe("$.viewToolbars");
  });

  it("reads the person's wanted middle when the layout has one, and refuses one that is not valid", () => {
    expect(LayoutReader.read({ ...saved(), middleSize: 20 }).middleSize).toBe(20);
    expect(LayoutReader.read(saved()).middleSize).toBeNull();
    expect(LayoutReader.read({ ...saved(), middleSize: 20 }).toJson()).toEqual({ ...saved(), middleSize: 20 });
    expect(failure({ ...saved(), middleSize: "wide" }).path).toBe("$.middleSize");
    expect(failure({ ...saved(), middleSize: -1 }).path).toBe("$");
    expect(failure({ ...saved(), middleSize: 40 }).path).toBe("$");
  });

  it("reads a maximized dock and the docks it folded, and a dock saved without either as neither", () => {
    const read = LayoutReader.read(saved({ Left: { root: { tabs: [{ view: "files.tree" }], active: 0 }, size: null, collapsed: false, maximized: true },
      Right: { root: { tabs: [{ view: "git.changes" }], active: 0 }, size: null, collapsed: true, folded: true } }));

    expect([read.maximizedSide, read.dock(DockSide.Right).isFolded, read.dock(DockSide.Bottom).isFolded]).toEqual([DockSide.Left, true, false]);
    expect(LayoutReader.read(read.toJson())).toEqual(read);
  });

  it("reads which docks have Auto-hide, and none for a layout saved without it", () => {
    const read = LayoutReader.read(saved({ Left: { root: { tabs: [{ view: "files.tree" }], active: 0 }, size: 20, collapsed: true, autoHide: true } }));

    expect([read.dock(DockSide.Left).isAutoHide, read.dock(DockSide.Left).size, LayoutReader.read(saved()).dock(DockSide.Left).isAutoHide]).toEqual([true, 20, false]);
    expect(LayoutReader.read(read.toJson())).toEqual(read);
  });

  it("reads the views closed in a dock, passing over a name no view can have, and a dock saved without them as none", () => {
    const read = LayoutReader.read(saved({ Left: { ...dock(null, null, true), closedViews: ["files.search", "search", "gone.view"] } }));

    expect([DockSide.Left, DockSide.Right].map(t => read.dock(t).closedViews)).toEqual([["files.search", "gone.view"], []]);
    expect(LayoutReader.read(read.toJson())).toEqual(read);
    expect(failure(saved({ Left: { ...dock(null, null, true), closedViews: "files.search" } })).path).toBe("$.docks.Left.closedViews");
  });

  it("writes back what it read, including views whose modules are absent", () => {
    expect(LayoutReader.read(full).toJson()).toEqual(full);
    expect(LayoutReader.read(JsonReader.parse(JSON.stringify(LayoutReader.read(full).toJson())).toJson())).toEqual(LayoutReader.read(full));
  });

  it("reads which documents group is active by its position, and the first when the layout names none or a position it lacks", () => {
    const beside = {
      axis: "Horizontal",
      children: [{ tabs: [{ document: "notes.note", instance: "plan" }], active: 0, documents: true, weight: 0.5 }, { tabs: [{ document: "notes.note", instance: "todo" }], active: 0, documents: true, weight: 0.5 }]
    };
    const { activeDocuments, ...unnamed } = saved({}, beside);
    const active = (json: Record<string, unknown>): string | undefined => LayoutReader.read(json).documents.active?.key;

    expect([activeDocuments, active(unnamed)]).toEqual([0, "document/notes.note/plan"]);
    expect([active({ ...unnamed, activeDocuments: 1 }), active({ ...unnamed, activeDocuments: 7 })]).toEqual(["document/notes.note/todo", "document/notes.note/plan"]);
    expect(failure({ ...unnamed, activeDocuments: "second" }).path).toBe("$.activeDocuments");
  });

  it("reads a tab saved under a document's former name as that document in its place, unless the layout already holds the document's tab", () => {
    const formerNames = new Map([["notes.sheet", "notes.note"], ["notes.page", "notes.note"]]);
    const middle = {
      axis: "Horizontal",
      children: [
        { tabs: [{ document: "notes.sheet", instance: "plan" }, { view: "git.changes" }, { document: "notes.page", instance: "list" }, { document: "notes.page", instance: "plan" }], active: 0, documents: true, weight: 0.5 },
        { tabs: [{ document: "notes.note", instance: "todo" }, { document: "notes.sheet", instance: "todo" }], active: 1, documents: true, weight: 0.5 }
      ]
    };
    const layout = LayoutReader.read(saved({}, middle), formerNames);

    expect(layout.groups.map(t => t.tabs.map(tab => tab.key))).toEqual([
      ["document/notes.note/plan", "view/git.changes", "document/notes.note/list", "document/notes.page/plan"],
      ["document/notes.note/todo", "document/notes.sheet/todo"]
    ]);
    expect(layout.documents.active).toEqual(plan);
    expect(LayoutReader.read(saved({}, middle))).toEqual(LayoutReader.read(saved({}, middle), new Map()));
    expect(LayoutReader.read(saved({}, middle)).groups.flatMap(t => t.tabs).map(t => t.key)).toContain("document/notes.sheet/plan");
  });

  it("reads the saved titles of tabs under a document's former name as the document's titles, and none when the layout has no titles", () => {
    const formerNames = new Map([["notes.sheet", "notes.note"]]);
    const middle = { tabs: [{ document: "notes.sheet", instance: "plan" }, { document: "notes.note", instance: "todo" }, { document: "notes.sheet", instance: "todo" }], active: 0, documents: true };
    const titles = { "document/notes.sheet/plan": "Plan", "document/notes.sheet/todo": "Old todo", "document/notes.note/todo": "Todo" };

    expect([...LayoutReader.readTitles({ ...saved({}, middle), titles }, formerNames)]).toEqual([
      ["document/notes.note/plan", "Plan"], ["document/notes.sheet/todo", "Old todo"], ["document/notes.note/todo", "Todo"]
    ]);
    expect([...LayoutReader.readTitles({ ...saved({}, middle), titles })].map(([key]) => key)).toEqual(Object.keys(titles));
    expect(LayoutReader.readTitles(saved({}, middle), formerNames).size).toBe(0);
  });

  it("reads a group marked as not the documents group as a view group", () => {
    expect(LayoutReader.read(saved({ Left: dock({ ...group({ view: "files.tree" }), documents: false }) })).dock(DockSide.Left).root)
      .toEqual(new TabGroup(1, [files], files));
  });

  it("refuses a value that is not a layout object", () => {
    expect(failure("layout").path).toBe("$");
    expect(failure([]).path).toBe("$");
  });

  it("refuses older and newer format versions and a missing version", () => {
    expect(failure(saved({}, documents, 3)).message).toBe("$: Layout format version 3 is not supported; this build reads versions 1 and 2.");
    expect(failure(saved({}, documents, 0)).path).toBe("$");
    expect(failure(saved({}, documents, 1.5)).path).toBe("$.version");
    expect(failure({ docks: saved()["docks"], middle: documents }).path).toBe("$.version");
  });

  it("collapses every empty dock of a layout saved before empty docks started collapsed, keeps a dock with a group as saved, and writes the new version", () => {
    const old = LayoutReader.read(saved({ Right: dock(null, 20, true), Bottom: dock(group({ view: "terminal.shell", instance: "1" })) }, documents, 1));
    const current = LayoutReader.read(saved({}, documents, 2));

    expect([Object.values(DockSide).map(t => old.dock(t).isCollapsed), old.dock(DockSide.Right).size, old.toJson()["version"]]).toEqual([[true, true, false], 20, 2]);
    expect(Object.values(DockSide).map(t => current.dock(t).isCollapsed)).toEqual([false, false, false]);
  });

  it("names the dock that is missing or has invalid fields", () => {
    expect(failure({ version: 2, docks: { Left: dock(), Right: dock() }, middle: documents }).path).toBe("$.docks.Bottom");
    expect(failure(saved({ Left: dock(null, "wide") })).path).toBe("$.docks.Left.size");
    expect(failure(saved({ Left: { root: null, size: null } })).path).toBe("$.docks.Left.collapsed");
    expect(failure(saved({ Left: dock(null, -5) })).path).toBe("$.docks.Left");
    expect(failure(saved({ Left: dock(null, -5) })).cause).toBeInstanceOf(ArgumentOutOfRangeException);
  });

  it("names a node that is neither a split nor a group and a split that is not valid", () => {
    expect(failure(saved({ Left: dock({ size: 3 }) })).path).toBe("$.docks.Left.root");
    expect(failure(saved({}, { axis: "Diagonal", children: [] })).path).toBe("$.middle.axis");
    expect(failure(saved({}, { axis: "Vertical", children: [{ ...documents }] })).path).toBe("$.middle.children.0.weight");
    expect(failure(saved({}, { axis: "Vertical", children: [{ ...documents, weight: 1 }] })).path).toBe("$.middle");
    expect(failure(saved({}, { axis: "Vertical", children: [{ ...documents, weight: 1 }] })).cause).toBeInstanceOf(ArgumentException);
  });

  it("names a group whose active tab is missing or whose tabs are not valid", () => {
    expect(failure(saved({ Left: dock({ tabs: [{ view: "files.tree" }], active: 1 }) })).path).toBe("$.docks.Left.root");
    expect(failure(saved({ Left: dock({ tabs: [{ view: "files.tree" }], active: null }) })).path).toBe("$.docks.Left.root");
    expect(failure(saved({ Left: dock(group({ view: "files.tree" }, { view: "files.tree" })) })).path).toBe("$.docks.Left.root");
    expect(failure(saved({ Left: dock(group({ document: "notes.note" })) })).path).toBe("$.docks.Left.root");
    expect(failure(saved({ Left: dock(group({ tool: "files.tree" })) })).path).toBe("$.docks.Left.root.tabs.0");
    expect(failure(saved({ Left: dock(group({ view: "tree" })) })).path).toBe("$.docks.Left.root.tabs.0");
    expect(failure(saved({ Left: dock(group({ document: "Notes" })) })).path).toBe("$.docks.Left.root.tabs.0");
    expect(failure(saved({ Left: dock(group({ view: "terminal.shell", instance: 1 })) })).path).toBe("$.docks.Left.root.tabs.0.instance");
  });

  it("reads and writes a group's activation order, starts it from the active tab when the layout has none, and leaves out positions the group lacks", () => {
    const tabs = [{ view: "files.tree" }, { view: "files.search" }, { view: "git.changes" }];
    const read = LayoutReader.read(saved({ Left: dock({ tabs, active: 2, recent: [2, 0, 1] }) }));
    const bare = LayoutReader.read(saved({ Left: dock({ tabs, active: 2 }) }));
    const odd = LayoutReader.read(saved({ Left: dock({ tabs, active: 2, recent: [7, -1, 1.5, 0, 0] }) }));
    const left = (layout: Layout): TabGroup | undefined => layout.dock(DockSide.Left).root?.groups[0];

    expect([left(read)?.recent, left(bare)?.recent, left(odd)?.recent]).toEqual([[changes, files, search], [changes], [changes, files]]);
    expect([left(read)?.without(changes)?.active, left(bare)?.without(changes)?.active]).toEqual([files, search]);
    expect(read.toJson()).toEqual(saved({ Left: dock({ tabs, active: 2, recent: [2, 0, 1] }) }));
    expect(failure(saved({ Left: dock({ tabs, active: 2, recent: "2" }) })).path).toContain("$.docks.Left.root");
  });

  it("reads and writes a group's preview, reads a missing or empty one as none, and names a preview outside its group", () => {
    const read = LayoutReader.read(saved({ Left: dock({ tabs: [{ view: "files.tree" }, { view: "files.search" }], active: 0, preview: 1 }) }, { ...documents, preview: null }));

    expect(read.dock(DockSide.Left).root?.groups[0]?.preview).toEqual(search);
    expect(read.documents.preview).toBeNull();
    expect(read.toJson()).toEqual(saved({ Left: dock({ tabs: [{ view: "files.tree" }, { view: "files.search" }], active: 0, preview: 1 }) }));
    expect(failure(saved({ Left: dock({ tabs: [{ view: "files.tree" }], active: 0, preview: 1 }) })).path).toBe("$.docks.Left.root");
  });

  it("refuses a layout without one documents group in the middle", () => {
    expect(failure(saved({ Left: dock(documents) })).path).toBe("$");
    expect(failure(saved({}, group({ view: "files.tree" }))).path).toBe("$");
    expect(failure(saved({}, group({ view: "files.tree" }))).message).toBe("$: The value does not describe a valid part of a layout.");
  });
});
