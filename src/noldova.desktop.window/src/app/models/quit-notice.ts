/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { JsonReader } from "@noldova/context.json";

import { Resources } from "../../resources.js";

export class QuitNotice {
  public readonly title: string;
  public readonly paragraphs: readonly string[];
  public readonly quitText: string;
  public readonly losesText: boolean;
  public readonly losses: readonly string[];

  public constructor(title: string, paragraphs: readonly string[], quitText: string, losesText: boolean, losses: readonly string[]) {
    this.title = title;
    this.paragraphs = [...paragraphs];
    this.quitText = quitText;
    this.losesText = losesText;
    this.losses = [...losses];
  }

  public static read(json: JsonReader): QuitNotice {
    return new QuitNotice(json.readString(Resources.titleField), json.readStringArray(Resources.paragraphsField), json.readString(Resources.quitTextField),
      json.readBoolean(Resources.losesTextField), json.readStringArray(Resources.lossesField));
  }
}
