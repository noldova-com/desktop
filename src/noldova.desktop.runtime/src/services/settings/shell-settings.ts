/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { QualifiedName, SettingDefinition, SettingLocality, SettingMatch, SettingOption, SettingType } from "@noldova/desktop.protocol";

import { ProductInfo } from "../../models/product-info.js";
import { Resources } from "../../resources.js";

export class ShellSettings {
  public static readonly theme: QualifiedName = ShellSettings.named(Resources.themeSetting);
  public static readonly mode: QualifiedName = ShellSettings.named(Resources.modeSetting);
  public static readonly interfaceFont: QualifiedName = ShellSettings.named(Resources.interfaceFontSetting);
  public static readonly codeFont: QualifiedName = ShellSettings.named(Resources.codeFontSetting);
  public static readonly panelSize: QualifiedName = ShellSettings.named(Resources.panelSizeSetting);
  public static readonly messageSize: QualifiedName = ShellSettings.named(Resources.messageSizeSetting);
  public static readonly codeSize: QualifiedName = ShellSettings.named(Resources.codeSizeSetting);
  public static readonly leftDockStyle: QualifiedName = ShellSettings.named(Resources.leftDockStyleSetting);
  public static readonly rightDockStyle: QualifiedName = ShellSettings.named(Resources.rightDockStyleSetting);
  public static readonly tabsSide: QualifiedName = ShellSettings.named(Resources.tabsSideSetting);
  public static readonly menuBar: QualifiedName = ShellSettings.named(Resources.menuBarSetting);
  public static readonly viewPanels: QualifiedName = ShellSettings.named(Resources.viewPanelsSetting);
  public static readonly previewTabs: QualifiedName = ShellSettings.named(Resources.previewTabsSetting);
  public static readonly doNotDisturb: QualifiedName = ShellSettings.named(Resources.doNotDisturbSetting);
  public static readonly mutedModules: QualifiedName = ShellSettings.named(Resources.mutedModulesSetting);
  public static readonly trayIcon: QualifiedName = ShellSettings.named(Resources.trayIconSetting);
  public static readonly hideDock: QualifiedName = ShellSettings.named(Resources.hideDockSetting);
  public static readonly keepTerminalsOnQuit: QualifiedName = ShellSettings.named(Resources.keepTerminalsOnQuitSetting);
  public static readonly keyBindings: QualifiedName = ShellSettings.named(Resources.keyBindingsSetting);
  public static readonly recentCommandCount: QualifiedName = ShellSettings.named(Resources.recentCommandCountSetting);
  public static readonly spellCheck: QualifiedName = ShellSettings.named(Resources.spellCheckSetting);
  public static readonly spellCheckLanguages: QualifiedName = ShellSettings.named(Resources.spellCheckLanguagesSetting);
  public static readonly updateChecks: QualifiedName = ShellSettings.named(Resources.updateChecksSetting);
  public static readonly timeFormat: QualifiedName = ShellSettings.named(Resources.timeFormatSetting);
  public static readonly dateTimeFormat: QualifiedName = ShellSettings.named(Resources.dateTimeFormatSetting);
  public static readonly windowOpacity: QualifiedName = ShellSettings.named(Resources.windowOpacitySetting);
  public static readonly windowBlur: QualifiedName = ShellSettings.named(Resources.windowBlurSetting);

  private static readonly general: readonly SettingDefinition[] = [
    new SettingDefinition(ShellSettings.timeFormat, Resources.timeFormatTitle, Resources.timeFormatDescription,
      SettingType.text(Resources.maximumFormatLength), Resources.defaultTimeFormat, SettingLocality.Shared, [], Resources.generalPage, Resources.dateTimeGroup),
    new SettingDefinition(ShellSettings.dateTimeFormat, Resources.dateTimeFormatTitle, Resources.dateTimeFormatDescription,
      SettingType.text(Resources.maximumFormatLength), Resources.defaultDateTimeFormat, SettingLocality.Shared, [], Resources.generalPage, Resources.dateTimeGroup)
  ];

