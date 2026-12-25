/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */
import { type WebViewEvent } from "@noldova/desktop.protocol";

export class ShownQuestion {
  public readonly id: string;
  public readonly origin: string;
  public readonly permissions: string;
  public readonly isFromPress: boolean;

  public constructor(event: WebViewEvent) {
    const { id, origin, permissions, fromPress } = event.details;
    this.id = String(id);
    this.origin = String(origin);
    this.permissions = String(permissions);
    this.isFromPress = fromPress === true;
  }
}
