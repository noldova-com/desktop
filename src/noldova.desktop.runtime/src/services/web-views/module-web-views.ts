/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { ArgumentException } from "@noldova/context.exceptions";
import { WebViewAction, type WebViewEvent, WebViewEventKind, WebViewFailure, WebViewFailureKind, type WebViewInfo, WebViewNavigation } from "@noldova/desktop.protocol";

import { ModuleDeactivatedException } from "../../exceptions/module-deactivated.exception.js";
import { WebViewFailureException } from "../../exceptions/web-view-failure.exception.js";
import type { IRuntimeWebViews } from "../../interfaces/i-runtime-web-views.js";
import type { IWebViewFilter } from "../../interfaces/i-web-view-filter.js";
import type { IWebViewRelay } from "../../interfaces/i-web-view-relay.js";
import { Resources } from "../../resources.js";
import { ModuleWebViewRelay } from "./module-web-view-relay.js";
import type { WebViewCenter } from "./web-view-center.js";

export class ModuleWebViews implements IRuntimeWebViews {
  private static readonly MOVES: readonly WebViewAction[] = [WebViewAction.Back, WebViewAction.Forward, WebViewAction.Reload, WebViewAction.Stop];

  private readonly moduleId: string;
  private readonly center: WebViewCenter;
  private readonly stopping: AbortSignal;
  private readonly isFilterDeclared: boolean;

  public readonly relay: IWebViewRelay;

  public constructor(moduleId: string, center: WebViewCenter, stopping: AbortSignal, isFilterDeclared: boolean = false) {
    this.moduleId = moduleId;
    this.center = center;
    this.stopping = stopping;
    this.isFilterDeclared = isFilterDeclared;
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

  public async setAllowedOriginsAsync(id: string, origins: readonly string[], allowPublicNavigation: boolean = false): Promise<void> {
    this.requireActive();
    const entries: string[] | null = Array.isArray(origins) ? [...origins] : null;
    if (Object.isNull(entries) || !entries.every(t => Object.isString(t) && !String.isNullOrWhitespace(t))) {
      await this.center.commandAsync(this.moduleId, WebViewAction.SetAllowedOrigins, id, []);
      throw new WebViewFailureException(new WebViewFailure(WebViewFailureKind.NotAllowed));
    }
    const action = allowPublicNavigation === true ? WebViewAction.SetPublicNavigation : WebViewAction.SetAllowedOrigins;
    await this.center.commandAsync(this.moduleId, action, id, entries);
  }

  public async setControlledAsync(id: string, isControlled: boolean): Promise<void> {
    this.requireActive();
    await this.center.commandAsync(this.moduleId, WebViewAction.SetControlled, id, isControlled);
  }

  public async leaveFullScreenAsync(id: string): Promise<void> {
    this.requireActive();
    await this.center.commandAsync(this.moduleId, WebViewAction.LeaveFullScreen, id);
  }

  public filter(filter: IWebViewFilter): () => void {
    if (!this.isFilterDeclared)
      throw new WebViewFailureException(new WebViewFailure(WebViewFailureKind.NotAllowed));
    return this.stopping.aborted ? () => undefined : this.center.filter(this.moduleId, filter);
  }

  public async setFilteredAsync(id: string, isFiltered: boolean): Promise<void> {
    this.requireActive();
    await this.center.commandAsync(this.moduleId, WebViewAction.SetFiltered, id, isFiltered);
  }

  public async clearProfileAsync(profileKey: string): Promise<void> {
    this.requireActive();
    await this.center.commandAsync(this.moduleId, WebViewAction.ClearProfile, null, profileKey);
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
}
