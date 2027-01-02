/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import type { JsonValue } from "@noldova/context.json";
import { QualifiedName, type SettingChange, SettingKey, SettingValue, type SettingScope } from "@noldova/desktop.protocol";

import { SettingNotReadableException } from "../../exceptions/setting-not-readable.exception.js";
import { SettingNotWritableException } from "../../exceptions/setting-not-writable.exception.js";
import { SettingScopeNotOwnedException } from "../../exceptions/setting-scope-not-owned.exception.js";
import type { IModuleSettings } from "../../interfaces/i-module-settings.js";
import type { ModuleDeclaration } from "../../models/module-declaration.js";
import type { SavedSetting } from "../../models/saved-setting.js";
import { Resources } from "../../resources.js";
import { SettingWrites } from "./setting-writes.js";
import type { SettingsService } from "./settings.service.js";

export class ModuleSettings implements IModuleSettings {
  private readonly declaration: ModuleDeclaration;
  private readonly settings: SettingsService;
  private readonly registrations: Disposable[];
  private readonly stopping: AbortSignal;
  private readonly writes: SettingWrites = new SettingWrites();

  public constructor(declaration: ModuleDeclaration, settings: SettingsService, registrations: Disposable[], stopping: AbortSignal) {
    this.declaration = declaration;
    this.settings = settings;
    this.registrations = registrations;
    this.stopping = stopping;
  }

  public get isDeviceKnown(): boolean {
    return !Object.isNull(this.settings.device);
  }

  public read(name: string, scope: SettingScope | null = null, device: string | null = null): JsonValue {
    return this.settings.read(new SettingKey(this.requireReadable(name), scope, device ?? this.settings.device));
  }

  public readSaved(name: string): SavedSetting {
    return this.settings.readSaved(this.requireReadable(name), this.settings.device);
  }

  public write(name: string, value: JsonValue, scope: SettingScope | null = null, device: string | null = null): void {
    this.writes.follow(name, scope, device, this.settings.write(new SettingValue(new SettingKey(this.requireOwn(name), scope, device), value)));
  }

  public reset(name: string, scope: SettingScope | null = null, device: string | null = null): void {
    this.writes.follow(name, scope, device, this.settings.reset(new SettingKey(this.requireOwn(name), scope, device)));
  }

  public onChanged(name: string, listener: (change: SettingChange) => void): void {
    const watched = this.requireReadable(name);
    if (this.stopping.aborted)
      return;
    this.registrations.push(this.settings.onChanged(t => {
      if (t.key.name.text === watched.text && (Object.isNull(t.key.device) || t.key.device === this.settings.device))
        listener(t);
    }));
  }

  public onSaved(name: string, listener: () => void): void {
    const watched = this.requireReadable(name);
    if (!this.stopping.aborted)
      this.registrations.push(this.settings.onSaved(t => {
        if (t.name.text === watched.text && Object.isNull(t.scope) && (Object.isNull(t.device) || t.device === this.settings.device))
          listener();
      }));
  }

  public onDeviceKnown(listener: () => void): void {
    if (!this.stopping.aborted)
      this.registrations.push(this.settings.onDeviceKnown(listener));
  }

  public setScopeParent(scope: SettingScope, parent: SettingScope | null): void {
    this.requireOwnScope(scope);
    if (!Object.isNull(parent) && !this.isOwnOrDependency(parent.name))
      throw new SettingScopeNotOwnedException(this.declaration.id, parent.name.text);
    this.writes.followScope(scope, this.settings.setScopeParent(scope, parent));
  }

  public removeScope(scope: SettingScope): void {
    this.requireOwnScope(scope);
    this.writes.followRemoval(scope, this.settings.removeScope(scope));
  }

  public savedAsync(): Promise<void> {
    return this.writes.savedAsync();
  }

  private requireReadable(name: string): QualifiedName {
    const qualified = QualifiedName.parse(name);
    if (!qualified.isShell && !this.isOwnOrDependency(qualified))
      throw new SettingNotReadableException(this.declaration.id, name);
    this.settings.define(qualified);
    return qualified;
  }

  private requireOwn(name: string): QualifiedName {
    if (!this.declaration.listContributions(Resources.settingsKind).includes(name))
      throw new SettingNotWritableException(this.declaration.id, name);
    return QualifiedName.parse(name);
  }

  private requireOwnScope(scope: SettingScope): void {
    if (!this.declaration.listContributions(Resources.settingScopesKind).includes(scope.name.text))
      throw new SettingScopeNotOwnedException(this.declaration.id, scope.name.text);
  }

  private isOwnOrDependency(name: QualifiedName): boolean {
    return name.owner === this.declaration.id || this.declaration.dependencies.includes(name.owner);
  }
}
