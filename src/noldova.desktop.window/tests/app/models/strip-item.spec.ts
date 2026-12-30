/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { TabSetColor } from "../../../src/app/enums/tab-set-color";
import { DocumentTab } from "../../../src/app/models/layout/document-tab";
import { Layout } from "../../../src/app/models/layout/layout";
import { TabSet } from "../../../src/app/models/layout/tab-set";
import { TabSets } from "../../../src/app/models/layout/tab-sets";
import { StripItem } from "../../../src/app/models/strip-item";
import { LayoutFixture } from "../../fixtures/layout.fixture";

describe("StripItem", () => {
  const [a, b, c, d] = [note("a"), note("b"), note("c"), note("d")];

  function note(name: string): DocumentTab {
    return new DocumentTab("notes.note", name);
  }

  function itemsOf(active: DocumentTab, isFolded: boolean): readonly StripItem[] {
    const layout = [a, b, c, d].reduce((current, t) => current.openDocument(t), Layout.createDefault(LayoutFixture.createRegistry())).activate(active);
    return StripItem.of(layout.documents, new TabSets([new TabSet("trip", "Trip", TabSetColor.Blue, isFolded, [b.key, c.key])]));
  }

  it("puts a group's head before its first tab, and marks where the group starts and ends", () => {
    const items = itemsOf(a, false);

    expect(items.map(t => [t.key, t.index, t.set?.id ?? null, t.tab])).toEqual([[a.key, 0, null, a], ["trip", 1, "trip", null], [b.key, 1, "trip", b], [c.key, 2, "trip", c], [d.key, 3, null, d]]);
    expect(items.map(t => t.anchors)).toEqual([null, "--nol-tab-set-trip-start", null, "--nol-tab-set-trip-end", null]);
  });

  it("shows only the head of a folded group, and beside it the selected tab when the group holds it", () => {
    expect([itemsOf(a, true), itemsOf(c, true)].map(t => t.map(u => u.key))).toEqual([[a.key, "trip", d.key], [a.key, "trip", c.key, d.key]]);
    expect(itemsOf(a, true)[1]?.anchors).toBe("--nol-tab-set-trip-start, --nol-tab-set-trip-end");
    expect(itemsOf(c, true).map(t => t.anchors)).toEqual([null, "--nol-tab-set-trip-start", "--nol-tab-set-trip-end", null]);
  });
});
