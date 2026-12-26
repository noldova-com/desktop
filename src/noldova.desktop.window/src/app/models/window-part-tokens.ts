/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { InjectionToken, type Signal, inject } from "@angular/core";

import type { IWindowPartContext } from "../interfaces/i-window-part-context.js";
import { WindowFrontService } from "../services/window-front.service.js";
import type { ContentPaddingRef } from "./content-padding-ref.js";
import { Resources } from "../../resources.js";

export class WindowPartTokens {
  public static readonly context: InjectionToken<IWindowPartContext> = new InjectionToken<IWindowPartContext>(Resources.windowPartContextToken);
  public static readonly contentPadding: InjectionToken<ContentPaddingRef> = new InjectionToken<ContentPaddingRef>(Resources.contentPaddingToken);
  public static readonly shown: InjectionToken<Signal<boolean>> = new InjectionToken<Signal<boolean>>(Resources.shownToken);
  public static readonly activeDocument: InjectionToken<Signal<boolean>> = new InjectionToken<Signal<boolean>>(Resources.activeDocumentToken);
  public static readonly windowInFront: InjectionToken<Signal<boolean>> = new InjectionToken<Signal<boolean>>(Resources.windowInFrontToken,
    { providedIn: "root", factory: () => inject(WindowFrontService).isInFront });
}
