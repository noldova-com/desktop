/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { DOCUMENT } from "@angular/common";
import { DestroyRef, Injectable, type Signal, type WritableSignal, inject, signal, untracked } from "@angular/core";

import { EditAction } from "@noldova/desktop.protocol";

import type { ISelectionSource } from "../interfaces/i-selection-source.js";
import { EditTarget } from "../models/edit-target.js";
import { PageSelection } from "../models/page-selection.js";
import { Resources } from "../../resources.js";
import { WindowDocumentsService } from "./window-documents.service.js";

@Injectable({ providedIn: "root" })
export class EditTargetService {
  private readonly document: Document = inject(DOCUMENT);
  private readonly targetValue: WritableSignal<EditTarget | null> = signal(null);
  private readonly sources: Map<HTMLElement, ISelectionSource> = new Map();
  private readonly sourceElement: WritableSignal<HTMLElement | null> = signal(null, { equal: () => false });
  private readonly focusedElement: WritableSignal<HTMLElement | null> = signal(null);
  private readonly hasPageSelectionValue: WritableSignal<boolean> = signal(!Object.isNull(PageSelection.in(this.document)));
  private readonly hasFocusValue: WritableSignal<boolean> = signal(this.document.hasFocus());
  private selected: Document = this.document;

  public readonly target: Signal<EditTarget | null> = this.targetValue.asReadonly();
  public readonly hasFocus: Signal<boolean> = this.hasFocusValue.asReadonly();

  public constructor() {
    const listening = new AbortController();
    const options: AddEventListenerOptions = { capture: true, signal: listening.signal };
    this.document.addEventListener(Resources.focusInEvent, event => untracked(() => this.follow(event.target)), options);
    this.document.addEventListener(Resources.focusOutEvent, event => untracked(() => this.keep(event.target, event.relatedTarget)), options);
    this.document.addEventListener(Resources.mouseDownEvent, event => untracked(() => this.leaveWebView(event.target)), options);
    this.document.defaultView?.addEventListener(Resources.windowFocusEvent, () => untracked(() => this.hasFocusValue.set(true)), { signal: listening.signal });
    this.document.defaultView?.addEventListener(Resources.windowBlurEvent, () => untracked(() => this.leaveWindow()), { signal: listening.signal });
    const stop = inject(WindowDocumentsService).follow((document, signal) =>
      document.addEventListener(Resources.selectionChangeEvent, () => untracked(() => this.followPageSelection(document)), { capture: true, signal }));
    inject(DestroyRef).onDestroy(() => {
      stop();
      listening.abort();
    });
  }

  public isEditFocused(): boolean {
    this.sourceElement();
    const element = this.focusedElement();
    return !Object.isNull(element) && element.isConnected &&
      (EditTarget.isEditable(element) || element.localName === Resources.webViewElement || !Object.isNull(this.sourceOf(element)));
  }

  public pasteTarget(): HTMLElement | null {
    if (!this.document.hasFocus() && this.document.activeElement !== this.focusedElement())
      this.follow(this.document.activeElement);
    const element = this.focusedElement();
    if (!Object.isNull(element) && EditTarget.isEditable(element) && element !== this.targetValue()?.element)
      this.follow(element);
    if (Object.isNull(element) || !element.isConnected)
      return null;
    return element.localName === Resources.webViewElement || element === this.targetValue()?.element && this.canRun(EditAction.Paste) ? element : null;
  }

  public holdTarget(): EditTarget | null {
    const target = this.targetValue();
    return !Object.isNull(target) && this.document.activeElement === target.element ? EditTarget.capture(target.element, this.document) : target;
  }

  public registerSource(element: HTMLElement, source: ISelectionSource): () => void {
    this.sources.set(element, source);
    if (element.contains(this.document.activeElement))
      this.sourceElement.set(element);
    return () => {
      if (this.sources.get(element) !== source)
        return;
      this.sources.delete(element);
      this.sourceElement.update(t => t);
    };
  }

