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
    if (platform === Resources.linuxPlatform && !app.getPreferredSystemLanguages().some(t => Resources.languageTagPattern.test(t))) {
      environment[Resources.earlierLanguageVariable] = environment[Resources.languageVariable] ?? String.empty;
      environment[Resources.languageVariable] = Resources.unnamedLanguage;
    }
  }

  public static restore(environment: NodeJS.ProcessEnv): void {
    const earlier = environment[Resources.earlierLanguageVariable];
    if (Object.isUndefined(earlier))
      return;
    delete environment[Resources.earlierLanguageVariable];
    if (environment[Resources.languageVariable] !== Resources.unnamedLanguage)
      return;
    if (earlier.length > 0)
      environment[Resources.languageVariable] = earlier;
    else
      delete environment[Resources.languageVariable];
  }
}
