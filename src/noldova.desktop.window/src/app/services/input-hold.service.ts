/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Injectable, type Signal, type WritableSignal, computed, effect, inject, signal, untracked } from "@angular/core";

import "@noldova/context.core";
import { ModuleState } from "@noldova/desktop.protocol";

import { HeldFocus } from "../models/held-focus.js";
import { InputHold } from "../models/input-hold.js";
import { Resources } from "../../resources.js";
import { ModuleStatusService } from "./module-status.service.js";
import { PreloadBridgeService } from "./preload-bridge.service.js";
import { UnsavedTextsService } from "./unsaved-texts.service.js";
import { WindowDocumentsService } from "./window-documents.service.js";

@Injectable({ providedIn: "root" })
export class InputHoldService {
  private readonly bridge: PreloadBridgeService = inject(PreloadBridgeService);
  private readonly statuses: ModuleStatusService = inject(ModuleStatusService);
  private readonly unsaved: UnsavedTextsService = inject(UnsavedTextsService);
  private readonly documents: WindowDocumentsService = inject(WindowDocumentsService);
  private readonly focuses: Map<Document, HeldFocus> = new Map();
  private readonly askers: Set<object> = new Set();
  private readonly lifted: (() => void)[] = [];
  private readonly hold: WritableSignal<InputHold> = signal(new InputHold(false, []));
  private limit: ReturnType<typeof setTimeout> | undefined;
  private reading: Promise<void> | null = null;
  private isTold: boolean = false;
  private dispatchKey: (event: KeyboardEvent) => boolean = () => false;

  public readonly isHeld: Signal<boolean> = computed(() => this.hold().isHeld || this.hold().moduleIds.length > 0);

  public constructor() {
    effect(() => {
      const { isHeld, moduleIds } = this.hold();
      if (!isHeld && moduleIds.length > 0 && !this.statuses.modules().some(t => t.state === ModuleState.Active && moduleIds.includes(t.id)))
        untracked(() => this.receive(new InputHold(false, [])));
    });
  }

  public listen(): () => void {
    const stopDocuments = this.documents.follow((document, stopped) => this.follow(document, stopped));
    const stopHolds = this.bridge.onHoldInput(t => this.receive(t));
    return () => {
      stopHolds();
      this.receive(new InputHold(false, []));
      stopDocuments();
      this.focuses.clear();
    };
  }

  public loadAsync(): Promise<void> {
    this.reading ??= this.readAsync();
    return this.reading;
  }

  public async startTurnOffAsync(moduleIds: ReadonlySet<string>): Promise<boolean> {
    const ids = [...moduleIds];
    if (!await this.bridge.startTurnOffAsync(ids))
      return false;
    this.receive(new InputHold(true, ids));
    return true;
  }

  public isTurningOff(moduleId: string): boolean {
    return this.hold().moduleIds.includes(moduleId);
  }

  public passKeysTo(dispatch: (event: KeyboardEvent) => boolean): void {
    this.dispatchKey = dispatch;
  }

  public watchText(): void {
    this.lifted.push(this.unsaved.onRegistered(t => {
      if (this.isTurningOff(t))
        this.bridge.noteLateText();
    }));
    this.apply();
  }

  public setAsking(asker: object, isAsking: boolean): void {
    if (isAsking)
      this.askers.add(asker);
    else
      this.askers.delete(asker);
    this.apply();
  }

  private async readAsync(): Promise<void> {
    try {
      const hold = await this.bridge.readInputHoldAsync();
      if (!this.isTold)
        this.receive(hold);
      this.watchText();
    }
    catch (error) {
      this.reading = null;
      throw error;
    }
  }

  private receive(hold: InputHold): void {
    clearTimeout(this.limit);
    this.isTold = true;
    this.hold.set(hold);
    if (!hold.isHeld && hold.moduleIds.length > 0)
      this.limit = setTimeout(() => this.receive(new InputHold(false, [])), Resources.partsGoneLimit);
    this.apply();
  }

  private apply(): void {
    const isHeld = untracked(this.isHeld);
    const isInert = isHeld && this.askers.size === 0;
    for (const [document, focus] of this.focuses) {
      if (isInert && !document.body.inert)
        focus.take();
      document.body.inert = isInert;
      if (!isHeld)
        focus.giveBack(true);
    }
    if (!isHeld)
      for (const act of this.lifted.splice(0))
        act();
  }

  private follow(document: Document, signal: AbortSignal): void {
    const view = document.defaultView;
    view?.addEventListener(Resources.keyDownEvent, event => {
      if (document.body.inert) {
        event.stopImmediatePropagation();
        if (!this.dispatchKey(event))
          event.preventDefault();
      }
    }, { capture: true, signal });
    view?.addEventListener(Resources.pointerDownEvent, () => {
      if (document.body.inert)
        this.bridge.showTurnOff();
    }, { capture: true, signal });
    this.focuses.set(document, new HeldFocus(document.body));
    this.apply();
  }
}
