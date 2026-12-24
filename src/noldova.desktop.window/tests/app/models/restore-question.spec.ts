/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { WorkToStop } from "@noldova/desktop.protocol";

import { RestoreQuestion } from "../../../src/app/models/restore-question";

describe("RestoreQuestion", () => {
  it("shows at most five of the running items and counts the others", () => {
    const question = new RestoreQuestion("notes", "Notes", "2026-12-22T09:05:00.000Z", [], []);
    const work = ["One", "Two", "Three", "Four", "Five", "Six", "Seven"];
    const ids = work.map((_, index) => `id-${index}`);

    const busy = question.withWork(new WorkToStop(ids, work));

    expect([question.shown, question.hiddenCount]).toEqual([[], 0]);
    expect([busy.moduleId, busy.displayName, busy.backupMadeAt]).toEqual(["notes", "Notes", "2026-12-22T09:05:00.000Z"]);
    expect([busy.work, busy.workIds, busy.shown, busy.hiddenCount]).toEqual([work, ids, work.slice(0, 5), 2]);
  });
});
