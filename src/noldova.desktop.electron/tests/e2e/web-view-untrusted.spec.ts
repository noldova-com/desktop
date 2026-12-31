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

const test = base.extend<{ local: WebViewLocalFixture; untrusted: WebViewUntrustedFixture; permissionsModule: string | null }>({
  permissionsModule: [null, { option: true }],
  untrusted: async ({}, use) => {
    await using untrusted = await WebViewUntrustedFixture.openAsync();
    await use(untrusted);
  },
  mainProcessArguments: async ({ permissionsModule, untrusted }, use) => {
    await BuildVariantFixture.changeProductAsync(t => JSON.stringify({ ...JSON.parse(t), browserModule: "pages", ...permissionsModule === null ? {} : { permissionsModule } }));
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

  await local.actForPersonAsync("Reload");
  await expect.poll(() => untrusted.takeAsked()).toEqual([`${PRINTER}/panel`]);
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
