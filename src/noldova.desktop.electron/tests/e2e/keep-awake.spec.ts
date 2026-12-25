/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { KeepAwakeFixture } from "./fixtures/keep-awake.fixture.ts";
import { expect, test } from "./fixtures/main-process-test.fixture.ts";
import { MainProcessFixture } from "./fixtures/main-process.fixture.ts";
import { StartupsFixture } from "./fixtures/startups.fixture.ts";

test("a module's ask holds idle sleep off until it ends, and the hold ends with the runtime and follows the asks of the runtime after a restart",
  async ({ mainProcess }) => {
    await StartupsFixture.watchAsync(mainProcess.window);
    const before = await KeepAwakeFixture.isHeldAsync(mainProcess);

    await KeepAwakeFixture.runAsync(mainProcess, "clock.keepAwake");
    await KeepAwakeFixture.waitHeldAsync(mainProcess, true);
    await KeepAwakeFixture.runAsync(mainProcess, "clock.keepAwake");
    await KeepAwakeFixture.runAsync(mainProcess, "clock.letSleep");
    await KeepAwakeFixture.waitHeldAsync(mainProcess, false);
    await KeepAwakeFixture.runAsync(mainProcess, "clock.keepAwake");
    await KeepAwakeFixture.waitHeldAsync(mainProcess, true);
    mainProcess.acceptRuntimeEnds();
    await MainProcessFixture.stopRuntimeAsync(mainProcess.dataDirectory);
    await KeepAwakeFixture.waitHeldAsync(mainProcess, false);

    await KeepAwakeFixture.runAsync(mainProcess, "clock.keepAwake");
    await StartupsFixture.waitForReconnectionsAsync(mainProcess.window, 1);
    await KeepAwakeFixture.waitHeldAsync(mainProcess, true);
    await KeepAwakeFixture.runAsync(mainProcess, "clock.letSleep");
    await KeepAwakeFixture.waitHeldAsync(mainProcess, false);

    expect(before).toBe(false);
    await mainProcess.checkpointAsync("keep-awake-after-restart");
  });
