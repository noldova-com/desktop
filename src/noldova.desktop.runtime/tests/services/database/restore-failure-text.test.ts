/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";
import {
  BackupSpaceException, BackupVerificationException, DatabaseDamagedException, UnknownSchemaException, UnknownSchemaFailure
} from "@noldova/desktop.runtime";

import { RestoreFailureText } from "../../../src/services/database/restore-failure-text.js";

@TestClass
export class RestoreFailureTextTests {
  @TestMethod
  public saysWhatKeptTheBackupFromBeingRestored(): void {
    const damaged = "The backup is damaged too. The database is as it was.";

    Assert.areEqual("There wasn't enough disk space to restore the backup. "
      + "The drive with /data needs at least 3 MB free, and it has 1 MB now. Free up some space, then restore the backup again.",
      RestoreFailureText.of(new BackupSpaceException("/data/notes.sqlite", "/data", 3_000_000, 1_000_000)));
    Assert.areEqual(damaged, RestoreFailureText.of(new BackupVerificationException()));
    Assert.areEqual(damaged, RestoreFailureText.of(new DatabaseDamagedException("Notes", "/data/notes.sqlite", 26, "file is not a database")));
    Assert.areEqual("The backup is from another version of the app. The database is as it was.",
      RestoreFailureText.of(new UnknownSchemaException(UnknownSchemaFailure.HistoryNotRecognized, "notes")));
    Assert.areEqual("The backup couldn't be put in its place. The database is as it was, and the log says why.", RestoreFailureText.of(new Error("gone")));
  }
}