  private static readonly common: readonly SettingDefinition[] = [
    ShellSettings.appearance(ShellSettings.mode, Resources.modeTitle, Resources.modeDescription,
      SettingType.choice(Resources.modeOptions), Resources.defaultMode, SettingLocality.Shared, Resources.themeGroup),
    ShellSettings.appearance(ShellSettings.interfaceFont, Resources.interfaceFontTitle, Resources.interfaceFontDescription,
      SettingType.choice(Resources.fontOptions), Resources.defaultFont, SettingLocality.Device, Resources.textGroup),
    ShellSettings.appearance(ShellSettings.codeFont, Resources.codeFontTitle, Resources.codeFontDescription,
      SettingType.choice(Resources.fontOptions), Resources.defaultFont, SettingLocality.Device, Resources.textGroup),
    ShellSettings.appearance(ShellSettings.panelSize, Resources.panelSizeTitle, Resources.panelSizeDescription,
      ShellSettings.textSize(), Resources.defaultPanelSize, SettingLocality.Device, Resources.textGroup),
    ShellSettings.appearance(ShellSettings.messageSize, Resources.messageSizeTitle, Resources.messageSizeDescription,
      ShellSettings.textSize(), Resources.defaultMessageSize, SettingLocality.Device, Resources.textGroup),
    ShellSettings.appearance(ShellSettings.codeSize, Resources.codeSizeTitle, Resources.codeSizeDescription,
      ShellSettings.textSize(), Resources.defaultCodeSize, SettingLocality.Device, Resources.textGroup),
    ShellSettings.appearance(ShellSettings.tabsSide, Resources.tabsSideTitle, Resources.tabsSideDescription,
      SettingType.choice(Resources.tabsSideOptions), Resources.defaultTabsSide, SettingLocality.Shared, Resources.layoutGroup),
    ShellSettings.appearance(ShellSettings.leftDockStyle, Resources.leftDockStyleTitle, Resources.leftDockStyleDescription,
      SettingType.choice(Resources.dockStyleOptions), Resources.defaultDockStyle, SettingLocality.Shared, Resources.layoutGroup),
    ShellSettings.appearance(ShellSettings.rightDockStyle, Resources.rightDockStyleTitle, Resources.rightDockStyleDescription,
      SettingType.choice(Resources.dockStyleOptions), Resources.defaultDockStyle, SettingLocality.Shared, Resources.layoutGroup),
    new SettingDefinition(ShellSettings.menuBar, Resources.menuBarTitle, Resources.menuBarDescription,
      SettingType.choice(Resources.menuBarOptions), Resources.defaultMenuBar, SettingLocality.Shared, [], Resources.appearancePage, Resources.layoutGroup, null, null, Resources.menuBarPlatforms),
    ShellSettings.appearance(ShellSettings.viewPanels, Resources.viewPanelsTitle, Resources.viewPanelsDescription,
      SettingType.choice(Resources.viewPanelsOptions), Resources.defaultViewPanels, SettingLocality.Shared, Resources.layoutGroup),
    ShellSettings.appearance(ShellSettings.previewTabs, Resources.previewTabsTitle, Resources.previewTabsDescription,
      SettingType.boolean(), true, SettingLocality.Shared, Resources.layoutGroup),
    ShellSettings.appearance(ShellSettings.recentCommandCount, Resources.recentCommandCountTitle, Resources.recentCommandCountDescription,
      SettingType.number(0, Resources.maximumRecentCommands, 1), Resources.defaultRecentCommands, SettingLocality.Shared, Resources.commandSearchGroup),
    ShellSettings.appearance(ShellSettings.spellCheck, Resources.spellCheckTitle, Resources.spellCheckDescription,
      SettingType.boolean(), true, SettingLocality.Shared, Resources.spellingGroup)
  ];

  private static readonly notifications: readonly SettingDefinition[] = [
    new SettingDefinition(ShellSettings.doNotDisturb, Resources.doNotDisturbTitle, Resources.doNotDisturbDescription,
      SettingType.boolean(), false, SettingLocality.Device, [], Resources.notificationsPage, Resources.notificationsGroup),
    new SettingDefinition(ShellSettings.mutedModules, Resources.mutedModulesTitle, Resources.mutedModulesDescription,
      SettingType.modules(), [], SettingLocality.Shared, [], Resources.notificationsPage, Resources.notificationsGroup)
  ];

