/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import type { JsonObject, JsonReader } from "@noldova/context.json";

import { Resources } from "../../../resources.js";
import { TabSetColor } from "../../enums/tab-set-color.js";
import type { Tab } from "./tab.js";

export class TabSet {
  public readonly id: string;
  public readonly name: string;
  public readonly color: TabSetColor;
  public readonly isFolded: boolean;
  public readonly keys: readonly string[];

  public constructor(id: string, name: string, color: TabSetColor, isFolded: boolean, keys: readonly string[]) {
    this.id = id;
    this.name = name;
    this.color = color;
    this.isFolded = isFolded;
    this.keys = [...keys];
  }

  public static fromJson(json: JsonReader): TabSet {
    const color = json.readString(Resources.colorField);
    return new TabSet(json.readString(Resources.idField), json.readString(Resources.nameField), Object.values(TabSetColor).find(t => t === color) ?? TabSetColor.Grey,
      json.readBoolean(Resources.foldedField), json.readStringArray(Resources.tabsField));
  }

  public get isNamed(): boolean {
    return !String.isNullOrWhitespace(this.name);
  }

  public get title(): string {
    return this.isNamed ? this.name : Resources.formatUnnamedTabSet(this.keys.length);
  }

  public get spokenTitle(): string {
    return this.isNamed ? Resources.formatTabSet(this.name, this.keys.length) : Resources.formatSpokenUnnamedTabSet(this.keys.length);
  }

  public get spokenMembership(): string {
    return this.isNamed ? Resources.formatInTabSet(this.name) : Resources.formatInUnnamedTabSet(this.keys.length);
  }

  public has(tab: Tab | null): boolean {
    return !Object.isNull(tab) && this.keys.includes(tab.key);
  }

  public renamed(name: string): TabSet {
    return new TabSet(this.id, name, this.color, this.isFolded, this.keys);
  }

  public colored(color: TabSetColor): TabSet {
    return new TabSet(this.id, this.name, color, this.isFolded, this.keys);
  }

  public folded(isFolded: boolean): TabSet {
    return new TabSet(this.id, this.name, this.color, isFolded, this.keys);
  }

  public withKeys(keys: readonly string[]): TabSet {
    return keys.length === this.keys.length && keys.every((t, index) => t === this.keys[index]) ? this : new TabSet(this.id, this.name, this.color, this.isFolded, keys);
  }

  public toJson(): JsonObject {
    return {
      [Resources.idField]: this.id,
      [Resources.nameField]: this.name,
      [Resources.colorField]: this.color,
      [Resources.foldedField]: this.isFolded,
      [Resources.tabsField]: [...this.keys]
    };
  }
}
