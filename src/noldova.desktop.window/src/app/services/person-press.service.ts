/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { DOCUMENT } from "@angular/common";
import { ApplicationRef, DestroyRef, Injectable, inject } from "@angular/core";

import "@noldova/context.core";
import { QualifiedName } from "@noldova/desktop.protocol";

import { EditTarget } from "../models/edit-target.js";
import { PersonPress } from "../models/person-press.js";
import { Resources } from "../../resources.js";

@Injectable({ providedIn: "root" })
export class PersonPressService {
  private readonly document: Document = inject(DOCUMENT);
  private readonly application: ApplicationRef = inject(ApplicationRef);
  private readonly listening: AbortController = new AbortController();
  private press: PersonPress | null = null;
  private clickingKey: string | null = null;

  public constructor() {
    this.follow(this.document);
    inject(DestroyRef).onDestroy(() => this.listening.abort());
  }

  public follow(document: Document): void {
    const options: AddEventListenerOptions = { capture: true, signal: this.listening.signal };
    document.addEventListener(Resources.clickEvent, event => this.followClick(event), options);
    document.addEventListener(Resources.keyDownEvent, event => this.followKey(event), options);
    document.addEventListener(Resources.keyUpEvent, event => this.followRelease(event), options);
  }

  public ownerOf(element: Element): string | null {
    const near = element.closest(Resources.pressOwnerSelector);
    if (Object.isNull(near))
      return null;
    const owner = near.getAttribute(Resources.pressOwnerAttribute) ?? near.getAttribute(Resources.partOwnerAttribute);
    if (!Object.isNull(owner))
      return owner;
    const trigger = this.triggerOf(near);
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
    if (!event.isTrusted)
      return;
    const isFromKey = event.detail === 0 && !Object.isNull(this.clickingKey);
    if (this.clickingKey === Resources.spaceKey)
      this.clickingKey = null;
    if (!isFromKey)
      this.noteOn(event);
  }

  private followKey(event: KeyboardEvent): void {
    if (!event.isTrusted || event.isComposing)
      return;
    const isActivating = Resources.activatingKeys.includes(event.key);
    if (isActivating)
      this.clickingKey = event.key;
    if (!event.repeat && (isActivating && !PersonPressService.isTyping(event) || PersonPressService.isShortcut(event)))
      this.noteOn(event);
  }

  private followRelease(event: KeyboardEvent): void {
    if (event.isTrusted && event.key === this.clickingKey && (event.key !== Resources.spaceKey || PersonPressService.isTyping(event)))
      this.clickingKey = null;
  }

  private triggerOf(menu: Element): Element | null {
    const selector = Resources.formatMenuTrigger(menu.id);
    return menu.ownerDocument.querySelector(selector) ?? this.document.querySelector(selector);
  }

  private noteOn(event: Event): void {
    const element = PersonPressService.elementOf(event);
    const menu = element?.closest(Resources.openMenuSelector) ?? null;
    if (!Object.isNull(menu) && Object.isNull(this.triggerOf(menu)))
      this.application.tick();
    this.note(Object.isNull(element) ? null : this.ownerOf(element));
  }

  private static elementOf(event: Event): Element | null {
    return event.composedPath().find(t => t instanceof Element) ?? null;
  }

  private static isTyping(event: KeyboardEvent): boolean {
    const element = PersonPressService.elementOf(event);
    return element instanceof HTMLElement && EditTarget.isEditable(element);
  }

  private static isShortcut(event: KeyboardEvent): boolean {
    if (Resources.modifierKeys.includes(event.key))
      return false;
    return Resources.functionKeyPattern.test(event.key) || (event.ctrlKey || event.metaKey) && !event.getModifierState(Resources.altGraphKey);
  }
}
