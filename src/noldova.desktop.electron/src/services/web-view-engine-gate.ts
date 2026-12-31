/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";

import { WebViewHistory } from "../models/web-view-history.js";
import { Resources } from "../resources.js";
import { WebViewLogins } from "./web-view-logins.js";

export class WebViewEngineGate {
  private readonly isOpen: boolean;
  private readonly isProtocol: boolean;
  private readonly shown: WeakMap<object, unknown> = new WeakMap();
  private readonly heard: WeakMap<object, unknown> = new WeakMap();

  public constructor(isOpen: boolean, isProtocol: boolean = false) {
    this.isOpen = isOpen;
    this.isProtocol = isProtocol;
  }

  public hide(address: string): string {
    return this.isOpen ? WebViewLogins.withoutLogin(address) : address;
  }

  public guard<T extends object>(source: T): T {
    if (!this.isOpen)
      return source;
    const protocol = new WebViewEngineGate(true, true);
    return new Proxy(source, { get: (target, name) => this.read(target, name, name === Resources.debuggerMember ? protocol : this) });
  }

  private read(source: object, name: string | symbol, gate: WebViewEngineGate): unknown {
    const member: unknown = gate.attempt(() => Reflect.get(source, name, source));
    if (!Object.isFunction(member))
      return gate.give(member);
    if (Object.isString(name) && Resources.wholeEngineMembers.includes(name))
      return (...values: unknown[]): unknown => gate.passWhole(gate.attempt(() => Reflect.apply(member, source, values)));
    return (...values: unknown[]): unknown => gate.give(gate.attempt(() => Reflect.apply(member, source, values.map(t => gate.take(t)))));
  }

  private attempt(run: () => unknown): unknown {
    try {
      return run();
    }
    catch (error) {
      throw this.give(error);
    }
  }

  private passWhole(value: unknown): unknown {
    return value instanceof Promise ? value.catch((error: unknown) => Promise.reject(this.give(error))) : value;
  }

  private take(value: unknown): unknown {
    if (!Object.isFunction(value))
      return value;
    const known = this.heard.get(value);
    if (!Object.isUndefined(known))
      return known;
    const hear = (...values: unknown[]): unknown => Reflect.apply(value, undefined, values.map(t => this.give(t)));
    this.heard.set(value, hear);
    return hear;
  }

  private give(value: unknown): unknown {
    return this.attempt(() => this.giveClean(value));
  }

  private giveClean(value: unknown): unknown {
    if (Object.isString(value))
      return this.clean(value);
    if (Object.isFunction(value))
      return (...values: unknown[]): unknown => this.give(this.attempt(() => Reflect.apply(value, undefined, values.map(t => this.take(t)))));
    if (!Object.isObject(value) || ArrayBuffer.isView(value))
      return value;
    if (Array.isArray(value))
      return (this.isProtocol ? WebViewLogins.withoutHeaders(value) : value).map(t => this.give(t));
    if (value instanceof Promise)
      return value.then(t => this.give(t), (error: unknown) => Promise.reject(this.give(error)));
    if (value instanceof Error)
      return this.cleanError(value);
    if (value instanceof WebViewHistory)
      return WebViewLogins.hideHistory(value);
    return Object.isPlainObject(value) ? this.copy(value) : this.show(value);
  }

  private copy(value: object): object {
    const shown = {};
    if (this.isProtocol && WebViewLogins.isHeaderEntry(value))
      return shown;
    for (const name of Object.getOwnPropertyNames(value)) {
      const item: unknown = Reflect.get(value, name);
      const field = this.clean(name);
      const isUnsafe = field !== name && (field.length === 0 || Object.hasOwn(value, field) || Object.hasOwn(shown, field));
      if (!isUnsafe && !(this.isProtocol && WebViewLogins.isHeader(name, item)))
        Object.defineProperty(shown, field, { value: !this.isProtocol && Resources.returnedHeaderFields.includes(name) ? item : this.give(item), enumerable: Object.getOwnPropertyDescriptor(value, name)?.enumerable === true, configurable: true, writable: true });
    }
    return shown;
  }

  private show(value: object): unknown {
    const known = this.shown.get(value);
    if (!Object.isUndefined(known))
      return known;
    const shown = new Proxy(value, { get: (target, name) => this.read(target, name, this) });
    this.shown.set(value, shown);
    return shown;
  }

  private clean(text: string): string {
    return WebViewLogins.hideIn(this.isProtocol ? WebViewLogins.hideHeader(text) : text);
  }

  private cleanError(error: Error): Error {
    for (const name of Object.getOwnPropertyNames(error)) {
      const text: unknown = Reflect.get(error, name);
      if (Object.isString(text))
        Reflect.set(error, name, this.clean(text));
    }
    return error;
  }
}
