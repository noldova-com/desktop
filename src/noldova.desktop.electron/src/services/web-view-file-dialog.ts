/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { basename } from "node:path";

import "@noldova/context.core";

import type { IDialogHost } from "../interfaces/i-dialog-host.js";
import type { WebViewFileRequest } from "../models/web-view-file-request.js";
import { Resources } from "../resources.js";
import type { OpenWindow } from "./open-window.js";
import type { PageFolderReader } from "./page-folder.reader.js";

export class WebViewFileDialog {
  private readonly dialog: IDialogHost;
  private readonly findWindow: (windowId: number) => OpenWindow | null;
  private readonly askOnceAsync: (open: OpenWindow, askAsync: () => Promise<readonly string[]>) => Promise<readonly string[] | null>;
  private readonly folders: PageFolderReader;

  public constructor(dialog: IDialogHost, findWindow: (windowId: number) => OpenWindow | null,
    askOnceAsync: (open: OpenWindow, askAsync: () => Promise<readonly string[]>) => Promise<readonly string[] | null>, folders: PageFolderReader) {
    this.dialog = dialog;
    this.findWindow = findWindow;
    this.askOnceAsync = askOnceAsync;
    this.folders = folders;
  }

  public async askAsync(windowId: number, request: WebViewFileRequest): Promise<readonly string[]> {
    const open = this.findWindow(windowId);
    if (Object.isNull(open))
      return [];
    return await this.askOnceAsync(open, () => request.isFolder ? this.askForFolderAsync(open.window.id, request) : this.askForFilesAsync(open.window.id, request)) ?? [];
  }

  private async askForFilesAsync(windowId: number, request: WebViewFileRequest): Promise<readonly string[]> {
    const extensions = request.extensions;
    const { canceled, filePaths } = await this.dialog.showOpenDialog(windowId, {
      properties: request.isMultiple ? [Resources.openFileProperty, Resources.multiSelectionsProperty] : [Resources.openFileProperty],
      ...extensions.length === 0 ? {} : {
        filters: request.isSavedPage ? [{ name: Resources.savedPagesFilter, extensions: [...extensions] }]
          : [{ name: Resources.pageFilesFilter, extensions: [...extensions] }, { name: Resources.allFilesFilter, extensions: [Resources.anyExtension] }]
      }
    });
    return canceled ? [] : filePaths;
  }

  private async askForFolderAsync(windowId: number, request: WebViewFileRequest): Promise<readonly string[]> {
    const { canceled, filePaths: [folder] } = await this.dialog.showOpenDialog(windowId, { properties: [Resources.openDirectoryProperty] });
    if (canceled || Object.isUndefined(folder))
      return [];
    const { fileCount, hasFolders, problem } = await this.folders.readAsync(folder);
    const name = basename(folder);
    if (!Object.isNull(problem)) {
      await this.dialog.showMessageBox(windowId, {
        type: Resources.warningBoxType, message: Resources.formatPageFolderRefused(name), detail: problem, buttons: [Resources.okButton], defaultId: 0, cancelId: 0, noLink: true
      });
      return [];
    }
    const { response } = await this.dialog.showMessageBox(windowId, {
      type: Resources.warningBoxType, message: Resources.formatPageFolderQuestion(name, request.site), detail: Resources.formatPageFolderDetail(fileCount, hasFolders),
      buttons: [Resources.uploadButton, Resources.cancelButton], defaultId: 1, cancelId: 1, noLink: true
    });
    return response === 0 ? [folder] : [];
  }
}
