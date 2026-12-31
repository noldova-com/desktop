/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { DestroyRef, ErrorHandler, Injectable, type Signal, type WritableSignal, inject, signal } from "@angular/core";

import "@noldova/context.core";

import type { OtherWindow } from "../models/other-window.js";
import { PreloadBridgeService } from "./preload-bridge.service.js";

@Injectable({ providedIn: "root" })
export class OtherWindowsService {
  private readonly bridge: PreloadBridgeService = inject(PreloadBridgeService);
  private readonly state: WritableSignal<readonly OtherWindow[]> = signal([]);
  private isTold: boolean = false;

  public readonly windows: Signal<readonly OtherWindow[]> = this.state.asReadonly();

  public constructor() {
    const errors = inject(ErrorHandler);
    inject(DestroyRef).onDestroy(this.bridge.onOtherWindows(t => {
      this.isTold = true;
      this.state.set(t);
    }));
    this.readAsync().catch((error: unknown) => errors.handleError(error));
  }

  private async readAsync(): Promise<void> {
    const windows = await this.bridge.readOtherWindowsAsync();
    if (!this.isTold)
      this.state.set(windows);
  }
}
