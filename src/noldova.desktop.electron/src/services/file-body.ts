/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { FileHandle } from "node:fs/promises";

export class FileBody {
  public static streamOf(handle: FileHandle): ReadableStream<Uint8Array> {
    const chunks = handle.createReadStream()[Symbol.asyncIterator]();
    return new ReadableStream<Uint8Array>({
      pull: async controller => {
        const next = await chunks.next();
        if (next.done === true)
          controller.close();
        else
          controller.enqueue(new Uint8Array(next.value));
      },
      cancel: async () => {
        await chunks.return?.();
      }
    });
  }
}
