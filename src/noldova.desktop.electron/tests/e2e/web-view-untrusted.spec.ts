/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { BuildVariantFixture } from "./fixtures/build-variant.fixture.ts";
import { expect, test as base } from "./fixtures/main-process-test.fixture.ts";
import { PageBridgeFixture } from "./fixtures/page-bridge.fixture.ts";
import { WebViewLocalFixture } from "./fixtures/web-view-local.fixture.ts";
import { WebViewUntrustedFixture } from "./fixtures/web-view-untrusted.fixture.ts";

const test = base.extend<{ local: WebViewLocalFixture; untrusted: WebViewUntrustedFixture; permissionsModule: string | null; keepsConnectionsApart: boolean }>({
  permissionsModule: [null, { option: true }],
  keepsConnectionsApart: [true, { option: true }],
  untrusted: async ({}, use) => {
    await using untrusted = await WebViewUntrustedFixture.openAsync();
    await use(untrusted);
  },
  mainProcessArguments: async ({ permissionsModule, keepsConnectionsApart, untrusted }, use) => {
    await BuildVariantFixture.changeProductAndDeclarationsAsync(t => JSON.stringify({ ...JSON.parse(t), browserModule: "pages", ...permissionsModule === null ? {} : { permissionsModule } }),
      t => t.replace(/("partitionConnections":\s*)true/g, `$1${keepsConnectionsApart}`));
    await use(untrusted.arguments);
  },
  local: async ({ mainProcess, untrusted }, use) => {
    await using local = await WebViewLocalFixture.openAsync(mainProcess);
    await untrusted.listenAsync(mainProcess.window);
    await use(local);
    mainProcess.acceptFailures(/Failed to load URL: \S+ with error: ERR_CERT_|--trace-warnings/);
  }
});

const { PRINTER, ROUTER, STRICT } = WebViewUntrustedFixture;

test("the person opens a printer's page though its certificate isn't trusted, and it stays marked", async ({ local, untrusted, mainProcess }) => {
  const [view, other] = [String(await local.view.getAttribute("data-view")), String(await local.newTab.getAttribute("data-view"))];
  const address = untrusted.addressOf(PRINTER, "/panel");

  await local.openForPersonAsync(address);
  await expect.poll(() => untrusted.readLastAsync("LoadFailed", view)).toMatchObject({ address, certificate: "Untrusted", id: "1" });
  expect(await untrusted.readLastAsync("LoadFailed", view)).not.toHaveProperty("isStrict");
  expect(untrusted.takeAsked()).toEqual([]);

  expect(await untrusted.openAnywayAsync(mainProcess, view, "1")).toBe(true);
  await expect.poll(() => untrusted.readLastAsync("State", view)).toMatchObject({ address, title: PRINTER, isLoading: false, isUntrusted: true });
  expect(await local.runAsync("document.body.textContent")).toBe(`Panel of ${PRINTER}`);
  expect(untrusted.takeAsked()).toEqual([`${PRINTER}/panel`]);
  expect(await untrusted.openAnywayAsync(mainProcess, view, "1")).toBe(false);

  const failures = await untrusted.countFailuresAsync();
  expect(await local.readPictureAsync(untrusted.addressOf(PRINTER, "/own.svg"))).toBe("shown");
  expect(await local.readPictureAsync(untrusted.addressOf(ROUTER, "/other.svg"))).toBe("blocked");
  expect(await local.runAsync(`new Promise(resolve => { const socket = new WebSocket("${untrusted.addressOf(PRINTER, "/socket").replace("https:", "wss:")}"); socket.onclose = () => resolve("closed"); })`)).toBe("closed");
  expect(untrusted.takeAsked()).toEqual([`${PRINTER}/own.svg`]);

  const count = await untrusted.countEventsAsync();
  await local.actForPersonAsync("Reload");
  await expect.poll(() => untrusted.readLoadAsync(view, count)).toMatchObject({ address, isUntrusted: true });
  expect(untrusted.takeAsked()).toEqual([`${PRINTER}/panel`]);
  await local.openForPersonAsync(`${local.siteOrigin}/`);
  await expect(local.view).toHaveText("Site");
  expect(await untrusted.readLastAsync("State", view)).not.toHaveProperty("isUntrusted");
  expect(await local.readPictureAsync(untrusted.addressOf(PRINTER, "/from-site.svg"))).toBe("blocked");
  await local.actForPersonAsync("Back");
  await expect.poll(() => untrusted.readLastAsync("State", view)).toMatchObject({ address, isLoading: false, isUntrusted: true });
  await local.openForPersonInBothAsync(address, untrusted.addressOf(PRINTER, "/second"));
  await expect.poll(() => untrusted.readLastAsync("State", other)).toMatchObject({ address: untrusted.addressOf(PRINTER, "/second"), isLoading: false, isUntrusted: true });
  expect(await untrusted.countFailuresAsync()).toBe(failures);
  expect(untrusted.plainConnectionCount).toBe(0);
  await mainProcess.checkpointAsync("web-view-untrusted");
});

