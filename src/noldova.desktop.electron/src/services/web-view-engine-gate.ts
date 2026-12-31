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
    if (Object.isString(value))
      return WebViewLogins.hideIn(value);
    if (Object.isFunction(value))
      return (...values: unknown[]): unknown => this.give(this.attempt(() => Reflect.apply(value, undefined, values.map(t => this.take(t)))));
    if (!Object.isObject(value) || ArrayBuffer.isView(value))
      return value;
    if (Array.isArray(value))
      return value.filter(t => !this.isProtocol || !WebViewLogins.isHeaderEntry(t)).map(t => this.give(t));
    if (value instanceof Promise)
      return value.then(t => this.give(t), (error: unknown) => Promise.reject(this.give(error)));
    if (value instanceof Error)
      return WebViewEngineGate.clean(value);
    if (value instanceof WebViewHistory)
      return WebViewLogins.hideHistory(value);
    return Object.isPlainObject(value) ? this.copy(value) : this.show(value);
  }

  private copy(value: object): object {
    const shown = {};
    for (const name of Object.getOwnPropertyNames(value)) {
      const item: unknown = Reflect.get(value, name);
      const field = WebViewLogins.hideIn(name);
      const isTaken = field !== name && (Object.hasOwn(value, field) || Object.hasOwn(shown, field));
      if (!isTaken && !(this.isProtocol && WebViewLogins.isHeader(name, item)))
        Object.defineProperty(shown, field, { value: this.giveField(name, item), enumerable: Object.getOwnPropertyDescriptor(value, name)?.enumerable === true, configurable: true, writable: true });
    }
    return shown;
  }

  private giveField(name: string, value: unknown): unknown {
    if (this.isProtocol)
      return name === Resources.requestHeadersTextField && Object.isString(value) ? WebViewLogins.hideIn(WebViewLogins.hideHeader(value)) : this.give(value);
    return Resources.returnedHeaderFields.includes(name) ? value : this.give(value);
  }

  private show(value: object): unknown {
    const known = this.shown.get(value);
    if (!Object.isUndefined(known))
      return known;
    const shown = new Proxy(value, { get: (target, name) => this.read(target, name, this) });
    this.shown.set(value, shown);
    return shown;
  }

  private static clean(error: Error): Error {
    for (const name of Object.getOwnPropertyNames(error)) {
      const text: unknown = Reflect.get(error, name);
      if (Object.isString(text))
        Reflect.set(error, name, WebViewLogins.hideIn(text));
    }
    return error;
  }
}
