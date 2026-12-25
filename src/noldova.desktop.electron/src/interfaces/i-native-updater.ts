/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

export interface INativeUpdater {
  setFeedURL(options: { readonly url: string; readonly headers: Record<string, string> }): void;
  checkForUpdates(): void;
  on(event: string, listener: (...values: unknown[]) => void): unknown;
  once(event: string, listener: (...values: unknown[]) => void): unknown;
  removeListener(event: string, listener: (...values: unknown[]) => void): unknown;
  quitAndInstall(): void;
}
