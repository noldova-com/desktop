/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { DOCUMENT } from "@angular/common";
import { DestroyRef, Injectable, inject } from "@angular/core";

import "@noldova/context.core";
import { QualifiedName } from "@noldova/desktop.protocol";

import { EditTarget } from "../models/edit-target.js";
import { PersonPress } from "../models/person-press.js";
import { Resources } from "../../resources.js";

@Injectable({ providedIn: "root" })
export class PersonPressService {
  private readonly document: Document = inject(DOCUMENT);
  private press: PersonPress | null = null;
  private isClickDue: boolean = false;

  public constructor() {
    const listening = new AbortController();
    const options: AddEventListenerOptions = { capture: true, signal: listening.signal };
    this.document.addEventListener(Resources.clickEvent, event => this.followClick(event), options);
    this.document.addEventListener(Resources.keyDownEvent, event => this.followKey(event), options);
    inject(DestroyRef).onDestroy(() => listening.abort());
  }

  public ownerOf(element: Element): string | null {
    const near = element.closest(Resources.pressOwnerSelector);
    if (Object.isNull(near))
      return null;
    const owner = near.getAttribute(Resources.pressOwnerAttribute) ?? near.getAttribute(Resources.partOwnerAttribute);
    if (!Object.isNull(owner))
      return owner;
    const trigger = this.document.querySelector(Resources.formatMenuTrigger(near.id));
    return Object.isNull(trigger) || near.contains(trigger) ? null : this.ownerOf(trigger);
  }

  public note(owner: string | null): void {
    this.press = new PersonPress(owner, performance.now() + Resources.personPressTimeout);
  }

  public noteCommand(name: string): void {
    this.note(QualifiedName.find(name)?.owner ?? null);
  }

  public take(owner: string): boolean {
    const press = this.press;
    if (press?.owner !== owner)
      return false;
    this.press = null;
    return performance.now() <= press.until;
  }

  private followClick(event: MouseEvent): void {
    const isFromKey = event.detail === 0 && this.isClickDue;
    this.isClickDue = false;
    if (event.isTrusted && !isFromKey)
      this.noteOn(event.target);
  }

  private followKey(event: KeyboardEvent): void {
    if (!event.isTrusted || event.repeat || event.isComposing)
      return;
    const isActivating = Resources.activatingKeys.includes(event.key) && !PersonPressService.isTyping(event.target);
    this.isClickDue = isActivating;
    if (isActivating || PersonPressService.isShortcut(event))
      this.noteOn(event.target);
  }

  private noteOn(target: EventTarget | null): void {
    this.note(target instanceof Element ? this.ownerOf(target) : null);
  }

  private static isTyping(target: EventTarget | null): boolean {
    return target instanceof HTMLElement && EditTarget.isEditable(target);
  }

  private static isShortcut(event: KeyboardEvent): boolean {
    if (Resources.modifierKeys.includes(event.key))
      return false;
    return Resources.functionKeyPattern.test(event.key) || (event.ctrlKey || event.metaKey) && !event.getModifierState(Resources.altGraphKey);
  }
}
