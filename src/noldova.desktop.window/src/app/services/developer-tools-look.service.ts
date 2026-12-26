/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { DOCUMENT, Injectable, type WritableSignal, afterRenderEffect, inject, signal, untracked } from "@angular/core";
import { AppearanceService } from "@noldova/ui.components.angular";

import { DeveloperToolsLook } from "../models/developer-tools-look.js";
import { PreloadBridgeService } from "./preload-bridge.service.js";

@Injectable({ providedIn: "root" })
export class DeveloperToolsLookService {
  private readonly bridge: PreloadBridgeService = inject(PreloadBridgeService);
  private readonly document: Document = inject(DOCUMENT);
  private readonly isStarted: WritableSignal<boolean> = signal(false);

  public constructor() {
    const appearance = inject(AppearanceService);
    afterRenderEffect(() => {
      appearance.theme();
      appearance.mode();
      if (this.isStarted())
        untracked(() => this.tell());
    });
  }

  public start(): void {
    if (this.isStarted())
      return;
    this.isStarted.set(true);
    this.tell();
  }

  private tell(): void {
    this.bridge.setDeveloperToolsLook(DeveloperToolsLook.read(this.document));
  }
}
