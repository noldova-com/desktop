/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";

import type { IWebViewFrame } from "../interfaces/i-web-view-frame.js";

export class WebViewFrameOrigins {
  public static read(readFrames: () => readonly IWebViewFrame[]): readonly string[] {
    const frames = WebViewFrameOrigins.tryRead(readFrames) ?? [];
    return frames.map(frame => WebViewFrameOrigins.tryRead(() => frame.origin)).filter(t => !Object.isNullOrUndefined(t));
  }

  private static tryRead<T>(read: () => T): T | null {
    try {
      return read();
    }
    catch {
      return null;
    }
  }
}
