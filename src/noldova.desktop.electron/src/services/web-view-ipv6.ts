/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";

import { Resources } from "../resources.js";

export class WebViewIpv6 {
  public static readHextets(address: string): readonly number[] {
    const parse = (part: string): number[] => part === String.empty
      ? []
      : part.split(Resources.ipv6Separator).flatMap(t => {
        if (!t.includes(Resources.ipv4Separator))
          return [Number.parseInt(t, Resources.hextetRadix)];
        const [a = 0, b = 0, c = 0, d = 0] = t.split(Resources.ipv4Separator).map(Number);
        return [(a << Resources.byteBits) | b, (c << Resources.byteBits) | d];
      });
    const [head = String.empty, tail] = address.split(Resources.ipv6ZeroRun);
    const first = parse(head);
    const last = Object.isUndefined(tail) ? [] : parse(tail);
    return [...first, ...new Array<number>(Resources.webViewHextets - first.length - last.length).fill(0), ...last];
  }
}
