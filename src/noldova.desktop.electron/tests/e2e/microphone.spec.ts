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
import { MicrophonePageFixture } from "./fixtures/microphone-page.fixture.ts";
import { MicrophoneFixture } from "./fixtures/microphone.fixture.ts";

const test = base.extend<{ microphoneModule: string | null; microphone: MicrophoneFixture }>({
  microphoneModule: [MicrophoneFixture.receiver, { option: true }],
  mainProcessArguments: async ({ microphoneModule }, use) => {
    if (microphoneModule !== null)
      await BuildVariantFixture.changeProductAsync(t => JSON.stringify({ ...JSON.parse(t), microphoneModule }));
    await use([MicrophoneFixture.madeUpSound]);
  },
  microphone: async ({ mainProcess }, use) => {
    await MicrophoneFixture.allowAsync(mainProcess);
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
  "a computer that goes to sleep": (_microphone, { application }) => application.evaluate(({ powerMonitor }) => powerMonitor.emit("suspend")),
  "five minutes": microphone => microphone.passTimeLimitAsync()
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
      await microphone.holdTimeLimitAsync();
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

  for (const [name, isPageOnly] of [["closing the window that started it", false], ["the end of that window's page", true]] as const)
    test(`${name} closes the real microphone, as another window sees, and a press there starts it again`, async ({ mainProcess, microphone }) => {
      await mainProcess.stopTracingAsync();
      expect(await microphone.readHeardAsync("started")).toBe(0);
      const other = await microphone.openOtherAsync();
      await other.startAsync();
      await expect.poll(() => microphone.readHeardAsync("pieces")).toBeGreaterThan(0);
      expect(await microphone.readStateAsync()).toBe("Elsewhere");

      await (isPageOnly ? other.endWindowPageAsync() : other.closeWindowAsync());

      await expect.poll(() => microphone.countListenersAsync()).toBe(0);
      await expect.poll(() => microphone.readHeardAsync("ended")).toBe(1);
      const pieces = await microphone.readHeardAsync("pieces");
      expect(await microphone.readStateAsync()).toBe("Off");
      await microphone.bringInFrontAsync();
      expect(await microphone.readHeardAsync("pieces")).toBe(pieces);
      await microphone.startAsync();
      expect(await microphone.readHeardAsync("started")).toBe(2);
      expect(await microphone.readHeardAsync("late")).toBe(0);
      await microphone.stopAsync();
      await expect.poll(() => microphone.readHeardAsync("ended")).toBe(2);
      expect(mainProcess.acceptFailures(MicrophoneFixture.closedLine)).toHaveLength(2);
      expect(mainProcess.acceptFailures(/^main: \S+ The (?:window's page stopped|person chose Reload)/)).toHaveLength(isPageOnly ? 2 : 0);
    });

  test("a part that stops receiving closes the real microphone, and a new press starts it once the part receives again", async ({ mainProcess, microphone }) => {
    expect(await microphone.readHeardAsync("started")).toBe(0);
    await microphone.startAsync();
    await expect.poll(() => microphone.readHeardAsync("pieces")).toBeGreaterThan(0);

    await microphone.stopHearingAsync();

    await expect.poll(() => microphone.countListenersAsync()).toBe(0);
    expect(await microphone.readStateAsync()).toBe("Off");
    const pieces = await microphone.readHeardAsync("pieces");
    await microphone.bringInFrontAsync();
    expect(await microphone.readHeardAsync("pieces")).toBe(pieces);
    await microphone.startAsync();
    expect(await microphone.readHeardAsync("started")).toBe(2);
    await expect.poll(() => microphone.readHeardAsync("pieces")).toBeGreaterThan(pieces);
    await microphone.stopAsync();
    await expect.poll(() => microphone.readHeardAsync("ended")).toBe(1);
    expect(mainProcess.acceptFailures(MicrophoneFixture.closedLine)).toHaveLength(2);
  });

  test("a web view's page without a grant of its own stays refused before and while the app listens, and one the person allowed gets its own", async ({ mainProcess, microphone }) => {
    expect(await microphone.readHeardAsync("started")).toBe(0);
    await using page = await MicrophonePageFixture.openAsync(mainProcess);

    await page.askAsync();
    await page.dismissAsync();
    await expect.poll(() => page.readAnswerAsync()).toBe("NotAllowedError");
    await microphone.startAsync();
    await page.askAsync();
    await page.dismissAsync();
    await expect.poll(() => page.readAnswerAsync()).toBe("NotAllowedError");
    expect(await microphone.readStateAsync()).toBe("Listening");
    await page.allowAsync();
    await page.askAsync();
    await expect.poll(() => page.readAnswerAsync()).toBe("given");

    expect(await microphone.countListenersAsync()).toBe(1);
    await microphone.stopAsync();
    await expect.poll(() => microphone.readStateAsync()).toBe("Off");
    expect(mainProcess.acceptFailures(MicrophoneFixture.closedLine)).toHaveLength(1);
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
