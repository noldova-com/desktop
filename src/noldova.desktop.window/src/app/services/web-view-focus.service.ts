/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { DOCUMENT, Injectable, inject } from "@angular/core";

import "@noldova/context.core";

import { Resources } from "../../resources.js";
import { PreloadBridgeService } from "./preload-bridge.service.js";

@Injectable({ providedIn: "root" })
export class WebViewFocusService {
  private readonly bridge: PreloadBridgeService = inject(PreloadBridgeService);
  private readonly document: Document = inject(DOCUMENT);

  public runSettled(run: () => void): void {
    if (this.document.activeElement?.localName === Resources.webViewElement)
      void this.bridge.readInFrontAsync().then(run, run);
    else
      run();
  }
}
