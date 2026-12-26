/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { expect, test } from "./fixtures/main-process-test.fixture.ts";
import { PageBridgeFixture } from "./fixtures/page-bridge.fixture.ts";
import { WebViewFormsFixture } from "./fixtures/web-view-forms.fixture.ts";

test.describe("taking pages out of kept web view sessions", () => {
  test.use({ mainProcessArguments: process.platform === "linux" ? ["--password-store=gnome-libsecret"] : [] });

  let forms: WebViewFormsFixture;

  test.beforeEach(async ({ mainProcess }) => {
    forms = await WebViewFormsFixture.startAsync(mainProcess);
    await forms.sessions.standInAsync();
    await forms.sessions.showTwoPagesAsync();
    expect(await forms.sessions.isProtectedAsync(), "This system protects no secrets, so nothing is kept.").toBe(true);
  });

  test.afterEach(async () => {
    await forms.sessions.stopAsync();
  });

  const followAsync = async (url: string): Promise<void> => {
    await forms.sessions.runAsync(`setTimeout(() => { location.href = ${JSON.stringify(url)}; }), null`);
    await expect.poll(() => forms.sessions.runAsync("location.href + document.readyState").catch(() => String.empty)).toBe(`${url}complete`);
  };

  test("a site that stands only in Back leaves nothing in the file, neither after the open view saves again nor after a restart", async ({ mainProcess }) => {
    const { origin, otherOrigin } = forms.sessions;
    const gone = new URL(otherOrigin).host;
    await forms.showAsync("plain");
    await forms.writeNoteAsync("kept words");
    await expect.poll(() => forms.readStatesAsync()).toContain("kept words");
    await followAsync(`${otherOrigin}/form/plain?gone`);
    await forms.writeNoteAsync("gone words");
    await expect.poll(() => forms.readStatesAsync()).toContain("gone words");
    await followAsync(`${origin}/form/plain?last`);
    await forms.writeNoteAsync("last words");
    await expect.poll(() => forms.readStatesAsync()).toContain("last words");
    expect((await forms.readStatesAsync()).split("|").at(-1), "The last page's state doesn't name the page it came from, so this test shows less than it says.").toContain(gone);

    await PageBridgeFixture.payloadAsync(mainProcess.window, "pages.forget", { hosts: [gone] });

    const expectGoneAsync = async (): Promise<void> => {
      expect(await forms.readFileAsync()).not.toContain(gone);
      const states = await forms.readStatesAsync();
      expect(states).toContain("kept words");
      expect(states).not.toContain(gone);
      expect(states).not.toContain("gone words");
    };
    await expectGoneAsync();
    await forms.sessions.navigateAsync("third");
    await expect(forms.sessions.title).toHaveText("Third");
    await expect.poll(() => forms.readFileAsync()).toContain("/third");
    await expectGoneAsync();
    await mainProcess.reopenAsync();
    await forms.sessions.waitForViewsAsync();
    await PageBridgeFixture.payloadAsync(mainProcess.window, "pages.forget", { addresses: [`${origin}/second`] });
    expect(await forms.readFileAsync()).not.toContain("/second");
    await forms.sessions.openAsync("first");
    await expect(forms.sessions.title).toHaveText("Third");
    expect(await forms.sessions.readPagesAsync()).toEqual(["/first", "/form/plain", "/form/plain", "/third"]);
    await expectGoneAsync();
    await mainProcess.checkpointAsync("web-view-removal");
  });

  test("a page that was open while its site was taken out leaves nothing in the file by moving within itself", async ({ mainProcess }) => {
    const { origin, otherOrigin } = forms.sessions;
    const gone = new URL(origin).host;
    await expect.poll(() => forms.sessions.listAsync()).toHaveLength(1);
    await PageBridgeFixture.payloadAsync(mainProcess.window, "pages.forget", { hosts: [gone] });
    await forms.sessions.runAsync("history.pushState(null, '', '/moved'), null");
    await expect.poll(() => forms.sessions.runAsync("location.pathname")).toBe("/moved");

    await followAsync(`${otherOrigin}/form/plain?later`);
    await expect.poll(() => forms.sessions.listAsync()).toHaveLength(1);

    const file = await forms.readFileAsync();
    expect(file).toContain("/form/plain?later");
    expect(file).not.toContain("/moved");
    expect(file).not.toContain(gone);
  });

  test("the page a view shows, and everything of a profile, take the whole session with them", async ({ mainProcess }) => {
    await expect.poll(() => forms.sessions.listAsync()).toHaveLength(1);
    await PageBridgeFixture.payloadAsync(mainProcess.window, "pages.forget", { addresses: [`${forms.sessions.origin}/second`] });
    expect(await forms.sessions.listAsync()).toEqual([]);

    await forms.sessions.navigateAsync("third");
    await expect(forms.sessions.title).toHaveText("Third");
    await expect.poll(() => forms.sessions.listAsync()).toHaveLength(1);
    expect(await forms.readFileAsync()).not.toContain("/second");
    await PageBridgeFixture.payloadAsync(mainProcess.window, "pages.forget", null);
    expect(await forms.sessions.listAsync()).toEqual([]);

    await mainProcess.reopenAsync();
    expect(await forms.sessions.listAsync()).toEqual([]);
  });
});
