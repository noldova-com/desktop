/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { ArgumentException } from "@noldova/context.exceptions";

import { MenuNoteContribution } from "../../../src/app/models/menu-note-contribution";

describe("MenuNoteContribution", () => {
  it("holds its text and refuses a blank one", () => {
    expect(new MenuNoteContribution("No notes yet").text).toBe("No notes yet");
    expect(() => new MenuNoteContribution(" ")).toThrowError(ArgumentException);
  });
});