  public sourceOf(element: Node): HTMLElement | null {
    return [...this.sources.keys()].filter(t => t.contains(element)).reduce<HTMLElement | null>((t, u) => Object.isNull(t) || t.contains(u) ? u : t, null);
  }

  public get pageSelection(): PageSelection | null {
    return PageSelection.in(this.selected);
  }

  public copyInLayer(): boolean {
    return this.selected !== this.document && this.selected.execCommand(Resources.copyEvent);
  }

  public followPageSelection(document: Document): void {
    this.selected = Object.isNull(PageSelection.in(document)) ? this.document : document;
    this.hasPageSelectionValue.set(!Object.isNull(this.pageSelection));
  }

  public hasPageSelection(): boolean {
    const source = this.sourceElement();
    const focused = this.focusedElement();
    const isElsewhere = !Object.isNull(focused) && (focused.localName === Resources.webViewElement || source?.contains(focused) === true);
    return this.hasPageSelectionValue() && !isElsewhere;
  }

  public readSelection(): string | null {
    const source = this.focusedSource();
    return Object.isNull(source) || !source.hasSelection() ? null : source.readSelection();
  }

  public canRun(action: EditAction): boolean {
    if (action === EditAction.Copy && (this.hasPageSelection() || this.focusedSource()?.hasSelection() === true))
      return true;
    const target = this.targetValue();
    if (Object.isNull(target) || !target.element.isConnected)
      return false;
    switch (action) {
      case EditAction.Copy:
        return target.hasSelection;
      case EditAction.Cut:
        return target.hasSelection && target.isWritable;
      case EditAction.SelectAll:
        return true;
      default:
        return target.isWritable;
    }
  }

  public async restoreAsync(): Promise<boolean> {
    await Promise.resolve();
    const target = this.targetValue();
    return !Object.isNull(target) && target.element.isConnected && target.restore(this.document);
  }

  public async runInFieldAsync(field: EditTarget, runAsync: () => Promise<boolean>): Promise<boolean> {
    await new Promise(resolve => setTimeout(resolve));
    const focused = this.document.activeElement;
    const previous = focused instanceof HTMLElement ? EditTarget.capture(focused, this.document) : null;
    if (!field.element.isConnected || !field.isWritable || !field.restore(this.document))
      return false;
    if (field.isWritable)
      return await runAsync();
    if (previous?.restore(this.document) !== true)
      field.element.blur();
    return false;
  }

  private follow(element: EventTarget | null): void {
    if (!(element instanceof HTMLElement))
      return;
    if (this.isTransient(element)) {
      if (EditTarget.isEditable(element))
        this.focusedElement.set(element);
      return;
    }
    this.focusedElement.set(element);
    this.sourceElement.set(this.sourceOf(element));
    this.targetValue.set(EditTarget.isEditable(element) ? EditTarget.capture(element, this.document) : null);
  }

  private leaveWindow(): void {
    this.hasFocusValue.set(false);
    const active = this.document.activeElement;
    if (active?.localName === Resources.webViewElement)
      this.follow(active);
  }

  private leaveWebView(pressed: EventTarget | null): void {
    if (this.focusedElement()?.localName === Resources.webViewElement && pressed instanceof Element && !this.isTransient(pressed))
      this.focusedElement.set(null);
  }

  private isTransient(element: Element): boolean {
    return element.ownerDocument !== this.document || !Object.isNull(element.closest(Resources.transientFocusSelector));
  }

  private keep(element: EventTarget | null, next: EventTarget | null): void {
    if (Object.isNull(next) && element === this.focusedElement())
      this.focusedElement.set(null);
    const sourceElement = this.sourceElement();
    if (!Object.isNull(sourceElement) && element instanceof Node && sourceElement.contains(element))
      this.sourceElement.update(t => t);
    const target = this.targetValue();
    if (!Object.isNull(target) && element === target.element)
      this.targetValue.set(EditTarget.capture(target.element, this.document));
  }

  private focusedSource(): ISelectionSource | null {
    const element = this.sourceElement();
    return Object.isNull(element) || !element.isConnected ? null : this.sources.get(element) ?? null;
  }
}
