/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Injectable, inject } from "@angular/core";

import { HeldFocus } from "../models/held-focus.js";
import { Resources } from "../../resources.js";
import { PreloadBridgeService } from "./preload-bridge.service.js";

@Injectable({ providedIn: "root" })
export class InputHoldService {
  private readonly bridge: PreloadBridgeService = inject(PreloadBridgeService);
  private readonly focus: HeldFocus = new HeldFocus(document.body);
  private isHeld: boolean = false;
  private isAsking: boolean = false;

  public listen(): () => void {
    const refuse = (event: KeyboardEvent): void => {
      if (document.body.inert) {
        event.preventDefault();
        event.stopImmediatePropagation();
      }
    };
    window.addEventListener(Resources.keyDownEvent, refuse, true);
    const stop = this.bridge.onHoldInput(t => {
      this.isHeld = t;
      this.apply();
    });
    return () => {
      stop();
      window.removeEventListener(Resources.keyDownEvent, refuse, true);
      this.isHeld = false;
      this.apply();
    };
  }

  public setAsking(isAsking: boolean): void {
    this.isAsking = isAsking;
    this.apply();
  }

  private apply(): void {
    const isInert = this.isHeld && !this.isAsking;
    if (isInert && !document.body.inert)
      this.focus.take();
    document.body.inert = isInert;
    if (!this.isHeld)
      this.focus.giveBack(true);
  }
}
