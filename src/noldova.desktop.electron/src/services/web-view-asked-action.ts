/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { WebViewAction } from "@noldova/desktop.protocol";

import type { WebViewNavigationPolicy } from "../models/web-view-navigation-policy.js";

export class WebViewAskedAction {
  public readonly action: WebViewAction;
  public readonly policy: WebViewNavigationPolicy;
  public readonly isPersons: boolean;
  public readonly number: number;
  public readonly isOvertaken: () => boolean;
  public hasWaited: boolean = false;

  public constructor(action: WebViewAction, policy: WebViewNavigationPolicy, isPersons: boolean, number: number, isOvertaken: () => boolean) {
    this.action = action;
    this.policy = policy;
    this.isPersons = isPersons;
    this.number = number;
    this.isOvertaken = isOvertaken;
  }
}
