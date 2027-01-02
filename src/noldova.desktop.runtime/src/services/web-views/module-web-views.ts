/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { ArgumentException } from "@noldova/context.exceptions";
import { WebViewAction, type WebViewDataKind, type WebViewDeclaration, type WebViewDownloadPermit, type WebViewEvent, WebViewEventKind, WebViewFailure, WebViewFailureKind, type WebViewInfo, WebViewNavigation, type WebViewPrivacy } from "@noldova/desktop.protocol";

import { ModuleDeactivatedException } from "../../exceptions/module-deactivated.exception.js";
import { WebViewFailureException } from "../../exceptions/web-view-failure.exception.js";
import type { IRuntimeWebViews } from "../../interfaces/i-runtime-web-views.js";
import type { IWebViewFilter } from "../../interfaces/i-web-view-filter.js";
import type { IWebViewKeptEntries } from "../../interfaces/i-web-view-kept-entries.js";
import type { IWebViewRelay } from "../../interfaces/i-web-view-relay.js";
import { Resources } from "../../resources.js";
import { ModuleWebViewRelay } from "./module-web-view-relay.js";
import type { WebViewCenter } from "./web-view-center.js";

export class ModuleWebViews implements IRuntimeWebViews {
  private static readonly MOVES: readonly WebViewAction[] = [WebViewAction.Back, WebViewAction.Forward, WebViewAction.Reload, WebViewAction.Stop];

  private readonly moduleId: string;
  private readonly center: WebViewCenter;
  private readonly stopping: AbortSignal;
  private readonly declaration: WebViewDeclaration | null;

  public readonly relay: IWebViewRelay;

  public constructor(moduleId: string, center: WebViewCenter, stopping: AbortSignal, declaration: WebViewDeclaration | null = null) {
    this.moduleId = moduleId;
    this.center = center;
    this.stopping = stopping;
    this.declaration = declaration;
    this.relay = new ModuleWebViewRelay(moduleId, center, stopping);
  }

  public list(): readonly WebViewInfo[] {
    return this.center.list(this.moduleId);
  }

  public async navigateAsync(id: string, url: string): Promise<WebViewNavigation> {
    this.requireActive();
    return WebViewNavigation.fromJson(await this.center.commandAsync(this.moduleId, WebViewAction.Navigate, id, url));
  }

  public async actAsync(id: string, action: WebViewAction): Promise<WebViewNavigation> {
    if (!ModuleWebViews.MOVES.includes(action))
      throw new ArgumentException(Resources.webViewMoveInvalid, Resources.webViewActionParameter);
    this.requireActive();
    return WebViewNavigation.fromJson(await this.center.commandAsync(this.moduleId, action, id));
  }

  public async setAllowedOriginsAsync(id: string, origins: readonly string[], allowPublicNavigation: boolean = false, networkSites: readonly string[] = []): Promise<void> {
    this.requireActive();
    const entries: string[] | null = Array.isArray(origins) ? [...origins] : null;
    const sites: string[] | null = Array.isArray(networkSites) ? [...networkSites] : null;
    if (Object.isNull(entries) || Object.isNull(sites) || ![...entries, ...sites].every(t => Object.isString(t) && !String.isNullOrWhitespace(t))) {
      await this.center.commandAsync(this.moduleId, WebViewAction.SetAllowedOrigins, id, []);
      throw new WebViewFailureException(new WebViewFailure(WebViewFailureKind.NotAllowed));
    }
    const action = allowPublicNavigation === true ? WebViewAction.SetPublicNavigation : WebViewAction.SetAllowedOrigins;
    await this.center.commandAsync(this.moduleId, action, id, sites.length === 0 ? entries
      : { [Resources.webViewOriginsField]: entries, [Resources.networkSitesField]: sites });
  }

  public async setControlledAsync(id: string, isControlled: boolean): Promise<void> {
    this.requireActive();
    await this.center.commandAsync(this.moduleId, WebViewAction.SetControlled, id, isControlled);
  }

