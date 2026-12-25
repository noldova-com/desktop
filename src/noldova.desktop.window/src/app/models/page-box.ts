/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import type { JsonReader } from "@noldova/context.json";

import { PageBoxKind } from "../enums/page-box-kind.js";
import { Resources } from "../../resources.js";

export class PageBox {
  public readonly id: number;
  public readonly kind: PageBoxKind;
  public readonly host: string | null;
  public readonly text: string;
  public readonly preset: string;
  public readonly offersStop: boolean;

  public constructor(id: number, kind: PageBoxKind, host: string | null, text: string, preset: string, offersStop: boolean) {
    this.id = id;
    this.kind = kind;
    this.host = host;
    this.text = text;
    this.preset = preset;
    this.offersStop = offersStop;
  }

  public get title(): string {
    return Resources.formatPageBoxTitle(this.host, this.kind !== PageBoxKind.Message);
  }

  public static fromJson(json: JsonReader): PageBox {
    return new PageBox(json.readInteger(Resources.idField), json.readOneOf(Resources.kindField, Object.values(PageBoxKind)), json.readNullableString(Resources.hostField),
      json.readString(Resources.webViewTextField), json.readString(Resources.presetField), json.readBoolean(Resources.offersStopField));
  }
}
