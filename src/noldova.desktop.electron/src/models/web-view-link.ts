/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import type { JsonObject } from "@noldova/context.json";

import { Resources } from "../resources.js";
import type { WebViewPoint } from "./web-view-point.js";

export class WebViewLink {
  public readonly address: string;
  public readonly pointer: WebViewPoint | null;

  public constructor(address: string, pointer: WebViewPoint | null) {
    this.address = address;
    this.pointer = pointer;
  }

  public isSameAs(other: WebViewLink | null): boolean {
    return this.address === other?.address && this.pointer?.x === other.pointer?.x && this.pointer?.y === other.pointer?.y;
  }

  public cut(): WebViewLink {
    const half = Resources.linkAddressLimit / 2;
    return this.address.length <= Resources.linkAddressLimit
      ? this
      : new WebViewLink(`${this.address.slice(0, half - 1)}${Resources.linkAddressCut}${this.address.slice(-half)}`, this.pointer);
  }

  public toJson(window: WebViewPoint | null): JsonObject {
    return {
      [Resources.addressField]: this.address,
      [Resources.linkPointerField]: Object.isNull(this.pointer) || Object.isNull(window)
        ? null
        : { [Resources.xField]: this.pointer.x - window.x, [Resources.yField]: this.pointer.y - window.y }
    };
  }
}
