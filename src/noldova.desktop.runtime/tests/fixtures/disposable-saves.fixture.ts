/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { BackgroundSaves } from "../../src/services/database/background-saves.js";
import type { LoggedNotesFixture } from "./logged-notes.fixture.js";
import { TextOutputFixture } from "./text-output.fixture.js";

export class DisposableSavesFixture extends BackgroundSaves implements Disposable {
  public constructor(notes: LoggedNotesFixture, output: TextOutputFixture = new TextOutputFixture(), busyTimeout?: number, file: string = notes.file) {
    super(notes.database, file, () => undefined, t => t, output, busyTimeout);
  }

  public [Symbol.dispose](): void {
    this.stop();
  }
}
