/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";

import type { OwnershipRecord } from "../../src/models/ownership-record.js";
import type { HeldOwnershipRecord } from "../../src/services/ownership/held-ownership-record.js";
import { OwnershipRecordFile } from "../../src/services/ownership/ownership-record-file.js";

export class OwnershipRecordFixture {
  public static writeAsync(root: string, record: OwnershipRecord): Promise<void> {
    return OwnershipRecordFixture.changeAsync(root, t => t.writeAsync(record));
  }

  public static emptyAsync(root: string): Promise<void> {
    return OwnershipRecordFixture.changeAsync(root, () => Promise.resolve());
  }

  private static async changeAsync(root: string, change: (held: HeldOwnershipRecord) => Promise<void>): Promise<void> {
    const held = await new OwnershipRecordFile(root).takeAsync();
    if (Object.isNull(held))
      throw new Error("Something else is in the place of the record.");
    try {
      await held.emptyAsync();
      await change(held);
    }
    finally {
      await held.closeAsync();
    }
  }
}
