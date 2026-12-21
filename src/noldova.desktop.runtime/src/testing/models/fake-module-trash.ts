/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Fake } from "@noldova/desktop.protocol/testing";

import type { IModuleTrash } from "../../interfaces/i-module-trash.js";

export class FakeModuleTrash extends Fake<IModuleTrash> implements IModuleTrash {
  public readonly moveAsync: IModuleTrash["moveAsync"] = (...args) => this.respondAsync("moveAsync", args, this.answers.moveAsync);
}
