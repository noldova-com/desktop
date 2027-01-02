/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { EnvironmentInjector, type Signal, type Type, type WritableSignal, createComponent, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";

import type { JsonObject, JsonValue } from "@noldova/context.json";
import {
  type AgentControlState, KeptText, type NotificationPost, NotificationReference, QualifiedName, type SettingChange, SettingEntry, type SettingOption, type SettingScope,
  type WebViewDownload, type WebViewDownloadAction, type WebViewDownloadRules, WebViewDownloads, type WebViewHistoryRules, type WebViewPane, type WebViewSitePermission
} from "@noldova/desktop.protocol";

import type { AccentEdgeReach } from "../../src/app/enums/accent-edge-reach";
import type { AccentEdgeSide } from "../../src/app/enums/accent-edge-side";
import type { DockSide } from "../../src/app/enums/dock-side";
import { FileSaveOutcome } from "../../src/app/enums/file-save-outcome";
import { MicrophoneState } from "../../src/app/enums/microphone-state";
import type { ISelectionSource } from "../../src/app/interfaces/i-selection-source";
import type { ICommandKey } from "../../src/app/interfaces/i-command-key";
import type { IDocumentPlacesOptions } from "../../src/app/interfaces/i-document-places-options";
import type { IDocumentUpdate } from "../../src/app/interfaces/i-document-update";
import type { IFileChoiceOptions } from "../../src/app/interfaces/i-file-choice-options";
import type { IFilePathChoiceOptions } from "../../src/app/interfaces/i-file-path-choice-options";
import type { IFolderChoiceOptions } from "../../src/app/interfaces/i-folder-choice-options";
import type { IFileGrantOptions } from "../../src/app/interfaces/i-file-grant-options";
import type { IInAppBrowser } from "../../src/app/interfaces/i-in-app-browser";
import type { IKeptTabGroup } from "../../src/app/interfaces/i-kept-tab-group";
import type { ILinkOpenOptions } from "../../src/app/interfaces/i-link-open-options";
import type { IUndoProvider } from "../../src/app/interfaces/i-undo-provider";
import type { IOwnedWebView } from "../../src/app/interfaces/i-owned-web-view";
import type { IWindowDialog } from "../../src/app/interfaces/i-window-dialog";
import type { IWindowMicrophone } from "../../src/app/interfaces/i-window-microphone";
import type { IWindowPalette } from "../../src/app/interfaces/i-window-palette";
import type { IWindowPartContext } from "../../src/app/interfaces/i-window-part-context";
import type { IWindowPartHost } from "../../src/app/interfaces/i-window-part-host";
import type { Confirmation } from "../../src/app/models/confirmation";
import type { DocumentHeading } from "../../src/app/models/document-heading";
import { DocumentPlace } from "../../src/app/models/document-place";
import { IssuedFileGrant } from "../../src/app/models/issued-file-grant";
import { IssuedFileGrants } from "../../src/app/models/issued-file-grants";
import type { Tab } from "../../src/app/models/layout/tab";
import type { MenuItem } from "../../src/app/models/menu-item";
import type { SettingNoteAction } from "../../src/app/models/setting-note-action";
import type { ViewBadge } from "../../src/app/models/view-badge";
import type { ViewPlace } from "../../src/app/models/view-place";
import { WindowPalette } from "../../src/app/models/window-palette";
import type { TimeFormatService } from "../../src/app/services/time-format.service";
import { FakeNamedListener } from "../../src/testing/models/fake-named-listener";
import { FakeTimeFormats } from "../../src/testing/models/fake-time-formats";
import { DocumentLookFixture } from "./document-look.fixture";
import { InAppBrowserEntryFixture } from "./in-app-browser-entry.fixture";
import { WebViewHandleFixture } from "./web-view-handle.fixture";

export class WindowPartContextHostFixture implements IWindowPartHost {
  public readonly calls: string[] = [];
  public readonly icons: string[] = [];
  public readonly keys: WritableSignal<ICommandKey | null> = signal(null);
  public readonly docks: WritableSignal<DockSide | null> = signal(null);
  public readonly groups: WritableSignal<string | null> = signal(null);
  public readonly looks: DocumentLookFixture[] = [];
  public answerQuestion: (isConfirmed: boolean) => void = () => undefined;
  public readonly agentControl: WritableSignal<AgentControlState | null> = signal(null);
  public readonly maximizedDock: WritableSignal<DockSide | null> = signal(null);
  public readonly hasDocuments: WritableSignal<boolean> = signal(false);
  public readonly microphone: IWindowMicrophone = { state: signal(MicrophoneState.Off), loudness: signal(0), placeButton: () => () => undefined, stop: () => undefined };
  public readonly timeFormats: TimeFormatService = new FakeTimeFormats().service;
  public platform: string = "linux";
  public windowKey: string = "main";
  public isElevated: boolean = false;
  public isBrowserApp: boolean = false;
  public readonly isWindowTranslucent: WritableSignal<boolean> = signal(false);
  public fileAnswer: Promise<IssuedFileGrants> | null = null;
  public readonly listeners: Set<FakeNamedListener<(payload: JsonValue) => void>> = new Set();
  public readonly registered: Set<string> = new Set(["notes.taken"]);
  public readonly settingListeners: Set<(change: SettingChange) => void> = new Set();
  public readonly dynamicGroups: Set<string> = new Set(["notes.recent"]);
  public readonly selectionSources: Map<HTMLElement, ISelectionSource> = new Map();
  public readonly leavingListeners: Map<string, (instance: string) => Promise<void>> = new Map();
  public readonly closeChecks: Map<string, (instance: string) => Promise<boolean>> = new Map();
  public readonly undoProviders: IUndoProvider[] = [];
  public readonly pathOpeners: ((path: string) => void)[] = [];
  public readonly inAppBrowsers: InAppBrowserEntryFixture[] = [];
  public readonly providers: Map<string, (context: JsonObject) => readonly MenuItem[]> = new Map();
  public readonly menuPlaces: Set<string> = new Set(["notes.recentMenu"]);
  public readonly countProviders: Map<string, (context: JsonObject) => string | null> = new Map();
  public readonly webViews: WebViewHandleFixture[] = [];
  public readonly downloadListeners: Set<FakeNamedListener<(download: WebViewDownload) => void>> = new Set();
  public downloads: readonly WebViewDownload[] = [];
  public isDownloadActed: boolean = true;
  public permissions: readonly WebViewSitePermission[] = [];
  public readonly dynamicSettings: Set<string> = new Set(["notes.model"]);
  public readonly optionProviders: Map<string, (values: JsonObject) => readonly SettingOption[] | null> = new Map();
  public readonly settings: Set<string> = new Set(["notes.sync"]);
  public readonly checkedSettings: Set<string> = new Set(["notes.sites"]);
  public readonly checks: Map<string, (value: string) => string | null> = new Map();
  public readonly viewListeners: Set<FakeNamedListener<(instance: string) => void>> = new Set();
  public readonly placeListeners: Set<FakeNamedListener<(place: string, instance: string | null) => unknown>> = new Set();
  public readonly placeOptions: IDocumentPlacesOptions[] = [];
  public readonly groupListeners: Set<readonly [string, (group: IKeptTabGroup) => void]> = new Set();
  public readonly documentListeners: Set<FakeNamedListener<(instance: string) => void>> = new Set();
  public readonly renameListeners: Set<FakeNamedListener<(instance: string, title: string) => void>> = new Set();
  public openDocuments: readonly string[] = [];
  public readonly paletteContexts: IWindowPartContext[] = [];
  public isPaletteRefused: boolean = false;
  private dialogCount: number = 0;
  public placeholderName: string | null = null;
  public readonly requestSignals: (AbortSignal | undefined)[] = [];

  public requestAsync(method: string, payload: JsonValue, signal?: AbortSignal): Promise<JsonValue> {
    this.calls.push(`request ${method}`);
    this.requestSignals.push(signal);
    return Promise.resolve({ method, payload });
  }

  public onEvent(name: string, listener: (payload: JsonValue) => void): () => void {
    const entry = new FakeNamedListener(name, listener);
    this.listeners.add(entry);
    return () => this.listeners.delete(entry);
  }

  public openDocument(moduleId: string, name: string, instance: string, heading: DocumentHeading, isPreview: boolean, after: string | null, activate: boolean): void {
    this.calls.push(`open ${moduleId} ${name} ${instance} ${heading.text}${Object.isNull(heading.icon) ? String.empty : ` ${heading.icon}`}${isPreview ? " as a preview" : String.empty}${Object.isNull(after) ? String.empty : ` after ${after}`}${activate ? String.empty : " inactive"}`);
  }

  public keepDocument(moduleId: string, name: string, instance: string): void {
    this.calls.push(`keep ${moduleId} ${name} ${instance}`);
  }

  public prepareDocument(moduleId: string, name: string, instance: string): void {
    this.calls.push(`prepare ${moduleId} ${name} ${instance}`);
  }

  public closeDocument(moduleId: string, name: string, instance: string): void {
    this.calls.push(`close ${moduleId} ${name} ${instance}`);
  }

  public forgetDocument(moduleId: string, name: string, instance: string): void {
    this.calls.push(`forget ${moduleId} ${name} ${instance}`);
  }

  public registerUnsavedText(moduleId: string, read: (() => KeptText) | null): (isSaved: boolean) => void {
    this.calls.push(`unsaved ${moduleId} ${read?.().text ?? "unread"}`);
    return isSaved => this.calls.push(isSaved ? "released" : "left");
  }

  public readKeptTextsAsync(moduleId: string): Promise<readonly KeptText[]> {
    return Promise.resolve([new KeptText("plan", "Your plan", `Kept for ${moduleId}`)]);
  }

  public forgetKeptTextAsync(moduleId: string, key: string): Promise<void> {
    this.calls.push(`forget text ${moduleId} ${key}`);
    return Promise.resolve();
  }

  public registerCloseCheck(name: string, check: (instance: string) => Promise<boolean>): () => void {
    this.closeChecks.set(name, check);
    return () => this.closeChecks.delete(name);
  }

  public onDocumentClosed(name: string, listener: (instance: string) => void): () => void {
    const entry = new FakeNamedListener(name, listener);
    this.documentListeners.add(entry);
    return () => this.documentListeners.delete(entry);
  }

  public onDocumentLeaving(name: string, listener: (instance: string) => Promise<void>): () => void {
    this.leavingListeners.set(name, listener);
    return () => this.leavingListeners.delete(name);
  }

  public onTabGroupClosing(name: string, listener: (group: IKeptTabGroup) => void): () => void {
    const entry: readonly [string, (group: IKeptTabGroup) => void] = [name, listener];
    this.groupListeners.add(entry);
    return () => this.groupListeners.delete(entry);
  }

  public openTabGroup(moduleId: string, name: string, group: IKeptTabGroup): void {
    this.calls.push(`open group ${moduleId} ${name} ${group.name} ${group.color} ${group.instances.join(" ")}`);
  }

  public onTabRenamed(name: string, listener: (instance: string, title: string) => void): () => void {
    const entry = new FakeNamedListener(name, listener);
    this.renameListeners.add(entry);
    return () => this.renameListeners.delete(entry);
  }

  public listOpenDocumentsAsync(moduleId: string, name: string): Promise<readonly string[] | null> {
    this.calls.push(`list ${moduleId} ${name}`);
    return Promise.resolve(this.openDocuments);
  }

  public updateDocument(moduleId: string, name: string, instance: string, title: string | null, breadcrumb: readonly string[] | null, breadcrumbIcon: string | null = null): void {
    this.calls.push(`update ${moduleId} ${name} ${instance} ${title ?? "-"} ${Object.isNull(breadcrumb) ? "-" : `[${breadcrumb.join(", ")}]`}${Object.isNull(breadcrumbIcon) ? String.empty : ` ${breadcrumbIcon}`}`);
  }

  public openDocumentLook(moduleId: string, name: string, instance: string, change: IDocumentUpdate): void {
    this.looks.push(new DocumentLookFixture(`open ${moduleId} ${name} ${instance}`, change));
  }

  public updateDocumentLook(name: string, instance: string, change: IDocumentUpdate): void {
    this.looks.push(new DocumentLookFixture(`update ${name} ${instance}`, change));
  }

  public openView(moduleId: string, name: string, instance: string, heading: DocumentHeading, icon: string | null, tabGroup: string | null, revealDock: boolean): void {
    this.calls.push(`openView ${moduleId} ${name} ${instance} ${heading.text}${Object.isNull(heading.icon) ? String.empty : ` ${heading.icon}`} ${icon ?? "-"} ${tabGroup ?? "-"}${revealDock ? String.empty : " quiet"}`);
  }

  public updateView(moduleId: string, name: string, instance: string, title: string | null, icon: string | null, breadcrumb: readonly string[] | null, breadcrumbIcon: string | null = null): void {
    this.calls.push(`updateView ${moduleId} ${name} ${instance} ${title ?? "-"} ${icon ?? "-"} ${Object.isNull(breadcrumb) ? "-" : `[${breadcrumb.join(", ")}]`}${Object.isNull(breadcrumbIcon) ? String.empty : ` ${breadcrumbIcon}`}`);
  }

  public closeView(moduleId: string, name: string, instance: string, keepPlace: boolean): void {
    this.calls.push(`closeView ${moduleId} ${name} ${instance}${keepPlace ? "" : " forget"}`);
  }

  public returnView(moduleId: string, name: string, instance: string): void {
    this.calls.push(`returnView ${moduleId} ${name} ${instance}`);
  }

  public closeDialog(name: string, instance: string | null): void {
    this.calls.push(`closeDialog ${name} ${instance ?? "-"}`);
  }

  public showView(moduleId: string, name: string): void {
    this.calls.push(`showView ${moduleId} ${name}`);
  }

  public hideViewDock(moduleId: string, name: string, instance: string | null): void {
    this.calls.push(`hideViewDock ${moduleId} ${name} ${instance ?? "-"}`);
  }

  public growViewDock(name: string, instance: string | null, minimum: number): () => void {
    this.calls.push(`growViewDock ${name} ${instance ?? "-"} ${minimum}`);
    return () => this.calls.push(`releaseViewDock ${name} ${instance ?? "-"}`);
  }

  public requestTranslucentWindow(moduleId: string): () => void {
    this.calls.push(`requestTranslucentWindow ${moduleId}`);
    return () => this.calls.push(`releaseTranslucentWindow ${moduleId}`);
  }

  public showViewAccentEdge(name: string, instance: string | null, sides: readonly AccentEdgeSide[], reach: AccentEdgeReach): () => void {
    this.calls.push(`showViewAccentEdge ${name} ${instance ?? "-"} ${sides.join(",")} ${reach}`);
    return () => this.calls.push(`releaseViewAccentEdge ${name} ${instance ?? "-"}`);
  }

  public showDocumentAccentEdge(name: string, instance: string, sides: readonly AccentEdgeSide[], reach: AccentEdgeReach): () => void {
    this.calls.push(`showDocumentAccentEdge ${name} ${instance} ${sides.join(",")} ${reach}`);
    return () => this.calls.push(`releaseDocumentAccentEdge ${name} ${instance}`);
  }

  public viewDockOf(name: string, instance: string | null): Signal<DockSide | null> {
    this.calls.push(`viewDockOf ${name} ${instance ?? "-"}`);
    return this.docks;
  }

  public viewGroupOf(name: string, instance: string | null): Signal<string | null> {
    this.calls.push(`viewGroupOf ${name} ${instance ?? "-"}`);
    return this.groups;
  }

  public documentGroupOf(name: string, instance: string): Signal<string | null> {
    this.calls.push(`documentGroupOf ${name} ${instance}`);
    return this.groups;
  }

  public recordPlace(place: DocumentPlace | ViewPlace): void {
    this.calls.push(`place ${WindowPartContextHostFixture.describePlace(place)}`);
  }

  public forgetPlace(place: DocumentPlace | ViewPlace): void {
    this.calls.push(`forget place ${WindowPartContextHostFixture.describePlace(place)}`);
  }

  public onPlaceShown(name: string, listener: (place: string, instance: string | null) => unknown, options: IDocumentPlacesOptions): () => void {
    const entry = new FakeNamedListener(name, listener);
    this.placeOptions.push(options);
    this.placeListeners.add(entry);
    return () => this.placeListeners.delete(entry);
  }

  public onViewClosed(name: string, listener: (instance: string) => void): () => void {
    const entry = new FakeNamedListener(name, listener);
    this.viewListeners.add(entry);
    return () => this.viewListeners.delete(entry);
  }

  public log(moduleId: string, message: string): void {
    this.calls.push(`log ${moduleId} ${message}`);
  }

  public noteIcon(moduleId: string, name: string | null): void {
    this.icons.push(`${moduleId} ${name ?? "-"}`);
  }

  public openLinkAsync(url: string, options: ILinkOpenOptions): Promise<void> {
    this.calls.push(`openLink ${url} ${JSON.stringify(options)}`);
    return Promise.resolve();
  }

  public showLinkMenu(url: string, event: MouseEvent): void {
    this.calls.push(`linkMenu ${url} ${event.type}`);
  }

  public registerInAppBrowser(browser: IInAppBrowser, log: (message: string) => void): () => void {
    this.inAppBrowsers.push(new InAppBrowserEntryFixture(browser, log));
    return () => this.calls.push("unregisterInAppBrowser");
  }

  public closeWindowAsync(): Promise<void> {
    this.calls.push("closeWindow");
    return Promise.resolve();
  }

  public showInFolderAsync(path: string): Promise<void> {
    this.calls.push(`showInFolder ${path}`);
    return Promise.resolve();
  }

  public openFileAsync(path: string): Promise<void> {
    this.calls.push(`openFile ${path}`);
    return Promise.resolve();
  }

  public openWebViewAsync(_context: IWindowPartContext, moduleId: string, pane: WebViewPane, tab: Tab, profileKey: string, name: string | null,
    downloads: WebViewDownloadRules, history: WebViewHistoryRules, allowsDeveloperTools: boolean = false): Promise<IOwnedWebView> {
    const choice = `${downloads.choice === WebViewDownloads.Refuse ? String.empty : ` downloads ${downloads.choice}`}${Object.isNull(history.sessionKey) ? String.empty : ` session ${history.sessionKey}`}`;
    this.calls.push(`openWebView ${moduleId} ${tab.key} ${profileKey}${Object.isNull(name) ? String.empty : ` as ${name}`}${choice}${allowsDeveloperTools ? " with developer tools" : String.empty}`);
    const handle = new WebViewHandleFixture(String(this.webViews.length + 1), pane, profileKey);
    this.webViews.push(handle);
    return Promise.resolve(handle);
  }

  public onWebViewDownload(moduleId: string, listener: (download: WebViewDownload) => void): () => void {
    const entry = new FakeNamedListener(moduleId, listener);
    this.downloadListeners.add(entry);
    return () => this.downloadListeners.delete(entry);
  }

  public raiseDownload(moduleId: string, download: WebViewDownload): void {
    for (const entry of [...this.downloadListeners].filter(t => t.name === moduleId))
      entry.listener(download);
  }

  public readWebViewDownloadsAsync(moduleId: string): Promise<readonly WebViewDownload[]> {
    this.calls.push(`listDownloads ${moduleId}`);
    return Promise.resolve(this.downloads);
  }

  public actOnWebViewDownloadAsync(moduleId: string, id: string, action: WebViewDownloadAction): Promise<boolean> {
    this.calls.push(`download ${moduleId} ${id} ${action}`);
    return Promise.resolve(this.isDownloadActed);
  }

  public readWebViewPermissionsAsync(moduleId: string, profileKey: string): Promise<readonly WebViewSitePermission[]> {
    this.calls.push(`permissions ${moduleId} ${profileKey}`);
    return Promise.resolve(this.permissions);
  }

  public setWebViewPermissionAsync(moduleId: string, profileKey: string, choice: WebViewSitePermission): Promise<boolean> {
    this.calls.push(`setPermission ${moduleId} ${profileKey} ${choice.origin} ${choice.permission} ${choice.setting}`);
    return Promise.resolve(true);
  }

  public clearWebViewPermissionsAsync(moduleId: string, profileKey: string, origin: string | null): Promise<boolean> {
    this.calls.push(`clearPermissions ${moduleId} ${profileKey} ${origin}`);
    return Promise.resolve(true);
  }

  public saveFileAsync(name: string, bytes: Uint8Array): Promise<FileSaveOutcome> {
    this.calls.push(`saveFile ${name} ${bytes.length}`);
    return Promise.resolve(FileSaveOutcome.Saved);
  }

  public chooseFolderAsync(options: IFolderChoiceOptions): Promise<string | null> {
    this.calls.push(`chooseFolder ${JSON.stringify(options)}`);
    return Promise.resolve("/home/person/notes");
  }

  public chooseFilePathAsync(options: IFilePathChoiceOptions): Promise<string | null> {
    this.calls.push(`chooseFilePath ${JSON.stringify(options)}`);
    return Promise.resolve("/opt/tools/agent");
  }

  public chooseFilesAsync(moduleId: string, options: IFileChoiceOptions): Promise<IssuedFileGrants> {
    this.calls.push(`chooseFiles ${moduleId} ${JSON.stringify(options)}`);
    return this.fileAnswer ?? Promise.resolve(new IssuedFileGrants([new IssuedFileGrant("a".repeat(32), "report.pdf", "application/pdf", 1204)], []));
  }

  public grantFilesAsync(moduleId: string, files: readonly File[], options: IFileGrantOptions): Promise<IssuedFileGrants> {
    this.calls.push(`grantFiles ${moduleId} ${files.map(t => t.name).join(",")} ${JSON.stringify(options)}`);
    return Promise.resolve(new IssuedFileGrants(files.map((t, index) => new IssuedFileGrant(String(index + 1).repeat(32), t.name, t.type, t.size)), []));
  }

  public discardFileGrants(grants: readonly string[]): void {
    this.calls.push(`discardFileGrants ${grants.map(t => t[0]).join(",")}`);
  }

  public showInDialogAsync(name: string, instance: string | null, title: string | null): Promise<void> {
    this.calls.push(`show ${name} ${instance ?? "-"} ${title ?? "-"}`);
    return Promise.resolve();
  }

  public confirmAsync(question: Confirmation, signal: AbortSignal): Promise<boolean> {
    this.calls.push(`confirm ${question.title}`);
    return new Promise(resolve => {
      this.answerQuestion = resolve;
      signal.addEventListener("abort", () => {
        this.calls.push(`close ${question.title}`);
        resolve(false);
      });
    });
  }

  public openDialog<T>(component: Type<T>, initialFocus?: string): IWindowDialog<T> {
    const index = ++this.dialogCount;
    this.calls.push(`dialog ${index} ${initialFocus ?? "-"}`);
    let resolveClosed: () => void = () => undefined;
    const closed = new Promise<void>(resolve => {
      resolveClosed = resolve;
    });
    return {
      componentRef: createComponent(component, { environmentInjector: TestBed.inject(EnvironmentInjector) }),
      closed,
      close: () => {
        this.calls.push(`close dialog ${index}`);
        resolveClosed();
      }
    };
  }

  public openBelowWindowRow<T>(context: IWindowPartContext, component: Type<T>): IWindowPalette<T> | null {
    const index = this.paletteContexts.push(context);
    this.calls.push(`palette ${index}`);
    if (this.isPaletteRefused)
      return null;
    let resolveClosed: () => void = () => undefined;
    const closed = new Promise<void>(resolve => {
      resolveClosed = resolve;
    });
    const componentRef = createComponent(component, { environmentInjector: TestBed.inject(EnvironmentInjector) });
    return new WindowPalette(componentRef, closed, () => {
      this.calls.push(`close palette ${index}`);
      resolveClosed();
    }, () => true);
  }

  public isCommandRegistered(name: string): boolean {
    return this.registered.has(name);
  }

  public findPlaceholderName(): string | null {
    return this.placeholderName;
  }

  public declaresDynamicMenuGroup(moduleId: string, group: string): boolean {
    return moduleId === "notes" && this.dynamicGroups.has(group);
  }

  public provideMenuGroup(group: string, provider: (context: JsonObject) => readonly MenuItem[]): () => void {
    this.providers.set(group, provider);
    return () => this.providers.delete(group);
  }

  public declaresMenuPlace(moduleId: string, place: string): boolean {
    return moduleId === "notes" && this.menuPlaces.has(place);
  }

  public provideMenuCount(place: string, provider: (context: JsonObject) => string | null): () => void {
    this.countProviders.set(place, provider);
    return () => this.countProviders.delete(place);
  }

  public declaresDynamicSetting(setting: string): boolean {
    return this.dynamicSettings.has(setting);
  }

  public provideSettingOptions(setting: string, provider: (values: JsonObject) => readonly SettingOption[] | null): () => void {
    this.optionProviders.set(setting, provider);
    return () => this.optionProviders.delete(setting);
  }

  public refreshSettingOptions(setting: string): void {
    this.calls.push(`refresh ${setting}`);
  }

  public declaresCheckedSetting(setting: string): boolean {
    return this.checkedSettings.has(setting);
  }

  public provideSettingCheck(setting: string, check: (value: string) => string | null): () => void {
    this.checks.set(setting, check);
    return () => this.checks.delete(setting);
  }

  public runCommandAsync(_moduleId: string, name: string, commandArguments: JsonValue): Promise<JsonValue> {
    this.calls.push(`run ${name}`);
    return Promise.resolve({ name, commandArguments });
  }

  public pasteAsync(moduleId: string): Promise<JsonValue> {
    this.calls.push(`paste ${moduleId}`);
    return Promise.resolve(null);
  }

  public findWindowCommand(event: KeyboardEvent): string | null {
    this.calls.push(`findWindowCommand ${event.key}`);
    return event.key === "k" ? "notes.find" : null;
  }

  public findWindowCommands(event: KeyboardEvent): readonly string[] {
    this.calls.push(`findWindowCommands ${event.key}`);
    return event.key === "k" ? ["notes.find"] : [];
  }

  public keyOf(name: string): Signal<ICommandKey | null> {
    this.calls.push(`keyOf ${name}`);
    return this.keys;
  }

  public postNotificationAsync(post: NotificationPost): Promise<NotificationReference> {
    this.calls.push(`post ${post.title}`);
    return Promise.resolve(new NotificationReference(post.key ?? String(this.calls.length), this.calls.length));
  }

  public showMomentaryNotification(post: NotificationPost): () => void {
    this.calls.push(`show ${post.title}`);
    return () => this.calls.push(`close ${post.title}`);
  }

  public dismissNotification(notification: NotificationReference): void {
    this.calls.push(`dismiss ${notification.id} ${String(notification.sequence)}`);
  }

  public readSetting(name: string): JsonValue | undefined {
    return name === "notes.missing" ? undefined : `${name} value`;
  }

  public readSettingAsync(name: string, scope: SettingScope | null): Promise<SettingEntry> {
    this.calls.push(`read ${name} ${scope?.id ?? "app"}`);
    return Promise.resolve(new SettingEntry(QualifiedName.parse(name), `${name} at ${scope?.id ?? "app"}`, !Object.isNull(scope)));
  }

  public writeSettingAsync(name: string, value: JsonValue, scope: SettingScope | null): Promise<void> {
    this.calls.push(`write ${name} ${JSON.stringify(value)} ${scope?.id ?? "app"}`);
    return Promise.resolve();
  }

  public resetSettingAsync(name: string, scope: SettingScope | null): Promise<void> {
    this.calls.push(`reset ${name} ${scope?.id ?? "app"}`);
    return Promise.resolve();
  }

  public onSettingChanged(listener: (change: SettingChange) => void): () => void {
    this.settingListeners.add(listener);
    return () => this.settingListeners.delete(listener);
  }

  public changeSetting(change: SettingChange): void {
    for (const listener of this.settingListeners)
      listener(change);
  }

  public declaresSetting(setting: string): boolean {
    return this.settings.has(setting);
  }

  public setSettingNote(setting: string, note: string | null, action: SettingNoteAction | null): void {
    this.calls.push(`note ${setting} ${note ?? "none"}${Object.isNull(action) ? String.empty : ` ${action.title} ${action.command}`}`);
  }

  public setViewBadge(view: string, badge: ViewBadge | null): void {
    this.calls.push(`badge ${view} ${badge?.count ?? "dot"} ${badge?.description ?? "none"}`);
  }

  public setTabWorking(tabKey: string, isWorking: boolean): void {
    this.calls.push(`working ${tabKey} ${isWorking}`);
  }

  public setTabWaiting(tabKey: string, isWaiting: boolean): void {
    this.calls.push(`waiting ${tabKey} ${isWaiting}`);
  }

  public setTabNote(tabKey: string, note: string | null): void {
    this.calls.push(`note ${tabKey} ${note ?? "none"}`);
  }

  public registerSelectionSource(element: HTMLElement, source: ISelectionSource): () => void {
    this.selectionSources.set(element, source);
    return () => this.selectionSources.delete(element);
  }

  public provideUndo(provider: IUndoProvider): () => void {
    this.undoProviders.push(provider);
    return () => this.calls.push("withdrawUndo");
  }

  public registerPathOpener(moduleId: string, open: (path: string) => void): () => void {
    this.pathOpeners.push(open);
    return () => this.calls.push(`withdrawPathOpener ${moduleId}`);
  }

  public refresh(): void {
    this.calls.push("refresh");
  }

  public publish(name: string, payload: JsonValue): void {
    for (const entry of this.listeners)
      if (entry.name === name)
        entry.listener(payload);
  }

  private static describePlace(place: DocumentPlace | ViewPlace): string {
    return place instanceof DocumentPlace
      ? `of document ${place.document} ${place.instance} ${place.place}`
      : `${place.view} ${place.instance ?? "-"} ${place.place}`;
  }
}
