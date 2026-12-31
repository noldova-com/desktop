/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { BuildVariantFixture } from "./fixtures/build-variant.fixture.ts";
import { expect, test as base } from "./fixtures/main-process-test.fixture.ts";
import type { MainProcessFixture } from "./fixtures/main-process.fixture.ts";
import { MicrophoneFixture } from "./fixtures/microphone.fixture.ts";

const test = base.extend<{ microphoneModule: string | null; microphone: MicrophoneFixture }>({
  microphoneModule: [MicrophoneFixture.receiver, { option: true }],
  mainProcessDataFiles: MicrophoneFixture.keptYes(),
  mainProcessArguments: async ({ microphoneModule }, use) => {
    if (microphoneModule !== null)
      await BuildVariantFixture.changeProductAsync(t => JSON.stringify({ ...JSON.parse(t), microphoneModule }));
    await use([MicrophoneFixture.madeUpSound]);
  },
  microphone: async ({ mainProcess }, use) => {
    await expect(mainProcess.window.locator("[data-fixture-content=notes-list]")).toBeVisible();
    await use(new MicrophoneFixture(mainProcess));
  }
});

const ends: Readonly<Record<string, (microphone: MicrophoneFixture, mainProcess: MainProcessFixture) => Promise<unknown>>> = {
  Stop: microphone => microphone.stopAsync(),
  "a reload of the window": (_microphone, mainProcess) => mainProcess.window.reload(),
  "hiding the window": (_microphone, { application, window }) => application.browserWindow(window).then(t => t.evaluate(u => u.hide())),
  "minimizing the window": (_microphone, { application, window }) => application.browserWindow(window).then(t => t.evaluate(u => u.minimize())),
  "another window in front": (_microphone, { application }) => application.evaluate(({ BrowserWindow }) => {
    new BrowserWindow({ width: 300, height: 200, title: "Other" }).focus();
  }),
  "a locked screen": (_microphone, { application }) => application.evaluate(({ powerMonitor }) => powerMonitor.emit("lock-screen")),
  "a computer that goes to sleep": (_microphone, { application }) => application.evaluate(({ powerMonitor }) => powerMonitor.emit("suspend"))
};

test.describe("the microphone of an app that names its receiver", () => {
  test.skip(process.platform === "linux", "Linux tells the app of no locked screen for sure, so the microphone stays off there.");

  test("a press on the named button brings the sound to the named part, and neither the window's page nor the page that listens gets anything else", async ({ mainProcess, microphone }) => {
    expect(await microphone.readHeardAsync("started")).toBe(0);
    await microphone.startAsync();
    await expect.poll(() => microphone.readHeardAsync("loudest")).toBeGreaterThan(0);

    const own = await mainProcess.window.evaluate(() => navigator.mediaDevices.getUserMedia({ audio: true }).then(() => "given", t => t.name));
    const asked = [];
    for (const code of ["navigator.mediaDevices.getUserMedia({ video: true })", "navigator.mediaDevices.getUserMedia({ audio: true, video: true })",
      "navigator.mediaDevices.getDisplayMedia({ video: true })", "navigator.clipboard.readText()"])
      asked.push(await microphone.askInListenerAsync(code));
    await microphone.pressAsync();

    expect(own).toBe("NotAllowedError");
    expect(asked).not.toContain("given");
    expect(asked).not.toContain(undefined);
    expect(await microphone.countListenersAsync()).toBe(1);
    expect(await microphone.readHeardAsync("started")).toBe(1);
    await microphone.stopAsync();
    await expect.poll(() => microphone.readStateAsync()).toBe("Off");
    expect(mainProcess.acceptFailures(MicrophoneFixture.closedLine)).toHaveLength(1);
  });

  for (const [name, endAsync] of Object.entries(ends))
    test(`${name} closes the real microphone, no sound arrives after it, and a new press starts it again`, async ({ mainProcess, microphone }) => {
      expect(await microphone.readHeardAsync("started")).toBe(0);
      await microphone.startAsync();
      await expect.poll(() => microphone.readHeardAsync("pieces")).toBeGreaterThan(0);

      await endAsync(microphone, mainProcess);

      await expect.poll(() => microphone.countListenersAsync()).toBe(0);
      await expect.poll(() => microphone.readHeardAsync("ended")).toBe(1);
      const pieces = await microphone.readHeardAsync("pieces");
      expect(await microphone.readStateAsync()).toBe("Off");
      await microphone.startAsync();
      expect(await microphone.readHeardAsync("started")).toBe(2);
      expect(await microphone.readHeardAsync("late")).toBe(0);
      expect(pieces).toBeGreaterThan(0);
      await microphone.stopAsync();
      await expect.poll(() => microphone.readHeardAsync("ended")).toBe(2);
      expect(mainProcess.acceptFailures(MicrophoneFixture.closedLine)).toHaveLength(2);
    });
});

test.describe("the microphone of an app that names no receiver", () => {
  test.use({ microphoneModule: null });

  test("a press opens nothing", async ({ microphone }) => {
    await microphone.bringInFrontAsync();
    await microphone.placeAsync();
    await microphone.pressAsync();

    expect(await microphone.countListenersAsync()).toBe(0);
    expect(await microphone.readStateAsync()).toBeNull();
  });
});
