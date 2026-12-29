/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";

import { test as base } from "./main-process-test.fixture.ts";
import { SystemMouse } from "./system-mouse.ts";

export const test = base.extend<{ systemMouse: SystemMouse }>({
  systemMouse: async ({ mainProcess }, use) => {
    const mouse = new SystemMouse(mainProcess);
    try {
      await mouse.borrowAsync();
      await use(mouse);
    }
    finally {
      await mouse.giveBackAsync();
    }
  }
});
