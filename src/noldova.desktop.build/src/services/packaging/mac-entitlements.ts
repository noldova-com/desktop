/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { readFile } from "node:fs/promises";

import "@noldova/context.core";

import { BuildException } from "../../exceptions/build.exception.ts";
import { Resources } from "../../resources.ts";

export class MacEntitlements {
  public static async readWithAsync(file: string, devices: readonly string[]): Promise<string> {
    const text = await readFile(file, Resources.textEncoding);
    const end = text.lastIndexOf(Resources.plistDictionaryEnd);
    if (end < 0)
      throw new BuildException(Resources.formatEntitlementsUnreadable(file));
    const added = [...Resources.macDeviceEntitlements].filter(([device, key]) => devices.includes(device) && !text.includes(key)).map(([, key]) => Resources.formatPlistFlag(key));
    return `${text.slice(0, end)}${added.join(String.empty)}${text.slice(end)}`;
  }
}
