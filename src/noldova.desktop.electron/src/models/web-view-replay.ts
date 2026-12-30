/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { IKeyStroke } from "@noldova/desktop.protocol";

import type { HeldInputKind } from "../enums/held-input-kind.js";

export class WebViewReplay {
  public readonly stroke: IKeyStroke;
  public readonly isAutoRepeat: boolean;
  public readonly kind: HeldInputKind;
  public readonly sentAt: number;

  public constructor(stroke: IKeyStroke, isAutoRepeat: boolean, kind: HeldInputKind, sentAt: number) {
    this.stroke = stroke;
    this.isAutoRepeat = isAutoRepeat;
    this.kind = kind;
    this.sentAt = sentAt;
  }
}
