/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { JsonReader } from "@noldova/context.json";
import { WebViewKeyAccount } from "@noldova/desktop.protocol";

export class HeardKeyEvent {
  private static readonly REQUESTED: string = "SecurityKeyRequested";

  private readonly accounts: ReadonlyMap<string, string>;
  public readonly view: string;
  public readonly id: string;
  public readonly text: string;

  public constructor(json: string) {
    const event = JsonReader.parse(json);
    const details = event.readObject("details");
    this.view = event.readString("view");
    this.id = details.readString("id");
    if (event.readString("kind") !== HeardKeyEvent.REQUESTED) {
      this.accounts = new Map();
      this.text = "ended";
      return;
    }
    const accounts = details.readValue("accounts");
    this.accounts = new Map((Array.isArray(accounts) ? accounts : []).map(t => WebViewKeyAccount.fromJson(t)).map(t => [t.name, t.id]));
    this.text = [details.readString("origin"), details.readNullableString("frameOrigin"), ...this.accounts.keys()].filter(t => !Object.isNull(t)).join(" ");
  }

  public findAccount(name: string): string | null {
    return this.accounts.get(name) ?? null;
  }
}
