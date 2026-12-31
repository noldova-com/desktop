/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { DocumentTab } from "../../../../src/app/models/layout/document-tab";
import { ViewRegistry } from "../../../../src/app/models/layout/view-registry";
import { LayoutFixture } from "../../../fixtures/layout.fixture";

describe("DocumentTab", () => {
  it("stays in its group and is available while its document type is registered", () => {
    const registry = LayoutFixture.createRegistry();

    expect(new DocumentTab("notes.note", "plan").isMovable).toBe(false);
    expect(new DocumentTab("notes.note", "plan").leadsSpinner).toBe(true);
    expect(new DocumentTab("notes.note", "plan").staysInDock).toBe(false);
    expect(new DocumentTab("notes.note", "plan").reopensInDock).toBe(false);
    expect(new DocumentTab("notes.note", "plan").isAvailable(registry)).toBe(true);
    expect(new DocumentTab("files.tree").isAvailable(registry)).toBe(false);
  });

  it("shows the work dot while its document type asks for it", () => {
    const dotted = new ViewRegistry([], ["notes.note", "desktop.settings"], new Map(), new Set(), new Map(), new Set(), new Set(["notes.note"]));

    expect([new DocumentTab("notes.note", "plan").showsWorkDot(dotted), new DocumentTab("desktop.settings").showsWorkDot(dotted),
      new DocumentTab("notes.note", "plan").showsWorkDot(LayoutFixture.createRegistry())]).toEqual([true, false, false]);
  });

  it("writes its name and any instance", () => {
    expect(new DocumentTab("desktop.settings").toJson()).toEqual({ document: "desktop.settings" });
    expect(new DocumentTab("notes.note", "plan").toJson()).toEqual({ document: "notes.note", instance: "plan" });
  });
});
