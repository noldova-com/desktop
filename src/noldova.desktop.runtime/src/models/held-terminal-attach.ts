/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { RemoteTerminalHandle } from "../services/terminal-host/remote-terminal-handle.js";
import type { HeldTerminalAttachment } from "./held-terminal-attachment.js";

export class HeldTerminalAttach {
  public readonly handle: RemoteTerminalHandle;
  public readonly attachment: HeldTerminalAttachment;

  public constructor(handle: RemoteTerminalHandle, attachment: HeldTerminalAttachment) {
    this.handle = handle;
    this.attachment = attachment;
  }
}
