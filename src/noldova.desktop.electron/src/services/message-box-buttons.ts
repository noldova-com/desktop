/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { MessageBoxOptions } from "electron";

import "@noldova/context.core";

import { Resources } from "../resources.js";

export class MessageBoxButtons {
  public static adapt(options: MessageBoxOptions, platform: string): MessageBoxOptions {
    const { buttons } = options;
    if (platform !== Resources.linuxPlatform || Object.isUndefined(buttons))
      return options;
    return { ...options, buttons: buttons.map(t => t === Resources.okButton ? Resources.linuxOkButton : t) };
  }
}
