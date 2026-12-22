/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Fake } from "@noldova/desktop.protocol/testing";

import type { IAppUpdates } from "../../interfaces/i-app-updates.js";

export class FakeAppUpdates extends Fake<IAppUpdates> implements IAppUpdates {
  private readonly changed: Set<() => void> = new Set<() => void>();

  public readonly onChanged: IAppUpdates["onChanged"] = listener => this.listen("onChanged", [listener], this.changed, listener);

  public get isPreparing(): boolean {
    return this.propertyOf("isPreparing", this.answers.isPreparing);
  }

  public raiseChanged(): void {
    this.raiseLive(this.changed, t => t());
  }
}
