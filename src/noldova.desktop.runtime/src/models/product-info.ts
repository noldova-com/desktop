/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import "@noldova/context.core";
import { JsonReader, type JsonValue } from "@noldova/context.json";
import { type QualifiedName, SettingCondition, SettingDefinition, SettingOption, SettingType } from "@noldova/desktop.protocol";

import { ProductFileException } from "../exceptions/product-file.exception.js";
import { Resources } from "../resources.js";
import { ProductTrayItem } from "./product-tray-item.js";

export class ProductInfo {
  private static loaded: ProductInfo | null = null;

  public readonly name: string;
  public readonly slug: string;
  public readonly applicationId: string;
  public readonly developmentApplicationId: string;
  public readonly dataFolder: string;
  public readonly windowsDeviceFolder: string;
  public readonly macosDeviceFolder: string;
  public readonly linuxDeviceFolder: string;
  public readonly dataDirectoryVariable: string;
  public readonly checkoutVariable: string;
  public readonly icons: string;
  public readonly windowsPublisher: string | null;
  public readonly linuxUpdateKeys: readonly string[];
  public readonly updateFeed: string | null;
  public readonly permissionsModule: string | null;
  public readonly browserModule: string | null;
  public readonly microphoneModule: string | null;
  public readonly webCacheSize: number;
  public readonly updateExplanation: string | null;
  public readonly installFolder: string | null;
  public readonly website: string | null;
  public readonly tray: readonly ProductTrayItem[] | null;
  public readonly isManyWindows: boolean;
  public readonly hasWindowOpacity: boolean;
  public readonly settingDefaults: ReadonlyMap<string, JsonValue>;
  public readonly fixedSettings: ReadonlyMap<string, JsonValue>;
  public readonly shownSettings: readonly string[] | null;
  public readonly version: string;
  public readonly build: string;

  private constructor(reader: JsonReader) {
    const folders = reader.readObject(Resources.deviceFoldersField);
    this.name = reader.readNonBlankString(Resources.nameField);
    this.slug = reader.readNonBlankString(Resources.slugField);
    this.applicationId = reader.readNonBlankString(Resources.applicationIdField);
    this.developmentApplicationId = reader.readNonBlankString(Resources.developmentApplicationIdField);
    this.dataFolder = reader.readNonBlankString(Resources.dataFolderField);
    this.windowsDeviceFolder = folders.readNonBlankString(Resources.windowsField);
    this.macosDeviceFolder = folders.readNonBlankString(Resources.macosField);
    this.linuxDeviceFolder = folders.readNonBlankString(Resources.linuxField);
    this.dataDirectoryVariable = reader.readNonBlankString(Resources.dataDirectoryVariableField);
    this.checkoutVariable = Resources.formatCheckoutVariable(this.slug);
    this.icons = reader.readNonBlankString(Resources.iconsField);
    this.windowsPublisher = reader.readNullableString(Resources.windowsPublisherField);
    this.linuxUpdateKeys = reader.hasField(Resources.linuxUpdateKeysField) ? reader.readStringArray(Resources.linuxUpdateKeysField) : [];
    this.updateFeed = reader.readNullableString(Resources.updateFeedField);
    this.permissionsModule = reader.readOptionalString(Resources.permissionsModuleField) ?? null;
    this.browserModule = reader.readOptionalString(Resources.browserModuleField) ?? null;
    this.microphoneModule = reader.readOptionalString(Resources.microphoneModuleField) ?? null;
    this.updateExplanation = reader.readOptionalString(Resources.updateExplanationField) ?? null;
    this.webCacheSize = reader.hasField(Resources.webCacheSizeField) ? reader.readInteger(Resources.webCacheSizeField) : Resources.defaultWebCacheSize;
    this.installFolder = reader.readOptionalString(Resources.installFolderField) ?? null;
    this.website = reader.readOptionalString(Resources.websiteField) ?? null;
    this.tray = reader.hasField(Resources.trayField) ? reader.readObjectArray(Resources.trayField).map(t => ProductTrayItem.fromJson(t.toJson(), t.path)) : null;
    this.isManyWindows = reader.hasField(Resources.manyWindowsField) && reader.readBoolean(Resources.manyWindowsField);
    this.hasWindowOpacity = reader.hasField(Resources.windowOpacityField) && reader.readBoolean(Resources.windowOpacityField);
    this.settingDefaults = ProductInfo.readValues(reader, Resources.settingDefaultsField);
    this.fixedSettings = ProductInfo.readValues(reader, Resources.fixedSettingsField);
    this.shownSettings = reader.hasField(Resources.shownSettingsField) ? reader.readStringArray(Resources.shownSettingsField) : null;
    this.version = reader.readNonBlankString(Resources.versionField);
    this.build = reader.readNonBlankString(Resources.buildField);
  }

