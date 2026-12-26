/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { WebViewEvent } from "@noldova/desktop.protocol";
import { Fake } from "@noldova/desktop.protocol/testing";

import type { IRuntimeWebViews } from "../../interfaces/i-runtime-web-views.js";
import type { IWebViewFilter } from "../../interfaces/i-web-view-filter.js";
import { FakeWebViewRelay } from "./fake-web-view-relay.js";

export class FakeRuntimeWebViews extends Fake<IRuntimeWebViews> implements IRuntimeWebViews {
  private readonly viewEvents: Set<(event: WebViewEvent) => void> = new Set<(event: WebViewEvent) => void>();
  private readonly filters: Set<IWebViewFilter> = new Set<IWebViewFilter>();

  public readonly relay: FakeWebViewRelay = new FakeWebViewRelay();
  public readonly list: IRuntimeWebViews["list"] = (...args) => this.ask("list", args, this.answers.list);
  public readonly navigateAsync: IRuntimeWebViews["navigateAsync"] = (...args) => this.respondAsync("navigateAsync", args, this.answers.navigateAsync);
  public readonly actAsync: IRuntimeWebViews["actAsync"] = (...args) => this.respondAsync("actAsync", args, this.answers.actAsync);
  public readonly setAllowedOriginsAsync: IRuntimeWebViews["setAllowedOriginsAsync"] = (...args) => this.respondAsync("setAllowedOriginsAsync", args, this.answers.setAllowedOriginsAsync);
  public readonly setControlledAsync: IRuntimeWebViews["setControlledAsync"] = (...args) => this.respondAsync("setControlledAsync", args, this.answers.setControlledAsync);
  public readonly leaveFullScreenAsync: IRuntimeWebViews["leaveFullScreenAsync"] = (...args) => this.respondAsync("leaveFullScreenAsync", args, this.answers.leaveFullScreenAsync);
  public readonly setDownloadsAsync: IRuntimeWebViews["setDownloadsAsync"] = (...args) => this.respondAsync("setDownloadsAsync", args, this.answers.setDownloadsAsync);
  public readonly filter: IRuntimeWebViews["filter"] = filter => this.listen("filter", [filter], this.filters, filter);
  public readonly setFilteredAsync: IRuntimeWebViews["setFilteredAsync"] = (...args) => this.respondAsync("setFilteredAsync", args, this.answers.setFilteredAsync);
  public readonly setPrivacyAsync: IRuntimeWebViews["setPrivacyAsync"] = (...args) => this.respondAsync("setPrivacyAsync", args, this.answers.setPrivacyAsync);
  public readonly clearSiteDataAsync: IRuntimeWebViews["clearSiteDataAsync"] = (...args) => this.respondAsync("clearSiteDataAsync", args, this.answers.clearSiteDataAsync);
  public readonly findStoredSitesAsync: IRuntimeWebViews["findStoredSitesAsync"] = (...args) => this.respondAsync("findStoredSitesAsync", args, this.answers.findStoredSitesAsync);
  public readonly clearProfileAsync: IRuntimeWebViews["clearProfileAsync"] = (...args) => this.respondAsync("clearProfileAsync", args, this.answers.clearProfileAsync);
  public readonly removeKeptEntriesAsync: IRuntimeWebViews["removeKeptEntriesAsync"] = (...args) => this.respondAsync("removeKeptEntriesAsync", args, this.answers.removeKeptEntriesAsync);
  public readonly onViewEvent: IRuntimeWebViews["onViewEvent"] = listener => this.listen("onViewEvent", [listener], this.viewEvents, listener);

  public raiseViewEvent(event: WebViewEvent): void {
    this.raiseIsolated(this.viewEvents, t => t(event));
  }

  protected override parts(): readonly Pick<Fake<object>, "beStrict">[] {
    return [this.relay];
  }
}
