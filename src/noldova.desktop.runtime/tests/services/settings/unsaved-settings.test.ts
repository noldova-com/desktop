/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";
import { QualifiedName, SettingDefinition, SettingKey, SettingLocality, SettingType } from "@noldova/desktop.protocol";

import { NotificationCenter } from "../../../src/services/notifications/notification-center.js";
import { UnsavedSettings } from "../../../src/services/settings/unsaved-settings.js";

@TestClass
export class UnsavedSettingsTests {
  @TestMethod
  public namesEverySettingThatIsBackInOneErrorUntilEachIsSaved(): void {
    let lastId = 0;
    const center = new NotificationCenter(() => undefined, () => new Date(0), () => String(++lastId));
    const unsaved = new UnsavedSettings(center, "win32");
    const definitions = ["mode", "size", "sound", "search"].map(t => UnsavedSettingsTests.define(t));
    const keys = definitions.map(t => new SettingKey(t.name));
    const addAll = (count: number): void => definitions.slice(0, count).forEach(t => unsaved.add(t, new SettingKey(t.name)));
    const describe = (): string => center.list.notifications.map(t => `${t.id} ${t.post.kind.text} ${t.post.severity} ${String(t.isRead)} ${t.post.title}: ${String(t.post.text)}`).join("|");
    const seen: string[] = [];

    addAll(1);
    seen.push(describe());
    addAll(4);
    seen.push(describe());
    center.markAllRead();
    unsaved.remove(new SettingKey(QualifiedName.parse("desktop.other")));
    keys.slice(0, 2).forEach(t => unsaved.remove(t));
    seen.push(describe());
    keys.slice(2, 3).forEach(t => unsaved.remove(t));
    seen.push(describe());
    keys.forEach(t => unsaved.remove(t));
    seen.push(describe());

    const error = "1 desktop.settingNotSaved Error";
    Assert.areEqual([
      `${error} false Couldn't save a setting: Back to the last saved value: The mode Ctrl+K (Appearance).`,
      `${error} false Couldn't save some settings: Back to the last saved value: The mode Ctrl+K (Appearance), The size Ctrl+K (Appearance), The sound Ctrl+K (Appearance) and 1 more.`,
      `${error} true Couldn't save some settings: Back to the last saved value: The sound Ctrl+K (Appearance) and The search Ctrl+K (Appearance).`,
      `${error} true Couldn't save a setting: Back to the last saved value: The search Ctrl+K (Appearance).`,
      String.empty
    ].join("\n"), seen.join("\n"));
  }

  private static define(name: string): SettingDefinition {
    return new SettingDefinition(QualifiedName.parse(`desktop.${name}`), `The ${name} {key:Mod+K}`, "Changes it.", SettingType.boolean(), false, SettingLocality.Shared, [], "Appearance", "Window");
  }
}
