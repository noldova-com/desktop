/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { PrivateFolder } from "../services/data-directory/private-folder.js";
import type { ProcessPresence } from "../services/installation/process-presence.js";
import type { OwnershipRecordFile } from "../services/ownership/ownership-record-file.js";
import type { ProcessExecutableReader } from "../services/process/process-executable.reader.js";
import type { ProcessOwnerReader } from "../services/process/process-owner.reader.js";

export interface ILeftoverRuntimeParts {
  readonly presence: Pick<ProcessPresence, "stampAsync">;
  readonly executables: Pick<ProcessExecutableReader, "readAsync" | "isSame">;
  readonly owners: Pick<ProcessOwnerReader, "isOwnAsync">;
  readonly folder: Pick<PrivateFolder, "readPrivatePlaceAsync" | "keepsMarkAsync">;
  readonly records: Pick<OwnershipRecordFile, "readAsync" | "readTextAsync">;
}
