/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { JsonReader } from "@noldova/context.json";

import { Resources } from "../../resources.js";
import { QuitNotice } from "./quit-notice.js";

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

  public static fromJson(value: unknown): QuitQuestion {
    const json = JsonReader.fromValue(value);
    return new QuitQuestion(json.readStringArray(Resources.descriptionsField), json.readBoolean(Resources.isWaitingField), json.readBoolean(Resources.isUpdateField),
      json.hasField(Resources.noticeField) ? QuitNotice.read(json.readObject(Resources.noticeField)) : null, json.hasField(Resources.numberField) ? json.readInteger(Resources.numberField) : 0);
  }

  public get shown(): readonly string[] {
    return this.descriptions.slice(0, Resources.quitListLimit);
  }

  public get hiddenCount(): number {
    return Math.max(0, this.descriptions.length - Resources.quitListLimit);
  }
}
