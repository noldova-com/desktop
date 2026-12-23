/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { RememberedPermission } from "./remembered-permission.js";

export class RememberedQuestion {
  public readonly module: string;
  public readonly action: string;
  public readonly subject: string | null;
  public readonly scope: string;

  public constructor(module: string, action: string, subject: string | null, scope: string) {
    this.module = module;
    this.action = action;
    this.subject = subject;
    this.scope = scope;
  }

  public get key(): string {
    return JSON.stringify([this.module, this.action, this.subject, this.scope]);
  }

  public isAnsweredBy(answer: RememberedPermission): boolean {
    return answer.module === this.module && answer.action === this.action && answer.subject === this.subject && answer.scope === this.scope;
  }
}
