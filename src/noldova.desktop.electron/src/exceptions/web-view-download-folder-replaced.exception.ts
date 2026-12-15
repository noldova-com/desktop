/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Resources } from "../resources.js";
import { ElectronException } from "./electron.exception.js";

export class WebViewDownloadFolderReplacedException extends ElectronException {
  public readonly folder: string;

  public constructor(folder: string) {
    super(Resources.formatWebViewDownloadFolderReplaced(folder));

    this.folder = folder;
  }
}
