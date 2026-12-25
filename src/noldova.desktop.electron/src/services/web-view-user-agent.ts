/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { WebViewBrowser } from "@noldova/desktop.protocol";

import { Resources } from "../resources.js";

export class WebViewUserAgent {
  public static format(browser: WebViewBrowser, platform: string, engineVersion: string): string {
    const major = engineVersion.slice(0, engineVersion.indexOf(Resources.versionSeparator));
    const system = platform === Resources.windowsPlatform ? Resources.windowsBrowserSystem
      : platform === Resources.macPlatform ? Resources.macBrowserSystem : Resources.linuxBrowserSystem;
    return Resources.formatBrowserUserAgent(system, major, browser.name, browser.version);
  }
}
