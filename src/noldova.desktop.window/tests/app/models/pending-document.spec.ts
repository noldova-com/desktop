/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { DocumentHeading } from "../../../src/app/models/document-heading";
import { PendingDocument } from "../../../src/app/models/pending-document";

describe("PendingDocument", () => {
  it("is kept out of preview only when the same document is kept, and stays as it is for another", () => {
    const pending = new PendingDocument("notes", "notes.note", "plan", new DocumentHeading("Plan"), true, "todo", false, true, 4);

    const kept = pending.kept("notes", "notes.note", "plan");

    expect([kept.moduleId, kept.name, kept.instance, kept.heading.text, kept.isPreview, kept.after, kept.activates, kept.isEarly, kept.order]).toEqual(["notes", "notes.note", "plan", "Plan", false, "todo", false, true, 4]);
    expect(pending.isPreview).toBe(true);
    expect([pending.kept("notes", "notes.note", "todo"), pending.kept("notes", "notes.other", "plan"), pending.kept("tasks", "notes.note", "plan")])
      .toEqual([pending, pending, pending]);
  });

  it("has its page made only when the same document is asked for, also after it is kept or takes a new title", () => {
    const pending = new PendingDocument("notes", "notes.note", "plan", new DocumentHeading("Plan"), true, "todo", false, true, 4);

    const prepared = pending.prepared("notes", "notes.note", "plan");

    expect([prepared.moduleId, prepared.name, prepared.instance, prepared.heading.text, prepared.isPreview, prepared.after, prepared.activates, prepared.isEarly, prepared.order])
      .toEqual(["notes", "notes.note", "plan", "Plan", true, "todo", false, true, 4]);
    expect([pending, prepared, prepared.kept("notes", "notes.note", "plan"), prepared.updated("notes", "notes.note", "plan", "Launch plan", null)].map(t => t.isPrepared)).toEqual([false, true, true, true]);
    expect(pending.prepared("notes", "notes.note", "todo")).toBe(pending);
  });

  it("takes a new title and breadcrumb only for the same document, keeping what is left out", () => {
    const pending = new PendingDocument("notes", "notes.note", "plan", new DocumentHeading("Plan", ["Notes"]), true, null, false, true, 4);

    const renamed = pending.updated("notes", "notes.note", "plan", "Launch plan", null);
    const moved = renamed.updated("notes", "notes.note", "plan", null, ["Notes", "Archive"], "folder");
    const retitled = moved.updated("notes", "notes.note", "plan", "Plan", null);

    expect([renamed.heading.text, moved.heading.text, moved.isPreview, moved.after, moved.activates, moved.isEarly, moved.order]).toEqual(["Notes / Launch plan", "Notes / Archive / Launch plan", true, null, false, true, 4]);
    expect([renamed.heading.icon, moved.heading.icon, retitled.heading.icon]).toEqual([null, "folder", "folder"]);
    expect([pending.updated("notes", "notes.note", "todo", "Todo", null), pending.updated("tasks", "notes.note", "plan", "Todo", null)]).toEqual([pending, pending]);
  });
});
