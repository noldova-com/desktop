/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { QuitChoice } from "../enums/quit-choice.js";
import type { IDialogHost } from "../interfaces/i-dialog-host.js";
import type { QuitNotice } from "../models/quit-notice.js";
import { Resources } from "../resources.js";

export class QuitNoticeBox {
  private readonly dialog: Pick<IDialogHost, "showMessageBox">;

  public constructor(dialog: Pick<IDialogHost, "showMessageBox">) {
    this.dialog = dialog;
  }

  public async askAsync(windowId: number | null, notice: QuitNotice, signal: AbortSignal): Promise<QuitChoice> {
    const choices = notice.losesText ? [QuitChoice.Cancel, QuitChoice.QuitNow] : [QuitChoice.QuitNow, QuitChoice.Cancel];
    const { response } = await this.dialog.showMessageBox(windowId, {
      type: Resources.warningBoxType,
      message: notice.title,
      detail: notice.paragraphs.join(Resources.paragraphBreak),
      buttons: choices.map(t => t === QuitChoice.QuitNow ? notice.quitText : Resources.cancelButton),
      defaultId: 0,
      cancelId: choices.indexOf(QuitChoice.Cancel),
      noLink: true,
      signal
    });
    return choices[response] ?? QuitChoice.Cancel;
  }
}
