/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import type { JsonObject } from "@noldova/context.json";
import { WebViewCutAddress, WebViewDataKind, WebViewDownloadPermit, WebViewEventKind, WebViewFailureKind, WebViewInjection, WebViewPrivacy, WebViewResourceType, WebViewVerdict } from "@noldova/desktop.protocol";
import { type IRuntimePart, type IRuntimePartContext, type IRuntimeWebViews, WebViewFailureException } from "@noldova/desktop.runtime";

import { Resources } from "./resources.js";

export class RuntimePart implements IRuntimePart {
  private readonly events: string[] = [];
  private readonly refusals: string[] = [];
  private readonly windows: string[] = [];
  private readonly protocol: string[] = [];
  private readonly reports: string[] = [];
  private readonly judged: string[] = [];
  private readonly uses: string[] = [];
  private readonly running: number[] = [];
  private readonly heard: Set<string> = new Set();
  private release: () => void = () => undefined;

  public async activateAsync(context: IRuntimePartContext): Promise<void> {
    const views = context.webViews;
    this.release = views.onViewEvent(t => {
      if (t.kind === Resources.pageUsedKind) {
        this.uses.push(`${String(t.details[Resources.originField])}${t.details[Resources.isPopUpField] === true ? " pop-up" : String.empty}`);
        return;
      }
      if (t.kind === WebViewEventKind.DownloadsRunning) {
        this.running.push(Number(t.details[Resources.runningField]));
        return;
      }
      const link = t.kind === Resources.linkPressedKind ? ` ${String(t.details[Resources.addressField])}` : String.empty;
      this.events.push(`${t.view} ${t.kind}${link}`);
      if (t.kind === Resources.navigationRefusedKind)
        this.refusals.push(`${t.view} ${String(t.details[Resources.addressField])} ${String(t.details[Resources.fromPressField])}`);
      if (t.kind === Resources.newWindowRequestedKind)
        this.windows.push(`${t.view} ${String(t.details[Resources.addressField])} ${String(t.details[Resources.fromLinkField])}`);
    });
    context.registerMethod(Resources.allowMethod, {
      handleAsync: async request => {
        const payload = request.payload;
        const publicOrigins = RuntimePart.field(payload, Resources.publicOriginsField);
        const list = Array.isArray(publicOrigins) ? publicOrigins : payload;
        const origins = Array.isArray(list) ? list.filter(Object.isString) : [];
        const view = RuntimePart.field(payload, Resources.viewField);
        const chosen = views.list().filter((_info, index) => !Number.isInteger(view) || index === view);
        const sites = RuntimePart.field(payload, Resources.networkSitesField);
        const networkSites = Array.isArray(sites) ? sites.filter(Object.isString) : [];
        await Promise.all(chosen.map(t => views.setAllowedOriginsAsync(t.id, origins, Array.isArray(publicOrigins), networkSites)));
        return null;
      }
    });
    context.registerMethod(Resources.openEndpointMethod, {
      handleAsync: async () => (await context.tools.openEndpointAsync({ handleAsync: () => Promise.resolve() })).url
    });
    context.registerMethod(Resources.navigateMethod, {
      handleAsync: async request => {
        const view = Number(RuntimePart.field(request.payload, Resources.viewField));
        const url = String(RuntimePart.field(request.payload, Resources.urlField));
        const answer = await views.navigateAsync(RuntimePart.find(views, view), url);
        return { kind: answer.kind, origin: answer.origin, ...answer.isOnNetwork ? { isOnNetwork: true } : {} };
      }
    });
    context.registerMethod(Resources.clearMethod, {
      handleAsync: async request => {
        await views.clearProfileAsync(String(request.payload));
        return null;
      }
    });
    context.registerMethod(Resources.clearFilesMethod, {
      handleAsync: async request => {
        await views.clearProfileAsync(String(request.payload), [WebViewDataKind.SavedFiles]);
        return null;
      }
    });
    context.registerMethod(Resources.forgetMethod, {
      handleAsync: async request => {
        await views.removeKeptEntriesAsync(Resources.mainProfile, request.payload === null ? undefined : {
          hosts: RuntimePart.texts(request.payload, Resources.hostsField),
          addresses: RuntimePart.texts(request.payload, Resources.addressesField)
        });
        return null;
      }
    });
    context.registerMethod(Resources.controlMethod, {
      handleAsync: async request => {
        const view = Number(RuntimePart.field(request.payload, Resources.viewField));
        await views.setControlledAsync(RuntimePart.find(views, view), RuntimePart.field(request.payload, Resources.isControlledField) === true);
        return null;
      }
    });
    context.registerMethod(Resources.listMethod, {
      handleAsync: async () => views.list().map(t => ({ id: t.id, pane: t.pane.name.text, instance: t.pane.instance, profileKey: t.profileKey }))
    });
    context.registerMethod(Resources.captureMethod, {
      handleAsync: async request => {
        const reply = await views.relay.sendAsync(
          RuntimePart.find(views, Number(request.payload)), Resources.captureScreenshotMethod, { format: Resources.imageFormat }, Resources.captureTimeout);
        const image = RuntimePart.field(reply, Resources.dataField);
        return Object.isString(image) ? image.length : 0;
      }
    });
    context.registerMethod(Resources.eventsMethod, { handleAsync: async () => [...this.events] });
    context.registerMethod(Resources.runtimeMethod, {
      handleAsync: async request => {
        const view = RuntimePart.find(views, Number(RuntimePart.field(request.payload, Resources.viewField)));
        if (!this.heard.has(view)) {
          this.heard.add(view);
          views.relay.onProtocolEvent(view, t => this.protocol.push(t.method));
        }
        const method = RuntimePart.field(request.payload, Resources.isEnabledField) === true ? Resources.runtimeEnableMethod : Resources.runtimeDisableMethod;
        await views.relay.sendAsync(view, method, {}, Resources.captureTimeout);
        return null;
      }
    });
    context.registerMethod(Resources.watchReportsMethod, {
      handleAsync: async request => {
        const view = RuntimePart.find(views, Number(request.payload));
        views.relay.onProtocolEvent(view, t => this.reports.push(`${t.method} ${JSON.stringify(t.params)}`));
        for (const method of [Resources.runtimeEnableMethod, Resources.logEnableMethod])
          await views.relay.sendAsync(view, method, {}, Resources.captureTimeout);
        return null;
      }
    });
    context.registerMethod(Resources.watchRequestsMethod, {
      handleAsync: async request => {
        const view = RuntimePart.find(views, Number(request.payload));
        views.relay.onProtocolEvent(view, t => this.reports.push(`${t.method} ${JSON.stringify(t.params)}`));
        await views.relay.sendAsync(view, Resources.networkEnableMethod, {}, Resources.captureTimeout);
        return null;
      }
    });
    context.registerMethod(Resources.historyMethod, {
      handleAsync: async request => JSON.stringify(await views.relay.sendAsync(RuntimePart.find(views, Number(request.payload)), Resources.navigationHistoryMethod, {}, Resources.captureTimeout))
    });
    context.registerMethod(Resources.reportsMethod, { handleAsync: async () => [...this.reports] });
    context.registerMethod(Resources.protocolMethod, { handleAsync: async () => this.protocol.splice(0) });
    context.registerMethod(Resources.refusalsMethod, { handleAsync: async () => [...this.refusals] });
    context.registerMethod(Resources.windowsMethod, { handleAsync: async () => [...this.windows] });
    context.registerMethod(Resources.pressMethod, {
      handleAsync: async request => {
        const view = Number(RuntimePart.field(request.payload, Resources.viewField));
        const key = String(RuntimePart.field(request.payload, Resources.keyField));
        const code = String(RuntimePart.field(request.payload, Resources.codeField));
        const nativeKeyCode = Number(RuntimePart.field(request.payload, Resources.nativeKeyCodeField));
        const modifiers = Number(RuntimePart.field(request.payload, Resources.modifiersField) ?? 0);
        const answers: string[] = [];
        for (const type of Resources.keyTypes)
          answers.push(await RuntimePart.sendInputAsync(views, RuntimePart.find(views, view), Resources.dispatchKeyEventMethod, { type, key, code, modifiers, nativeVirtualKeyCode: nativeKeyCode }));
        return answers;
      }
    });
    context.registerMethod(Resources.typeMethod, {
      handleAsync: async request => {
        const view = Number(RuntimePart.field(request.payload, Resources.viewField));
        const text = String(RuntimePart.field(request.payload, Resources.textField));
        const answer = await RuntimePart.sendInputAsync(views, RuntimePart.find(views, view), Resources.insertTextMethod, { text });
        return answer === Resources.takenAnswer ? null : answer;
      }
    });
    RuntimePart.registerFocusMethods(context);
    this.registerFilterMethods(context);
    this.registerPrivacyMethods(context);
    this.registerDownloadMethods(context);
  }

