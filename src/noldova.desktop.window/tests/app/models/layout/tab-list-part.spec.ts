/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { DockSide } from "../../../../src/app/enums/dock-side";
import { Bounds } from "../../../../src/app/models/layout/bounds";
import { DocumentTab } from "../../../../src/app/models/layout/document-tab";
import { GroupFrame } from "../../../../src/app/models/layout/group-frame";
import { Layout } from "../../../../src/app/models/layout/layout";
import { TabGroup } from "../../../../src/app/models/layout/tab-group";
import { TabListPart } from "../../../../src/app/models/layout/tab-list-part";
import { ViewRegistry } from "../../../../src/app/models/layout/view-registry";
import { ViewTab } from "../../../../src/app/models/layout/view-tab";
import { ViewType } from "../../../../src/app/models/layout/view-type";

describe("TabListPart", () => {
  const area = new Bounds(10, 0, 40, 20);
  const registry = new ViewRegistry([new ViewType("files.tree", DockSide.Left, false)], ["notes.note"]);
  const group = Layout.createDefault(registry).openDocument(new DocumentTab("notes.note", "plan")).documents;

  function titles(...places: readonly (readonly [number, number, number, number])[]): readonly (string | null)[] {
    return TabListPart.of(places.map(([x, y, width, height]) => new GroupFrame(group, new Bounds(x, y, width, height), null)), area).map(t => t.title);
  }

  it("leaves the only part without a title", () => {
    expect(titles([10, 0, 40, 20])).toEqual([null]);
  });

  it("names two parts by the side each stands at, from the left or from the top", () => {
    expect([titles([30, 0, 20, 20], [10, 0, 20, 20]), titles([10, 10, 40, 10], [10, 0, 40, 10])]).toEqual([["Left", "Right"], ["Top", "Bottom"]]);
  });

  it("names four parts by the corner each stands in", () => {
    expect(titles([30, 10, 20, 10], [10, 10, 20, 10], [30, 0, 20, 10], [10, 0, 20, 10])).toEqual(["Top left", "Top right", "Bottom left", "Bottom right"]);
  });

  it("names four parts by the corner each touches when their dividers stand at different heights", () => {
    expect(titles([10, 0, 20, 12], [10, 12, 20, 8], [30, 0, 20, 6], [30, 6, 20, 14])).toEqual(["Top left", "Top right", "Bottom left", "Bottom right"]);
    const frames = [[10, 12, 20, 8], [30, 6, 20, 14], [30, 0, 20, 6], [10, 0, 20, 12]].map(([x = 0, y = 0, width = 0, height = 0], index) => {
      const tab = new ViewTab("files.tree", String(index));
      return new GroupFrame(new TabGroup(index + 1, [tab], tab), new Bounds(x, y, width, height), null);
    });

    expect(TabListPart.of(frames, area).map(t => [t.group.id, t.title])).toEqual([[4, "Top left"], [3, "Top right"], [1, "Bottom left"], [2, "Bottom right"]]);
  });

  it("numbers the parts of any other arrangement in reading order", () => {
    expect([titles([10, 0, 20, 20], [30, 0, 20, 10], [30, 10, 20, 10]), titles([10, 0, 10, 20], [20, 0, 10, 20], [30, 0, 10, 20], [40, 0, 10, 20])])
      .toEqual([["Pane 1", "Pane 2", "Pane 3"], ["Pane 1", "Pane 2", "Pane 3", "Pane 4"]]);
  });

  it("lists the parts from the top and then from the left", () => {
    const frameOf = (id: number, bounds: Bounds): GroupFrame => {
      const tab = new ViewTab("files.tree", String(id));
      return new GroupFrame(new TabGroup(id, [tab], tab), bounds, null);
    };
    const frames = [frameOf(1, new Bounds(10, 10, 40, 10)), frameOf(2, new Bounds(30, 0, 20, 10)), frameOf(3, new Bounds(10, 0, 20, 10))];

    expect(TabListPart.of(frames, area).map(t => t.group.id)).toEqual([3, 2, 1]);
  });
});