  public static definitionsFor(platform: string, info: ProductInfo = ProductInfo.current, hasToolUpdates: boolean = false): readonly SettingDefinition[] {
    const product = info.name;
    return [
      ...ShellSettings.general,
      ShellSettings.appearance(ShellSettings.theme, Resources.themeTitle, Resources.formatThemeDescription(product),
        SettingType.choice([new SettingOption(Resources.defaultThemeId, Resources.defaultThemeTitle)]), Resources.defaultThemeId, SettingLocality.Shared, Resources.themeGroup),
      ...ShellSettings.common,
      new SettingDefinition(ShellSettings.spellCheckLanguages, Resources.spellCheckLanguagesTitle, Resources.spellCheckLanguagesDescription,
        SettingType.languages(), [], SettingLocality.Device, [], Resources.appearancePage, Resources.spellingGroup, null,
        info.isFixed(ShellSettings.spellCheck) ? null : new SettingMatch(ShellSettings.spellCheck, true)),
      ...ShellSettings.notifications,
      ...info.hasWindowOpacity ? [ShellSettings.appearance(ShellSettings.windowOpacity, Resources.windowOpacityTitle, Resources.windowOpacityDescription,
        SettingType.number(0, Resources.maximumWindowOpacity, Resources.windowOpacityStep, true), Resources.maximumWindowOpacity, SettingLocality.Device, Resources.themeGroup)] : [],
      ...info.hasWindowOpacity && (platform === Resources.macPlatform || platform === Resources.windowsPlatform)
        ? [ShellSettings.appearance(ShellSettings.windowBlur, Resources.windowBlurTitle, Resources.windowBlurDescription, SettingType.boolean(), true, SettingLocality.Device, Resources.themeGroup)] : [],
      new SettingDefinition(ShellSettings.trayIcon, Resources.formatTrayIconTitle(product, platform), Resources.formatTrayIconDescription(product),
        SettingType.boolean(), ShellSettings.isTrayIconOnByDefault(platform, info), SettingLocality.Device, [], Resources.notificationsPage, Resources.backgroundGroup),
      ...platform === Resources.macPlatform ? [new SettingDefinition(ShellSettings.hideDock, Resources.hideDockTitle, Resources.formatHideDockDescription(product),
        SettingType.boolean(), false, SettingLocality.Device, [], Resources.notificationsPage, Resources.backgroundGroup)] : [],
      new SettingDefinition(ShellSettings.keepTerminalsOnQuit, Resources.keepTerminalsOnQuitTitle, Resources.keepTerminalsOnQuitDescription,
        SettingType.boolean(), false, SettingLocality.Device, [], Resources.notificationsPage, Resources.backgroundGroup),
      new SettingDefinition(ShellSettings.keyBindings, Resources.keyBindingsTitle, Resources.keyBindingsDescription,
        SettingType.keyBindings(), {}, SettingLocality.Shared, [], Resources.shortcutsPage, Resources.shortcutsGroup),
      new SettingDefinition(ShellSettings.updateChecks, Resources.updateChecksTitle,
        hasToolUpdates ? `${Resources.updateChecksDescription} ${Resources.toolUpdatesDescription}` : Resources.updateChecksDescription,
        SettingType.choice(Resources.updateChecksOptions), Resources.defaultUpdateChecks, SettingLocality.Device, [], Resources.aboutPage, Resources.updatesGroup)
    ];
  }

  public static isTrayIconOnByDefault(platform: string, info: ProductInfo = ProductInfo.current): boolean {
    const value = info.settingDefaults.get(ShellSettings.trayIcon.text);
    return Object.isBoolean(value) ? value : platform !== Resources.macPlatform;
  }

  private static named(member: string): QualifiedName {
    return new QualifiedName(Resources.reservedModuleId, member);
  }

  private static textSize(): SettingType {
    return SettingType.number(Resources.minimumTextSize, Resources.maximumTextSize, Resources.textSizeStep);
  }

  private static appearance(
    name: QualifiedName,
    title: string,
    description: string,
    type: SettingType,
    defaultValue: string | number | boolean,
    locality: SettingLocality,
    group: string
  ): SettingDefinition {
    return new SettingDefinition(name, title, description, type, defaultValue, locality, [], Resources.appearancePage, group);
  }
}
