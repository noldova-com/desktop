/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { DestroyRef, ErrorHandler, Injectable, PendingTasks, type Signal, type WritableSignal, inject, signal } from "@angular/core";

import { PreloadBridgeService } from "./preload-bridge.service.js";

@Injectable({ providedIn: "root" })
export class WindowFrontService {
  private readonly inFrontValue: WritableSignal<boolean> = signal(false);
  private hasEvent: boolean = false;

  public readonly isInFront: Signal<boolean> = this.inFrontValue.asReadonly();

  public constructor() {
    const bridge = inject(PreloadBridgeService);
    const errors = inject(ErrorHandler);
    inject(DestroyRef).onDestroy(bridge.onInFront(t => {
      this.hasEvent = true;
      this.inFrontValue.set(t);
    }));
    void inject(PendingTasks).run(() => bridge.readInFrontAsync().then(t => {
      if (!this.hasEvent)
        this.inFrontValue.set(t);
    }, (error: unknown) => errors.handleError(error)));
  }
}