  public async deactivateAsync(): Promise<void> {
    this.release();
  }

  private registerDownloadMethods(context: IRuntimePartContext): void {
    const views = context.webViews;
    context.registerMethod(Resources.permitMethod, {
      handleAsync: async request => {
        const view = Number(RuntimePart.field(request.payload, Resources.viewField));
        const permit = Object.values(WebViewDownloadPermit).find(t => t === RuntimePart.field(request.payload, Resources.permitField));
        await views.setDownloadsAsync(RuntimePart.find(views, view), permit ?? WebViewDownloadPermit.Refuse);
        return null;
      }
    });
    context.registerMethod(Resources.runningMethod, { handleAsync: () => Promise.resolve([...this.running]) });
  }

  private registerPrivacyMethods(context: IRuntimePartContext): void {
    const views = context.webViews;
    const keys = (): readonly string[] => [...new Set(views.list().map(t => t.profileKey))];
    context.registerMethod(Resources.privacyMethod, {
      handleAsync: async request => {
        const privacy = WebViewPrivacy.fromJson(request.payload);
        await Promise.all(keys().map(t => views.setPrivacyAsync(t, privacy)));
        return null;
      }
    });
    context.registerMethod(Resources.usesMethod, { handleAsync: () => Promise.resolve([...this.uses]) });
    context.registerMethod(Resources.storingMethod, {
      handleAsync: async request => {
        const origins = Array.isArray(request.payload) ? request.payload.filter(Object.isString) : [];
        return [...await views.findStoredSitesAsync(String(keys()[0]), origins)];
      }
    });
    context.registerMethod(Resources.clearSiteMethod, {
      handleAsync: async request => {
        await Promise.all(keys().map(t => views.clearSiteDataAsync(t, String(request.payload))));
        return null;
      }
    });
  }

