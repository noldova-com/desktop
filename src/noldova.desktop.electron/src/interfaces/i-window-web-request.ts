/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

export interface IWindowWebRequest {
  onBeforeRequest(filter: { readonly urls: string[] },
    listener: (details: { readonly url: string; readonly webContentsId?: number; readonly frame?: { readonly origin: string } | null },
      callback: (response: { readonly cancel: boolean }) => void) => unknown): void;
}
