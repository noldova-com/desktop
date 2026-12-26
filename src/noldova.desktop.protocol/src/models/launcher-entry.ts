/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { ArgumentException } from "@noldova/context.exceptions";
import { JsonReader, type JsonObject } from "@noldova/context.json";

import { Resources } from "../resources.js";
import { WireContract } from "../services/wire-contract.js";
import { CommandRun } from "./command-run.js";
import { QualifiedName } from "./qualified-name.js";

export class LauncherEntry {
  public readonly name: QualifiedName;
  public readonly title: string;
  public readonly open: CommandRun;
  public readonly image: string | null;
  public readonly iconFile: string | null;

  public constructor(name: QualifiedName, title: string, open: CommandRun, image: string | null = null, iconFile: string | null = null) {
    ArgumentException.throwIfNullOrWhitespace(title, Resources.titleField);
    if (!Object.isNull(image) && (image.length > Resources.launcherImageLengthLimit || !Resources.webViewIconPattern.test(image) || !Resources.launcherImagePattern.test(image)))
      throw new ArgumentException(Resources.launcherImageInvalid, Resources.imageField);
    if (!Object.isNull(iconFile) && !Resources.launcherIconFilePattern.test(iconFile))
      throw new ArgumentException(Resources.launcherIconFileInvalid, Resources.iconFileField);

    this.name = name;
    this.title = title;
    this.open = open;
    this.image = image;
    this.iconFile = iconFile;
    if (JSON.stringify(this.toJson()).length > Resources.launcherEntryLengthLimit)
      throw new ArgumentException(Resources.launcherEntryTooLong, Resources.openField);
  }

  public static fromJson(value: unknown, path?: string): LauncherEntry {
    const reader = JsonReader.fromValue(value, path);
    const open = reader.readObject(Resources.openField);
    return WireContract.create(reader, () => new LauncherEntry(
      QualifiedName.parse(reader.readString(Resources.nameField), Resources.nameField),
      reader.readString(Resources.titleField),
      CommandRun.fromJson(open.toJson(), open.path),
      reader.hasField(Resources.imageField) ? reader.readString(Resources.imageField) : null,
      reader.hasField(Resources.iconFileField) ? reader.readString(Resources.iconFileField) : null));
  }

  public toJson(): JsonObject {
    return {
      [Resources.nameField]: this.name.text,
      [Resources.titleField]: this.title,
      [Resources.openField]: this.open.toJson(),
      ...Object.isNull(this.image) ? {} : { [Resources.imageField]: this.image },
      ...Object.isNull(this.iconFile) ? {} : { [Resources.iconFileField]: this.iconFile }
    };
  }
}
