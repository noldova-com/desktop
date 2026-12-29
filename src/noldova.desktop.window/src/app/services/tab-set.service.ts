/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { ErrorHandler, Injectable, type Signal, type WritableSignal, computed, inject, signal } from "@angular/core";

import "@noldova/context.core";
import { JsonReader, type JsonValue } from "@noldova/context.json";

import { Resources } from "../../resources.js";
import { TabSetColor } from "../enums/tab-set-color.js";
import type { IKeptTabGroup } from "../interfaces/i-kept-tab-group.js";
import type { IProductTitleBar } from "../interfaces/i-product-title-bar.js";
import { BuildTokens } from "../models/build-tokens.js";
import { CommandContribution } from "../models/command-contribution.js";
import { DocumentTab } from "../models/layout/document-tab.js";
import type { Tab } from "../models/layout/tab.js";
import type { TabGroup } from "../models/layout/tab-group.js";
import { TabSet } from "../models/layout/tab-set.js";
import type { TabSets } from "../models/layout/tab-sets.js";
import { StripItem } from "../models/strip-item.js";
import { CloseCheckService } from "./close-check.service.js";
import { LayoutService } from "./layout.service.js";

@Injectable({ providedIn: "root" })
export class TabSetService {
  private readonly layout: LayoutService = inject(LayoutService);
  private readonly checks: CloseCheckService = inject(CloseCheckService);
  private readonly errors: ErrorHandler = inject(ErrorHandler);
  private readonly titleBar: IProductTitleBar = inject(BuildTokens.titleBar);
  private readonly namedState: WritableSignal<string | null> = signal(null);
  private readonly listenerCount: WritableSignal<number> = signal(0);
  private readonly closingListeners: Map<(group: IKeptTabGroup) => void, string> = new Map();

  public readonly sets: Signal<TabSets> = this.layout.tabSets;
  public readonly named: Signal<string | null> = this.namedState.asReadonly();
  public readonly keepsClosed: Signal<boolean> = computed(() => this.listenerCount() > 0);

  public readonly commands: readonly CommandContribution[] = [
    new CommandContribution(Resources.addTabToSetCommand, Resources.addTabToSetTitle, Resources.tabSetGlyph, null, commandArguments => this.addAsync(commandArguments),
      commandArguments => !Object.isNull(this.tabOf(commandArguments)), null, commandArguments => !Object.isNull(this.tabOf(commandArguments)), true),
    new CommandContribution(Resources.removeTabFromSetCommand, Resources.removeTabFromSetTitle, Resources.leaveTabSetGlyph, null, commandArguments => this.removeAsync(commandArguments),
      commandArguments => this.isInSet(commandArguments), null, commandArguments => this.isInSet(commandArguments), true)
  ];

  public itemsOf(group: TabGroup): readonly StripItem[] {
    return StripItem.of(group, this.sets());
  }

  public create(tabs: readonly Tab[], name: string = String.empty, color: TabSetColor | null = null): string {
    const id = crypto.randomUUID();
    this.layout.changeSets(t => t.assign(tabs, null).with(new TabSet(id, name, color ?? t.nextColor(), false, tabs.map(u => u.key))));
    return id;
  }

  public ask(id: string | null): void {
    this.namedState.set(id);
  }

  public open(document: string, group: IKeptTabGroup): void {
    const tabs = group.instances.map(t => new DocumentTab(document, t)).filter(t => this.layout.layout().isOpen(t));
    if (tabs.length > 0)
      this.create(tabs, group.name, Object.values(TabSetColor).find(t => t === group.color) ?? null);
  }

  public toggle(set: TabSet): void {
    this.change(set.folded(!set.isFolded));
  }

  public rename(set: TabSet, name: string): void {
    this.change(set.renamed(name));
  }

  public recolor(set: TabSet, color: TabSetColor): void {
    this.change(set.colored(color));
  }

  public ungroup(set: TabSet): void {
    this.layout.changeSets(t => t.without(set.id));
  }

  public close(set: TabSet, isKept: boolean): void {
    const tabs = this.layout.tabsOf(set.id);
    void this.checks.closeTogetherAsync(tabs, () => {
      if (isKept)
        this.tellClosing(set, tabs);
    });
  }

  public onClosing(document: string, listener: (group: IKeptTabGroup) => void): () => void {
    this.closingListeners.set(listener, document);
    this.listenerCount.set(this.closingListeners.size);
    return () => {
      this.closingListeners.delete(listener);
      this.listenerCount.set(this.closingListeners.size);
    };
  }

  public tabOf(commandArguments: JsonValue): Tab | null {
    if (!this.titleBar.documentTabs || this.titleBar.tabStyle !== Resources.browserTabStyle)
      return null;
    const key = JsonReader.fromValue(commandArguments ?? {}).readOptionalString(Resources.tabArgument);
    const documents = this.layout.available().documentGroups;
    const tab = Object.isUndefined(key) ? this.layout.available().documents.active : documents.flatMap(t => t.tabs).find(t => t.key === key);
    return tab instanceof DocumentTab ? tab : null;
  }

  private tellClosing(set: TabSet, tabs: readonly Tab[]): void {
    for (const [listener, document] of [...this.closingListeners]) {
      const instances = tabs.flatMap(t => t.name === document && !Object.isUndefined(t.instance) ? [t.instance] : []);
      if (instances.length === 0)
        continue;
      try {
        listener({ name: set.name, color: set.color, instances });
      }
      catch (error) {
        this.errors.handleError(error);
      }
    }
  }

  private change(set: TabSet): void {
    this.layout.changeSets(t => t.with(set));
  }

  private async addAsync(commandArguments: JsonValue): Promise<JsonValue> {
    const tab = this.tabOf(commandArguments);
    if (Object.isNull(tab))
      return null;
    const id = JsonReader.fromValue(commandArguments).readOptionalString(Resources.tabSetArgument);
    if (Object.isUndefined(id))
      this.ask(this.create([tab]));
    else
      this.layout.joinSet(tab, id);
    return null;
  }

  private async removeAsync(commandArguments: JsonValue): Promise<JsonValue> {
    const tab = this.tabOf(commandArguments);
    if (!Object.isNull(tab))
      this.layout.leaveSet(tab);
    return null;
  }

  private isInSet(commandArguments: JsonValue): boolean {
    return !Object.isNull(this.sets().of(this.tabOf(commandArguments)));
  }
}
