/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { WebViewSessionRemoval } from "./web-view-session-removal.js";

export class WebViewOpening {
  public readonly profileId: string;
  public readonly removals: (WebViewSessionRemoval | null)[] = [];

  public constructor(profileId: string) {
    this.profileId = profileId;
  }
}
