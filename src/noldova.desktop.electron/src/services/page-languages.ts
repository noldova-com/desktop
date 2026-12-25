/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";

import type { IApplicationHost } from "../interfaces/i-application-host.js";
import { Resources } from "../resources.js";

export class PageLanguages {
  public static name(app: Pick<IApplicationHost, "getPreferredSystemLanguages">, platform: string, environment: NodeJS.ProcessEnv): void {
    if (platform === Resources.linuxPlatform && !app.getPreferredSystemLanguages().some(t => Resources.languageTagPattern.test(t)))
      environment[Resources.languageVariable] = Resources.unnamedLanguage;
  }
}