test("a site that forbids such a certificate has no way on, and asking the engine for that sends nothing", async ({ local, untrusted, mainProcess }) => {
  const view = String(await local.view.getAttribute("data-view"));
  const address = untrusted.addressOf(STRICT, "/panel");

  await local.openForPersonAsync(address);

  await expect.poll(() => untrusted.readLastAsync("LoadFailed", view)).toMatchObject({ address, certificate: "Untrusted", isStrict: true });
  expect(await untrusted.readLastAsync("LoadFailed", view)).not.toHaveProperty("id");
  expect(await untrusted.openAnywayAsync(mainProcess, view, "1")).toBe(false);
  for (const path of ["/second", "/third", "/fourth"]) {
    await local.openForPersonAsync(untrusted.addressOf(STRICT, path));
    await expect.poll(() => untrusted.readLastAsync("LoadFailed", view), path).toMatchObject({ address: untrusted.addressOf(STRICT, path), isStrict: true });
  }
  expect(untrusted.takeAsked()).toEqual([]);
  expect(untrusted.plainConnectionCount).toBe(0);
  await mainProcess.checkpointAsync("web-view-untrusted-strict");
});

test.describe("when no module keeps the sites' connections apart", () => {
  test.use({ keepsConnectionsApart: false });

  test.beforeEach(async ({ local, untrusted, mainProcess }) => {
    const view = String(await local.view.getAttribute("data-view"));
    await local.openForPersonAsync(untrusted.addressOf(PRINTER, "/panel"));
    await expect.poll(() => untrusted.readLastAsync("LoadFailed", view)).toMatchObject({ id: "1" });
    expect(await untrusted.openAnywayAsync(mainProcess, view, "1")).toBe(true);
    await expect.poll(() => untrusted.readLastAsync("State", view)).toMatchObject({ title: PRINTER, isLoading: false, isUntrusted: true });
    expect(await local.readPictureAsync(untrusted.addressOf(PRINTER, "/own.svg"))).toBe("shown");
    expect(untrusted.takeAsked()).toEqual([`${PRINTER}/panel`, `${PRINTER}/own.svg`]);
  });

  test("another site's picture, frame and request don't reach the site the person opened", async ({ local, untrusted, mainProcess }) => {
    await local.openForPersonAsync(`${local.siteOrigin}/`);
    await expect(local.view).toHaveText("Site");
    expect(await untrusted.countConnectionsAsync()).toBeGreaterThan(0);

    expect(await local.readPictureAsync(untrusted.addressOf(PRINTER, "/from-site.svg"))).toBe("blocked");
    await untrusted.addFrameAsync(mainProcess, untrusted.addressOf(PRINTER, "/framed"));
    expect(await local.runAsync(`fetch(${JSON.stringify(untrusted.addressOf(PRINTER, "/sent"))}, { method: "POST", mode: "no-cors" }).then(() => "sent", () => "blocked")`)).toBe("blocked");
    expect(untrusted.takeAsked()).toEqual([]);
    await mainProcess.checkpointAsync("web-view-untrusted-other-site");
  });

  test("a pop-up doesn't open the site the person opened", async ({ local, untrusted, mainProcess }) => {
    const address = untrusted.addressOf(PRINTER, "/pop-up");
    await untrusted.watchNewPagesAsync(mainProcess);
    expect(await untrusted.countConnectionsAsync()).toBeGreaterThan(0);

    await local.openPopUpAsync(address);

    await expect.poll(() => untrusted.readFailedPagesAsync(mainProcess)).toContain(address);
    expect(untrusted.takeAsked()).toEqual([]);
    expect(mainProcess.acceptFailures(/^main: \S+ Web view \d+ opened a pop-up for a page's popup request on the person's press$|Failed to load URL: \S+\/pop-up with error: ERR_BLOCKED_BY_CLIENT$/)).not.toEqual([]);
    await mainProcess.checkpointAsync("web-view-untrusted-pop-up");
  });

  for (const way of ["every site", "that site"])
    test(`the site asks again on a reload right after the choices of ${way} were cleared`, async ({ local, untrusted, mainProcess }) => {
      const view = String(await local.view.getAttribute("data-view"));
      const address = untrusted.addressOf(PRINTER, "/panel");
      expect(await untrusted.countConnectionsAsync()).toBeGreaterThan(0);

      expect(await untrusted.forgetAsync(mainProcess, way === "every site" ? null : new URL(address).origin)).toBe(true);
      await local.actForPersonAsync("Reload");

      await expect.poll(() => untrusted.readLastAsync("LoadFailed", view)).toMatchObject({ address, certificate: "Untrusted", id: "2" });
      expect(untrusted.takeAsked()).toEqual([]);
      await mainProcess.checkpointAsync("web-view-untrusted-cleared");
    });
});

test.describe("in an app with agents", () => {
  test.use({ permissionsModule: "notes" });

  test("a page whose certificate isn't trusted has no way on", async ({ local, untrusted, mainProcess }) => {
    const view = String(await local.view.getAttribute("data-view"));
    const address = untrusted.addressOf("127.0.0.1", "/panel");
    await PageBridgeFixture.payloadAsync(mainProcess.window, "pages.allow", [new URL(address).origin]);

    await local.openForPersonAsync(address);

    await expect.poll(() => untrusted.readLastAsync("LoadFailed", view)).toMatchObject({ address });
    expect(await untrusted.readLastAsync("LoadFailed", view)).not.toHaveProperty("certificate");
    expect(await untrusted.openAnywayAsync(mainProcess, view, "1")).toBe(false);
    expect(untrusted.takeAsked()).toEqual([]);
    await mainProcess.checkpointAsync("web-view-untrusted-agents");
  });
});
