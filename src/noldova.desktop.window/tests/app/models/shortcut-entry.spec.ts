/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { KeyChord } from "@noldova/desktop.protocol";

import { ShortcutEntry } from "../../../src/app/models/shortcut-entry";

describe("ShortcutEntry", () => {
  it("holds a key and the command it runs", () => {
    const key = KeyChord.parse("F6");
    const entry = new ShortcutEntry(key, "files.move");

    expect([entry.key, entry.command]).toEqual([key, "files.move"]);
  });
});
