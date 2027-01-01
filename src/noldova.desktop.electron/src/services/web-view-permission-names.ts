/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { WebViewPermission } from "@noldova/desktop.protocol";

import { Resources } from "../resources.js";

export class WebViewPermissionNames {
  private static readonly MEDIA: ReadonlyMap<string, WebViewPermission> = new Map([
    [Resources.videoMedia, WebViewPermission.Camera],
    [Resources.audioMedia, WebViewPermission.Microphone]
  ]);

  public static read(permission: string, media: readonly string[]): readonly WebViewPermission[] {
    if (permission === Resources.clipboardReadPermission)
      return [WebViewPermission.ClipboardRead];
    if (permission === Resources.protectedContentPermission)
      return [WebViewPermission.ProtectedContent];
    if (permission !== Resources.mediaPermission || !media.every(t => WebViewPermissionNames.MEDIA.has(t)))
      return [];
    return [...WebViewPermissionNames.MEDIA].filter(([name]) => media.includes(name)).map(([, t]) => t);
  }
}
