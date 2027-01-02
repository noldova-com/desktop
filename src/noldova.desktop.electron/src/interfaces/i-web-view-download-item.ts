/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

export interface IWebViewDownloadItem {
  getURL(): string;
  getURLChain(): readonly string[];
  getFilename(): string;
  getMimeType(): string;
  getReceivedBytes(): number;
  getTotalBytes(): number;
  getSavePath(): string;
  getState(): string;
  isPaused(): boolean;
  canResume(): boolean;
  setSavePath(path: string): void;
  setSaveDialogOptions(options: { readonly defaultPath: string }): void;
  pause(): void;
  resume(): void;
  cancel(): void;
  on(event: "updated", listener: () => void): unknown;
  once(event: "done", listener: () => void): unknown;
}