  public static get file(): string {
    return path.join(path.dirname(fileURLToPath(import.meta.url)), ...Resources.installRootSegments, ...Resources.productFileSegments);
  }

  public static get current(): ProductInfo {
    ProductInfo.loaded ??= ProductInfo.read(ProductInfo.file);
    return ProductInfo.loaded;
  }

  public static read(file: string): ProductInfo {
    try {
      return new ProductInfo(JsonReader.parse(readFileSync(file, Resources.utf8Encoding)));
    }
    catch (error) {
      throw new ProductFileException(file, error);
    }
  }

  public get localAddressModule(): string | null {
    return Object.isNull(this.permissionsModule) ? this.browserModule : null;
  }

  public withAppDefault(definition: SettingDefinition): SettingDefinition {
    const name = definition.name.text;
    const match = definition.shownWhile;
    const value = this.fixedSettings.has(name) ? this.fixedSettings.get(name) : this.settingDefaults.get(name);
    const isMatched = !Object.isNull(match) && this.fixedSettings.get(match.setting.text) === match.value;
    if (Object.isUndefined(value) && !isMatched)
      return definition;
    return new SettingDefinition(definition.name, definition.title, definition.description, definition.type, Object.isUndefined(value) ? definition.defaultValue : value,
      definition.locality, definition.scopes, definition.page, definition.group, definition.shownWith, isMatched ? null : match, definition.platforms);
  }

  public withHiddenOptions(definition: SettingDefinition): SettingDefinition {
    if (definition.type.options.every(t => this.shows(t.shownWith, definition.name)))
      return definition;
    const type = SettingType.choice(definition.type.options.map(t => new SettingOption(t.value, t.title, t.shownWith, !this.shows(t.shownWith, definition.name))));
    return new SettingDefinition(definition.name, definition.title, definition.description, type, definition.defaultValue, definition.locality,
      definition.scopes, definition.page, definition.group, definition.shownWith, definition.shownWhile, definition.platforms);
  }

  public hiddenSettings(definitions: readonly SettingDefinition[], platform: string = process.platform): readonly QualifiedName[] {
    const name = Resources.modulePlatforms.get(platform) ?? platform;
    return definitions.filter(t => !this.shows(t.shownWith, t.name) || this.isFixed(t.name) || t.platforms?.includes(name) === false).map(t => t.name);
  }

  public isFixed(setting: QualifiedName): boolean {
    return this.fixedSettings.has(setting.text)
      || (!Object.isNull(this.shownSettings) && Resources.choosableSettings.includes(setting.text) && !this.shownSettings.includes(setting.text));
  }

  private static readValues(reader: JsonReader, field: string): ReadonlyMap<string, JsonValue> {
    return reader.hasField(field) ? new Map(Object.entries(reader.readObject(field).toJson())) : new Map();
  }

  private shows(condition: SettingCondition | null, setting: QualifiedName): boolean {
    return Object.isNull(condition) || this.meets(condition, setting);
  }

  private meets(condition: SettingCondition, setting: QualifiedName): boolean {
    switch (condition) {
      case SettingCondition.PermissionsModule:
        return !Object.isNull(this.permissionsModule);
      case SettingCondition.NoBrowserModule:
        return Object.isNull(this.browserModule);
      case SettingCondition.BrowserModule:
        return !Object.isNull(this.browserModule);
      case SettingCondition.SettingDefault:
        return this.settingDefaults.has(setting.text);
    }
  }
}
