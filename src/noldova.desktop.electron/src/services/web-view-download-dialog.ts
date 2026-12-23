/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";

import type { IDialogHost } from "../interfaces/i-dialog-host.js";
import { Resources } from "../resources.js";
import type { OpenWindow } from "./open-window.js";

export class WebViewDownloadDialog {
  private readonly dialog: IDialogHost;
  private readonly findWindow: (windowId: number) => OpenWindow | null;

  public constructor(dialog: IDialogHost, findWindow: (windowId: number) => OpenWindow | null) {
    this.dialog = dialog;
    this.findWindow = findWindow;
  }

  public async askAsync(windowId: number, defaultPath: string): Promise<string | null> {
    const open = this.findWindow(windowId);
    if (Object.isNull(open))
      return null;
    open.tellFileDialogOpened();
    const { canceled, filePath } = await this.dialog.showSaveDialog(open.window.id, { defaultPath, properties: [Resources.showOverwriteConfirmationProperty] });
    return canceled || filePath.length === 0 ? null : filePath;
  }
}
