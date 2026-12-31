/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { ErrorHandler, Injectable, type Signal, type WritableSignal, inject, signal } from "@angular/core";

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
  private readonly cardState: WritableSignal<string | null> = signal(null);
  private readonly closingListeners: WritableSignal<readonly (readonly [string, (group: IKeptTabGroup) => void])[]> = signal([]);

  public readonly sets: Signal<TabSets> = this.layout.shownTabSets;
  public readonly named: Signal<string | null> = this.namedState.asReadonly();
  public readonly card: Signal<string | null> = this.cardState.asReadonly();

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
    this.layout.makeSet(tabs, new TabSet(id, name, color ?? this.layout.tabSets().nextColor(), false, tabs.map(t => t.key)));
    return id;
  }

  public ask(id: string | null): void {
    this.namedState.set(id);
  }

  public noteCard(id: string, isOpen: boolean): void {
    this.cardState.update(t => isOpen ? id : t === id ? null : t);
  }

  public open(document: string, group: IKeptTabGroup): void {
    this.create(group.instances.map(t => new DocumentTab(document, t)).filter(t => this.layout.layout().isOpen(t)), group.name,
      Object.values(TabSetColor).find(t => t === group.color) ?? null);
  }

  public toggle(set: TabSet): void {
    this.change(set, t => t.folded(!set.isFolded));
  }

  public rename(set: TabSet, name: string): void {
    this.change(set, t => t.renamed(name));
  }

  public recolor(set: TabSet, color: TabSetColor): void {
    this.change(set, t => t.colored(color));
  }

  public ungroup(set: TabSet): void {
    this.layout.changeSets(t => t.without(set.id));
  }

  public close(set: TabSet, isKept: boolean): void {
    void this.checks.closeTogetherAsync(this.layout.shownTabsOf(set.id), t => {
      if (isKept)
        this.tellClosing(set, t);
    });
  }

  public countKept(set: TabSet): number {
    const documents = new Set(this.closingListeners().map(([document]) => document));
    return this.layout.shownTabsOf(set.id).filter(t => t instanceof DocumentTab && !Object.isUndefined(t.instance) && documents.has(t.name)).length;
  }

  public onClosing(document: string, listener: (group: IKeptTabGroup) => void): () => void {
    const registration = [document, listener] as const;
    this.closingListeners.update(t => [...t, registration]);
    return () => this.closingListeners.update(t => t.filter(u => u !== registration));
  }

  public tabOf(commandArguments: JsonValue): Tab | null {
    if (!this.titleBar.documentTabs || this.titleBar.tabStyle !== Resources.browserTabStyle)
      return null;
    const key = JsonReader.fromValue(commandArguments ?? {}).readOptionalString(Resources.tabArgument);
    const documents = this.layout.available().documentGroups;
    return Object.isUndefined(key) ? this.layout.available().documents.active : documents.flatMap(t => t.tabs).find(t => t.key === key) ?? null;
  }

  private tellClosing(set: TabSet, tabs: readonly Tab[]): void {
    for (const [document, listener] of this.closingListeners()) {
      const instances = tabs.flatMap(t => t instanceof DocumentTab && t.name === document && !Object.isUndefined(t.instance) ? [t.instance] : []);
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

  private change(set: TabSet, change: (set: TabSet) => TabSet): void {
    this.layout.changeSets(t => t.changed(set.id, change));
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