  private registerFilterMethods(context: IRuntimePartContext): void {
    const views = context.webViews;
    context.registerMethod(Resources.filterMethod, {
      handleAsync: async request => {
        const payload = RuntimePart.field(request.payload, Resources.blockedField);
        const blocked = Array.isArray(payload) ? payload.filter(Object.isString) : [];
        const cut = RuntimePart.field(request.payload, Resources.cutField);
        const names = Array.isArray(cut) ? cut.filter(Object.isString) : [];
        const isFiltered = RuntimePart.field(request.payload, Resources.isFilteredField) === true;
        const styles = RuntimePart.field(request.payload, Resources.stylesField);
        const script = RuntimePart.field(request.payload, Resources.scriptField);
        views.filter({
          judge: t => {
            const address = RuntimePart.cut(t.url, names);
            if (address !== t.url)
              return new WebViewCutAddress(address);
            if (t.resourceType === WebViewResourceType.Page)
              return WebViewVerdict.Allow;
            this.judged.push(`${t.resourceType} ${t.url} ${t.pageOrigin} ${String(t.frameOrigin)}${t.isPopUp ? " pop-up" : String.empty}`);
            return blocked.some(u => t.url.includes(u)) ? WebViewVerdict.Block : WebViewVerdict.Allow;
          },
          injectAsync: async () => new WebViewInjection(Object.isString(styles) ? styles : null, Object.isString(script) ? script : null)
        });
        await Promise.all(views.list().map(t => views.setFilteredAsync(t.id, isFiltered)));
        return null;
      }
    });
    context.registerMethod(Resources.filteredMethod, { handleAsync: async () => this.judged.splice(0) });
  }

