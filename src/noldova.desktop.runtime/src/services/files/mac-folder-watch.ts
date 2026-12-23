/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";

import type { IFolderWatchAddon } from "../../interfaces/i-folder-watch-addon.js";
import type { IMacFolderWatchListener } from "../../interfaces/i-mac-folder-watch-listener.js";
import { Resources } from "../../resources.js";
import { NativeAddon } from "../native/native-addon.js";

export class MacFolderWatch implements Disposable {
  private static readonly packaged: NativeAddon<IFolderWatchAddon> = MacFolderWatch.wrap(NativeAddon.locate(Resources.folderWatchAddonFile));
  private readonly addon: NativeAddon<IFolderWatchAddon>;
  private readonly listener: IMacFolderWatchListener;
  private readonly watch: object;
  private isClosed: boolean = false;

  public constructor(addon: NativeAddon<IFolderWatchAddon>, folder: string, isRecursive: boolean, listener: IMacFolderWatchListener) {
    this.addon = addon;
    this.listener = listener;
    this.watch = addon.expect(addon.load().watchFolder(folder, isRecursive, (kind, names) => this.receive(kind, names)), Object.isObject);
  }

  public static open(folder: string, isRecursive: boolean, listener: IMacFolderWatchListener): MacFolderWatch {
    return new MacFolderWatch(MacFolderWatch.packaged, folder, isRecursive, listener);
  }

  public static wrap(file: string): NativeAddon<IFolderWatchAddon> {
    return new NativeAddon<IFolderWatchAddon>(file, [Resources.watchFolderFunction, Resources.closeWatchFunction]);
  }

  private static isNames(value: unknown): value is readonly (string | null)[] {
    return Array.isArray(value) && value.every(t => Object.isNull(t) || Object.isString(t));
  }

  public close(): void {
    if (this.isClosed)
      return;
    this.isClosed = true;
    this.addon.load().closeWatch(this.watch);
  }

  public [Symbol.dispose](): void {
    this.close();
  }

  private receive(kind: number, names: unknown): void {
    if (this.isClosed)
      return;
    if (kind === Resources.folderWatchStartedKind)
      this.listener.onStarted();
    else if (kind === Resources.folderWatchFailedKind)
      this.listener.onFailed();
    else
      this.listener.onChanged(this.addon.expect(names, MacFolderWatch.isNames));
  }
}
