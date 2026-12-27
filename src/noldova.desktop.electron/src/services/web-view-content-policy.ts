/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";

import { Resources } from "../resources.js";

export class WebViewContentPolicy {
  public static add(headers: Readonly<Record<string, string[]>>, policy: string): Record<string, string[]> {
    const name = Object.keys(headers).find(t => t.toLowerCase() === Resources.contentPolicyHeader) ?? Resources.contentPolicyHeader;
    return { ...headers, [name]: [...headers[name] ?? [], policy] };
  }
}
