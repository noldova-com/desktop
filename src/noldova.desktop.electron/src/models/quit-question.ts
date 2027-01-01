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
import type { QuitNotice } from "./quit-notice.js";

export class QuitQuestion {
  public readonly descriptions: readonly string[];
  public readonly isWaiting: boolean;
  public readonly isUpdate: boolean;
  public readonly notice: QuitNotice | null;
  public readonly number: number;

  public constructor(descriptions: readonly string[], isWaiting: boolean, isUpdate: boolean, notice: QuitNotice | null = null, number: number = 0) {
    this.descriptions = [...descriptions];
    this.isWaiting = isWaiting;
    this.isUpdate = isUpdate;
    this.notice = notice;
    this.number = number;
  }

  public toJson(): JsonObject {
    const json: JsonObject = { [Resources.descriptionsField]: [...this.descriptions], [Resources.isWaitingField]: this.isWaiting, [Resources.isUpdateField]: this.isUpdate };
    return Object.isNull(this.notice) ? json : { ...json, [Resources.noticeField]: this.notice.toJson(), [Resources.numberField]: this.number };
  }
}