  public async leaveFullScreenAsync(id: string): Promise<void> {
    this.requireActive();
    await this.center.commandAsync(this.moduleId, WebViewAction.LeaveFullScreen, id);
  }

  public async setDownloadsAsync(id: string, permit: WebViewDownloadPermit): Promise<void> {
    this.requireActive();
    await this.center.commandAsync(this.moduleId, WebViewAction.SetDownloads, id, permit);
  }

  public filter(filter: IWebViewFilter): () => void {
    ModuleWebViews.requireDeclared(!Object.isNull(this.declaration?.filter ?? null));
    return this.stopping.aborted ? () => undefined : this.center.filter(this.moduleId, filter);
  }

  public async setFilteredAsync(id: string, isFiltered: boolean): Promise<void> {
    this.requireActive();
    await this.center.commandAsync(this.moduleId, WebViewAction.SetFiltered, id, isFiltered);
  }

  public async setPrivacyAsync(profileKey: string, privacy: WebViewPrivacy): Promise<void> {
    this.requireActive();
    ModuleWebViews.requireDeclared(this.declaration?.privacy?.settings === true && (Object.isNull(privacy.script) || this.declaration.privacy.script));
    await this.center.setPrivacyAsync(this.moduleId, profileKey, privacy);
  }

  public async clearSiteDataAsync(profileKey: string, origin: string): Promise<void> {
    this.requireActive();
    ModuleWebViews.requireDeclared(this.declaration?.privacy?.settings === true);
    await this.center.commandAsync(this.moduleId, WebViewAction.ClearSiteData, null, { [Resources.webViewProfileKeyField]: profileKey, [Resources.webViewOriginField]: origin });
  }

  public async findStoredSitesAsync(profileKey: string, origins: readonly string[]): Promise<readonly string[]> {
    this.requireActive();
    ModuleWebViews.requireDeclared(this.declaration?.privacy?.siteUse === true);
    const stored = await this.center.commandAsync(this.moduleId, WebViewAction.FindStoredSites, null, { [Resources.webViewProfileKeyField]: profileKey, [Resources.webViewOriginsField]: [...origins] });
    return Array.isArray(stored) ? origins.filter(t => stored.includes(t)) : [];
  }

  public async clearProfileAsync(profileKey: string, kinds?: readonly WebViewDataKind[]): Promise<void> {
    this.requireActive();
    await this.center.commandAsync(this.moduleId, WebViewAction.ClearProfile, null,
      Object.isUndefined(kinds) ? profileKey : { [Resources.webViewProfileKeyField]: profileKey, [Resources.webViewKindsField]: [...kinds] });
  }

  public async removeKeptEntriesAsync(profileKey: string, entries?: IWebViewKeptEntries): Promise<void> {
    this.requireActive();
    await this.center.commandAsync(this.moduleId, WebViewAction.RemoveKeptEntries, null, Object.isUndefined(entries) ? profileKey : {
      [Resources.webViewProfileKeyField]: profileKey,
      [Resources.webViewEntriesField]: { [Resources.webViewHostsField]: [...entries.hosts ?? []], [Resources.webViewAddressesField]: [...entries.addresses ?? []] }
    });
  }

  public onViewEvent(listener: (event: WebViewEvent) => void): () => void {
    if (this.stopping.aborted)
      return () => undefined;
    return this.center.listen(this.moduleId, t => {
      if (t.kind !== WebViewEventKind.Protocol)
        listener(t);
    });
  }

  private requireActive(): void {
    if (this.stopping.aborted)
      throw new ModuleDeactivatedException(this.moduleId);
  }

  private static requireDeclared(isDeclared: boolean): void {
    if (!isDeclared)
      throw new WebViewFailureException(new WebViewFailure(WebViewFailureKind.NotAllowed));
  }
}
