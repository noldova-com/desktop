/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Injectable, type Signal, computed, inject } from "@angular/core";

import "@noldova/context.core";
import type { SettingDefinition } from "@noldova/desktop.protocol";

import { UpdateStateKind } from "../enums/update-state-kind.js";
import type { IProductTitleBar } from "../interfaces/i-product-title-bar.js";
import { Resources } from "../../resources.js";
import { BuildTokens } from "../models/build-tokens.js";
import { ClockSettingService } from "./clock-setting.service.js";
import { SettingsService } from "./settings.service.js";
import { UpdateService } from "./update.service.js";

@Injectable({ providedIn: "root" })
export class OfferedSettingsService {
  private readonly settings: SettingsService = inject(SettingsService);
  private readonly clock: ClockSettingService = inject(ClockSettingService);
  private readonly titleBar: IProductTitleBar = inject(BuildTokens.titleBar);
  private readonly updates: UpdateService = inject(UpdateService);

  public readonly definitions: Signal<readonly SettingDefinition[]> = computed(() => {
    const isTrayIconOn = this.settings.values().get(Resources.trayIconSetting) === true;
    const hasBrowserTabs = this.titleBar.documentTabs && this.titleBar.tabStyle === Resources.browserTabStyle;
    const definitions = this.settings.definitions().flatMap(t => t.name.text === Resources.timeFormatSetting ? [this.clock.definition, t]
      : t.name.text === Resources.hideDockSetting && !isTrayIconOn || t.name.text === Resources.tabsSideSetting && !hasBrowserTabs ? [] : [t]);
    return this.updates.state().kind === UpdateStateKind.Off ? definitions.filter(t => t.page !== Resources.aboutPage) : definitions;
  }, { equal: (one, other) => one.length === other.length && one.every((t, index) => t === other[index]) });
}
