/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { ArgumentException } from "@noldova/context.exceptions";
import { QualifiedName } from "@noldova/desktop.protocol";

import { Resources } from "../../resources.js";

export class SettingNoteAction {
  public readonly title: string;
  public readonly command: string;

  public constructor(title: string, command: string) {
    ArgumentException.throwIfNullOrWhitespace(title, Resources.titleParameter);

    this.title = title;
    this.command = QualifiedName.parse(command, Resources.commandParameter).text;
  }
}
