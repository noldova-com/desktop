/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import type { JsonValue } from "@noldova/context.json";
import { type QualifiedName, type Response, type SettingChange, SettingEntry, SettingKey } from "@noldova/desktop.protocol";

import { Resources } from "../resources.js";

export class DeviceSettingFollower {
  private readonly name: QualifiedName;
  private readonly readAsync: (key: SettingKey) => Promise<Response>;
  private readonly onChange: (value: JsonValue) => void;
  private readonly log: (text: string) => void;
  private readonly onChoice: (choice: JsonValue) => void;
  private current: JsonValue;
  private choice: JsonValue = null;
  private generation: number = 0;

  public constructor(name: QualifiedName, initial: JsonValue, readAsync: (key: SettingKey) => Promise<Response>, onChange: (value: JsonValue) => void, log: (text: string) => void,
    onChoice: (choice: JsonValue) => void = () => undefined) {
    this.name = name;
    this.current = initial;
    this.readAsync = readAsync;
    this.onChange = onChange;
    this.log = log;
    this.onChoice = onChoice;
  }

  public get value(): JsonValue {
    return this.current;
  }

  public startFrom(value: JsonValue): void {
    this.current = value;
    this.choice = value;
  }

  public async refreshAsync(device: string | null): Promise<void> {
    const generation = ++this.generation;
    const response = await this.readAsync(new SettingKey(this.name, null, device));
    if (generation !== this.generation)
      return;
    const failure = response.failure;
    if (!Object.isUndefined(failure)) {
      this.log(Resources.formatSettingNotRead(this.name.text, failure.message));
      return;
    }
    try {
      const entry = SettingEntry.fromJson(response.payload);
      this.set(entry.value, entry.isSet);
    }
    catch (error) {
      this.log(Resources.formatSettingNotRead(this.name.text, String(error)));
    }
  }

  public receive(change: SettingChange, device: string | null): void {
    if (change.key.name.text !== this.name.text || change.key.device !== device || !Object.isNull(change.key.scope))
      return;
    this.generation++;
    this.set(change.value, change.isSet);
  }

  private set(value: JsonValue, isSet: boolean): void {
    const choice = isSet ? value : null;
    const isChoiceNew = JSON.stringify(choice) !== JSON.stringify(this.choice);
    const isValueNew = JSON.stringify(value) !== JSON.stringify(this.current);
    this.choice = choice;
    this.current = value;
    if (isValueNew)
      this.onChange(value);
    if (isChoiceNew)
      this.onChoice(choice);
  }
}
