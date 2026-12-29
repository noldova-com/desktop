/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { DocumentTab } from "../../../src/app/models/layout/document-tab";
import { Layout } from "../../../src/app/models/layout/layout";
import { ViewRegistry } from "../../../src/app/models/layout/view-registry";
import { PendingTabGroup } from "../../../src/app/models/pending-tab-group";

describe("PendingTabGroup", () => {
  it("is known to a layout that already holds one of its documents only when it was asked for as its module started", () => {
    const layout = Layout.createDefault(new ViewRegistry([], [])).openDocument(new DocumentTab("notes.note", "plan"));
    const pending = (isEarly: boolean, ...instances: readonly string[]): PendingTabGroup =>
      new PendingTabGroup("notes", "notes.note", { name: "Trip", color: "Blue", instances }, isEarly, 4);

    expect([pending(true, "todo", "plan"), pending(true, "todo"), pending(false, "plan")].map(t => t.isKnownTo(layout))).toEqual([true, false, false]);
  });
});
