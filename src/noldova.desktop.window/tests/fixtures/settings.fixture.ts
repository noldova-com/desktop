/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import type { JsonValue } from "@noldova/context.json";
import { QualifiedName, SettingDefinition, SettingLocality, SettingOption, SettingType } from "@noldova/desktop.protocol";

export class SettingsFixture {
  public static readonly mode: SettingDefinition = SettingsFixture.define("desktop.mode", "Mode", "Follow the operating system, or always light or dark.",
    SettingType.choice([new SettingOption("System", "System"), new SettingOption("Light", "Light"), new SettingOption("Dark", "Dark")]), "System", "Appearance", "Theme");
  public static readonly accent: SettingDefinition = SettingsFixture.define("desktop.accent", "Accent", "The color that marks the selection.",
    SettingType.choice(["Blue", "Green", "Orange", "Red", "Violet"].map(t => new SettingOption(t, t))), "Blue", "Appearance", "Theme");
  public static readonly theme: SettingDefinition = SettingsFixture.define("desktop.theme", "Theme", "The colors and look of the window.",
    SettingType.choice([new SettingOption("Default", "Default")]), "Default", "Appearance", "Theme");
  public static readonly tabsSide: SettingDefinition = SettingsFixture.define("desktop.tabsSide", "Tabs", "Where the window shows its tabs.",
    SettingType.choice([new SettingOption("Top", "On top"), new SettingOption("Panel", "In a panel")]), "Top", "Appearance", "Layout");
  public static readonly panelSize: SettingDefinition = SettingsFixture.define("desktop.panelSize", "Interface text size", "The size of interface text, in pixels.",
    SettingType.number(12, 18, 1), 13, "Appearance", "Text");
  public static readonly windowOpacity: SettingDefinition = SettingsFixture.define("desktop.windowOpacity", "Window opacity", "How opaque the background of every window is, in percent. Text stays opaque.",
    SettingType.number(0, 100, 5, true), 100, "Appearance", "Theme");
  public static readonly windowBlur: SettingDefinition = SettingsFixture.define("desktop.windowBlur", "Blur", "Blurs what is behind the window, if the system supports it.",
    SettingType.boolean(), true, "Appearance", "Theme");
  public static readonly doNotDisturb: SettingDefinition = SettingsFixture.define("desktop.doNotDisturb", "Do not disturb", "Holds back notifications on this device.",
    SettingType.boolean(), false, "Notifications", "Notifications");
  public static readonly mutedModules: SettingDefinition = SettingsFixture.define("desktop.mutedModules", "Notifications from modules",
    "A module turned off still adds its notifications to the list, without toasts or operating system notifications.",
    SettingType.modules(), [], "Notifications", "Notifications");
  public static readonly spellCheckLanguages: SettingDefinition = SettingsFixture.define("desktop.spellCheckLanguages", "Spelling languages", "The languages words are checked in.",
    SettingType.languages(), [], "Appearance", "Spelling");
  public static readonly updateChecks: SettingDefinition = SettingsFixture.define("desktop.updateChecks", "Check for updates", "When this device looks for a newer version.",
    SettingType.choice([new SettingOption("Automatic", "Automatically"), new SettingOption("AtStart", "Only at start"), new SettingOption("OnRequest", "Only when I ask")]), "Automatic",
    "About", "Updates");
  public static readonly trayIcon: SettingDefinition = SettingsFixture.define("desktop.trayIcon", "Show Noldova Desktop Sample in the tray",
    "An icon that shows when work is running or notifications are unread.", SettingType.boolean(), true, "Notifications", "In the background");
  public static readonly hideDock: SettingDefinition = SettingsFixture.define("desktop.hideDockWithoutWindows", "Hide from the Dock while no window is open",
    "Takes Noldova Desktop Sample out of the Dock once its last window closes.", SettingType.boolean(), false, "Notifications", "In the background");
  public static readonly greeting: SettingDefinition = SettingsFixture.define("clock.greeting", "Greeting", "What the clock says at noon.",
    SettingType.text(20), "Noon", "Clock", "Words");
  public static readonly tickStep: SettingDefinition = SettingsFixture.define("clock.tickStep", "Tick step", "How far each tick moves the clock.",
    SettingType.number(1, 10, 1), 1, "Clock", "Ticks");
  public static readonly alarms: SettingDefinition = SettingsFixture.define("clock.alarms", "Alarms", "The times the clock rings, in a tab of their own.",
    SettingType.action(QualifiedName.parse("clock.openAlarms"), "Open alarms"), null, "Clock", "Ticks");
  public static readonly model: SettingDefinition = SettingsFixture.define("clock.model", "Model", "The voice the clock speaks with, which its window part offers.",
    SettingType.dynamicChoice(), String.empty, "Clock", "Words");
  public static readonly timeFormat: SettingDefinition = SettingsFixture.define("desktop.timeFormat", "Time format", "How times are shown.",
    SettingType.text(64), "h:mm a", "General", "Date and time");
  public static readonly dateTimeFormat: SettingDefinition = SettingsFixture.define("desktop.dateTimeFormat", "Date and time format", "How a date with its time is shown.",
    SettingType.text(64), "MMM d, yyyy, h:mm a", "General", "Date and time");
  public static readonly alarmSound: SettingDefinition = SettingsFixture.define("clock.alarmSound", "Alarm sound", "What the clock plays when an alarm rings.",
    SettingType.text(20), "Bell", "General", "Clock");
  public static readonly all: readonly SettingDefinition[] = [
    SettingsFixture.mode, SettingsFixture.panelSize, SettingsFixture.doNotDisturb, SettingsFixture.mutedModules, SettingsFixture.greeting, SettingsFixture.tickStep
  ];

  public static define(name: string, title: string, description: string, type: SettingType, defaultValue: JsonValue, page: string, group: string): SettingDefinition {
    return new SettingDefinition(QualifiedName.parse(name), title, description, type, defaultValue, SettingLocality.Shared, [], page, group);
  }
}
