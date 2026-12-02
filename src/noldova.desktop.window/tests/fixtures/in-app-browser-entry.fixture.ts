/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { IInAppBrowser } from "../../src/app/interfaces/i-in-app-browser";

export class InAppBrowserEntryFixture {
  public readonly browser: IInAppBrowser;
  public readonly log: (message: string) => void;

  public constructor(browser: IInAppBrowser, log: (message: string) => void) {
    this.browser = browser;
    this.log = log;
  }
}
