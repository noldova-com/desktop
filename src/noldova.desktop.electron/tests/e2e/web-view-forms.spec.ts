/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */
import "@noldova/context.core";

import { expect, test } from "./fixtures/main-process-test.fixture.ts";
import { WebViewFormsFixture } from "./fixtures/web-view-forms.fixture.ts";

const card = "4111 1111 1111 1111";
const inShadow = "document.getElementById('host')?.shadowRoot?.querySelector('input')";

test.describe("form text of web views that keep their session", () => {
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

  const expectDroppedAsync = async (page: string, text: string): Promise<void> => {
    await expect.poll(() => forms.readKeptAsync(page)).toBe("no state");
    expect(await forms.readStatesAsync()).not.toContain(text);
  };

  for (const [kind, page, text] of [
    ["a password", "login", "hunter2-long"], ["a password shown as text before it was typed", "shown", "hunter2-long"],
    ["a card number in a field that says so", "card", "4111"], ["a card number in any field", "digits", `Pay with ${card} please`],
    ["a security code", "code", "123"], ["a one-time code", "once", "918273"], ["a masked text", "masked", "hunter2-long"],
    ["a card number in a frame", "frame", card], ["a card number in a frame of another site", "other", card],
    ["a card number in a frame a script wrote", "written", card], ["a card number in a page that wrote itself anew", "rewritten", card]
  ] as const) {
    test(`a page where a person typed ${kind} keeps none of its form text`, async () => {
      await forms.showAsync(page);
      await forms.writeNoteAsync("first words");
      await expect.poll(() => forms.readKeptAsync(page)).toContain("first words");

      await forms.enterAsync(text);
      await forms.writeNoteAsync(" and more");

      await expectDroppedAsync(page, text);
    });
  }

  for (const [kind, page, fill] of [
    ["a card number over four fields", "split", null], ["a code in one-digit boxes", "boxes", "secret.value = '7'"],
    ["a card number", "digits", `secret.value = "${card}"`], ["a password it then shows in a new field", "replaced", "setTimeout(() => { secret.value = 'hunter2-long'; }, 3500)"]
  ] as const) {
    test(`a page whose script filled in ${kind} keeps none of its form text`, async () => {
      await forms.showAsync(page);
      if (!Object.isNull(fill)) {
        await expect.poll(() => forms.readKeptAsync(page)).toContain("state ");
        await forms.sessions.runAsync(`${fill}, null`);
      }

      await expect.poll(async () => {
        await forms.writeNoteAsync("w");
        return forms.readKeptAsync(page);
      }, { intervals: [500] }).toBe("no state");
    });
  }

  test("a custom form element keeps the page's text only while its open root shows a field without a secret", async ({ mainProcess }) => {
    await forms.showAsync("tidy");
    await forms.writeNoteAsync("first words");
    await expect.poll(() => forms.readKeptAsync("tidy")).toContain("first words");

    await forms.showAsync("closed");
    await forms.writeNoteAsync("other words");
    await expectDroppedAsync("closed", "other words");

    await forms.showAsync("open");
    await expect.poll(() => forms.readKeptAsync("open")).toContain("state ");
    await forms.enterAsync("hunter2-long", inShadow);
    await expect.poll(async () => {
      await forms.writeNoteAsync("w");
      return forms.readKeptAsync("open");
    }, { intervals: [500] }).toBe("no state");
    await mainProcess.checkpointAsync("web-view-forms-open-root");
  });

  test("a custom form element with an editable area keeps none of the page's text", async () => {
    await forms.showAsync("editor");
    await forms.enterAsync(card, "document.getElementById('host')?.shadowRoot?.querySelector('div')");
    await forms.writeNoteAsync("other words");

    await expectDroppedAsync("editor", card);
  });

  test("a password shown by a press in a custom form element before it is typed counts as one", async () => {
    await forms.showAsync("peeked");
    await forms.pressInShadowAsync("button");
    await expect.poll(() => forms.sessions.runAsync(`${inShadow}.type`)).toBe("text");
    await forms.enterAsync("hunter2-long", inShadow);
    await forms.writeNoteAsync("other words");

    await expectDroppedAsync("peeked", "hunter2-long");
  });

  test("a frame whose window a script touched before it loaded keeps none of the page's text", async () => {
    await forms.showAsync("touched");
    expect(await forms.runInFramesAsync("globalThis.isEarly === true"), "The engine gave the loaded page a window of its own.").toContain(true);
    await forms.writeNoteAsync("other words");

    await expectDroppedAsync("touched", "other words");
  });

  test("a page keeps its text while its script adds and removes frames, and loses it once a frame of its own is removed", async () => {
    await forms.showAsync("ads");
    await forms.writeNoteAsync("first words");
    await expect.poll(() => forms.readKeptAsync("ads")).toContain("first words");

    await forms.showAsync("removed");
    await forms.writeNoteAsync("other words");
    await expectDroppedAsync("removed", "other words");
  });

  for (const target of ["", "target"]) {
    const place = target.length === 0 ? "page" : "frame";
    test(`a ${place} that a form's POST loaded keeps no request with a password, and one it was sent on to with a GET keeps its text`, async () => {
      const sendAsync = async (address: string): Promise<void> => {
        await forms.showAsync("send");
        await expect.poll(() => forms.readKeptAsync("send")).toContain("state ");
        await forms.sessions.runAsync(`secret.value = "hunter2-long", send.target = "${target}", send.action = "${address}", send.submit(), null`);
      };
      const page = target.length === 0 ? "plain" : "send";

      for (const address of ["/form/plain", "/again"]) {
        await sendAsync(address);
        await expect.poll(async () => {
          await forms.writeNoteAsync("w");
          return forms.readKeptAsync(page);
        }, { intervals: [500] }).toBe("no state");
        expect(await forms.readStatesAsync()).not.toContain("hunter2-long");
      }
      if (target.length === 0) {
        await sendAsync("/see-other");
        await expect(forms.sessions.title).toHaveText("plain");
        await forms.writeNoteAsync("after it");
        await expect.poll(() => forms.readKeptAsync("plain")).toContain("after it");
      }
    });
  }

  test("a card number typed just before the page is left, by a link, by Back or by a quit, is never written", async ({ mainProcess }) => {
    for (const leave of ["location.href = '/form/plain'", "location.href = document.getElementById('slow').href", "history.back()"]) {
      await forms.showAsync("links");
      await forms.writeNoteAsync("first words");
      await expect.poll(() => forms.readKeptAsync("links")).toContain("first words");
      await forms.enterAsync(card);
      await forms.sessions.runAsync(`${leave}, null`);
      if (leave.includes("slow")) {
        await expect.poll(() => forms.readKeptAsync("links")).not.toContain("first words");
        forms.answerSlow();
      }
      await expect(forms.sessions.title).not.toHaveText("links", { timeout: 15_000 });
      await forms.writeNoteAsync("w").catch(() => undefined);
      await expect.poll(() => forms.readKeptAsync("links")).not.toContain("first words");
      expect(await forms.readKeptAsync("links")).not.toContain("4111");
    }

    await forms.showAsync("links");
    await forms.writeNoteAsync("last words");
    await expect.poll(() => forms.readKeptAsync("links")).toContain("last words");
    await forms.enterAsync(card);
    await mainProcess.reopenAsync();
    expect(await forms.readKeptAsync("links")).toBe("no state");
    await forms.sessions.waitForViewsAsync();
    await forms.sessions.openAsync("first");
    await expect(forms.sessions.title).toHaveText("links");
    expect(await forms.sessions.runAsync("note.value + secret.value")).toBe(String.empty);
  });

  test("a link the server answers without a page doesn't end the watch over the page that stays", async () => {
    await forms.showAsync("links");
    await forms.writeNoteAsync("first words");
    await expect.poll(() => forms.readKeptAsync("links")).toContain("first words");

    await forms.sessions.runAsync("stay.click(), null");
    await forms.enterAsync(card);
    await forms.writeNoteAsync("w");

    await expectDroppedAsync("links", card);
  });

  test("the page states in a file from before the rule are dropped when it is read, and the addresses stay", async ({ mainProcess }) => {
    await forms.showAsync("plain");
    await forms.writeNoteAsync("first words");
    await expect.poll(() => forms.readKeptAsync("plain")).toContain("first words");
    const { version, ...older } = JSON.parse(await forms.readFileAsync());
    await mainProcess.reopenAsync();
    await forms.writeFileAsync(JSON.stringify(older));
    await mainProcess.reopenAsync();

    await forms.sessions.waitForViewsAsync();
    await forms.sessions.openAsync("first");

    expect(version).toBe(1);
    await expect(forms.sessions.title).toHaveText("plain");
    expect(await forms.sessions.runAsync("note.value")).toBe(String.empty);
    expect(await forms.sessions.readPagesAsync()).toEqual(["/first", "/second", "/form/plain"]);
  });
});
