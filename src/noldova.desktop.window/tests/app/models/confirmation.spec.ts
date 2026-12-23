/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { ArgumentException } from "@noldova/context.exceptions";

import { Confirmation } from "../../../src/app/models/confirmation";

describe("Confirmation", () => {
  it("keeps its title, text and confirming button's text", () => {
    const question = new Confirmation("Delete this note?", "It is deleted for good.", "Delete the note");

    expect([question.title, question.text, question.confirmLabel]).toEqual(["Delete this note?", "It is deleted for good.", "Delete the note"]);
  });

  it.each([[true, true], [false, false], [undefined, false]])("destroys something only when it says so: %s", (isDestructive, expected) => {
    expect(new Confirmation("Delete this note?", "It is deleted for good.", "Delete the note", isDestructive).isDestructive).toBe(expected);
  });

  it.each([
    [" ", "It is deleted for good.", "Delete the note"],
    ["Delete this note?", " ", "Delete the note"],
    ["Delete this note?", "It is deleted for good.", " "]
  ])("refuses a blank part: %j, %j, %j", (title, text, confirmLabel) => {
    expect(() => new Confirmation(title, text, confirmLabel)).toThrowError(ArgumentException);
  });
});