  private static cut(url: string, names: readonly string[]): string {
    const [whole = String.empty, ...fragment] = url.split("#");
    const [address = String.empty, ...query] = whole.split("?");
    const kept = query.join("?").split("&").filter(t => !names.includes(t.split("=")[0] ?? String.empty)).join("&");
    return [`${address}${query.length === 0 || kept === String.empty ? String.empty : `?${kept}`}`, ...fragment].join("#");
  }

  private static async sendInputAsync(views: IRuntimeWebViews, view: string, method: string, params: JsonObject): Promise<string> {
    try {
      await views.relay.sendAsync(view, method, params, Resources.captureTimeout);
      return Resources.takenAnswer;
    }
    catch (error) {
      if (!(error instanceof WebViewFailureException) || ![WebViewFailureKind.ClipboardRefused, WebViewFailureKind.PagePaused].includes(error.failure.kind))
        throw error;
      return error.failure.kind;
    }
  }

  private static registerFocusMethods(context: IRuntimePartContext): void {
    const views = context.webViews;
    context.registerMethod(Resources.clickMethod, {
      handleAsync: async request => {
        const view = RuntimePart.find(views, Number(RuntimePart.field(request.payload, Resources.viewField)));
        const x = Number(RuntimePart.field(request.payload, Resources.xField));
        const y = Number(RuntimePart.field(request.payload, Resources.yField));
        const button = String(RuntimePart.field(request.payload, Resources.buttonField) ?? Resources.leftButton);
        const answers: string[] = [];
        for (const type of Resources.mouseTypes)
          answers.push(await RuntimePart.sendInputAsync(views, view, Resources.dispatchMouseEventMethod, { type, x, y, button, clickCount: 1 }));
        return answers;
      }
    });
    context.registerMethod(Resources.moveMethod, {
      handleAsync: async request => {
        const view = RuntimePart.find(views, Number(RuntimePart.field(request.payload, Resources.viewField)));
        const x = Number(RuntimePart.field(request.payload, Resources.xField));
        const y = Number(RuntimePart.field(request.payload, Resources.yField));
        await views.relay.sendAsync(view, Resources.dispatchMouseEventMethod, { type: Resources.moveType, x, y, button: Resources.noButton }, Resources.captureTimeout);
        return null;
      }
    });
    context.registerMethod(Resources.wheelMethod, {
      handleAsync: async request => {
        const view = RuntimePart.find(views, Number(RuntimePart.field(request.payload, Resources.viewField)));
        const x = Number(RuntimePart.field(request.payload, Resources.xField));
        const y = Number(RuntimePart.field(request.payload, Resources.yField));
        const deltaY = Number(RuntimePart.field(request.payload, Resources.deltaField));
        const modifiers = Number(RuntimePart.field(request.payload, Resources.modifiersField));
        await views.relay.sendAsync(view, Resources.dispatchMouseEventMethod, { type: Resources.wheelType, x, y, deltaX: 0, deltaY, modifiers }, Resources.captureTimeout);
        return null;
      }
    });
    context.registerMethod(Resources.focusMethod, {
      handleAsync: async request => {
        const view = RuntimePart.find(views, Number(RuntimePart.field(request.payload, Resources.viewField)));
        const id = String(RuntimePart.field(request.payload, Resources.idField));
        const found = await views.relay.sendAsync(view, Resources.evaluateMethod, { expression: `document.getElementById(${JSON.stringify(id)})` }, Resources.captureTimeout);
        const objectId = RuntimePart.field(RuntimePart.field(found, Resources.resultField), Resources.objectIdField);
        if (!Object.isString(objectId))
          throw new Error(Resources.noElementMessage);
        await views.relay.sendAsync(view, Resources.focusNodeMethod, { objectId }, Resources.captureTimeout);
        return null;
      }
    });
  }

  private static field(value: unknown, name: string): unknown {
    return Object.isPlainObject(value) ? new Map<string, unknown>(Object.entries(value)).get(name) : undefined;
  }

  private static texts(value: unknown, name: string): readonly string[] {
    const texts = RuntimePart.field(value, name);
    return Array.isArray(texts) ? texts.map(t => String(t)) : [];
  }

  private static find(views: IRuntimeWebViews, view: number): string {
    const info = views.list()[view];
    if (Object.isUndefined(info))
      throw new Error(Resources.noViewMessage);
    return info.id;
  }
}
