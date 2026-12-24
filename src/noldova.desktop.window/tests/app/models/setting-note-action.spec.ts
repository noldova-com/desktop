/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { ArgumentException } from "@noldova/context.exceptions";

import { SettingNoteAction } from "../../../src/app/models/setting-note-action";

describe("SettingNoteAction", () => {
  it("keeps its title and command", () => {
    const action = new SettingNoteAction("Let it go", "notes.letGo");

    expect([action.title, action.command]).toEqual(["Let it go", "notes.letGo"]);
  });

  it("refuses a blank title and an invalid command", () => {
    expect(() => new SettingNoteAction(" ", "notes.letGo")).toThrowError(ArgumentException);
    expect(() => new SettingNoteAction("Let it go", "letGo")).toThrowError(ArgumentException);
  });
});
