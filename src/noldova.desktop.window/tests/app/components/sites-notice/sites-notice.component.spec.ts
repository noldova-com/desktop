/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { ErrorHandler } from "@angular/core";
import { type ComponentFixture, TestBed } from "@angular/core/testing";

import { DefaultTheme, ThemeMode } from "@noldova/ui.components.angular";
import { AppearanceFixture } from "@noldova/ui.components.angular/testing";

import { SitesNoticeComponent } from "../../../../src/app/components/sites-notice/sites-notice.component";
import { BuildTokens } from "../../../../src/app/models/build-tokens";
import { DomFixture } from "../../../fixtures/dom.fixture";
import { PreloadBridgeFixture } from "../../../fixtures/preload-bridge.fixture";

describe("SitesNoticeComponent", () => {
  const releases = "https://github.com/example/sample/releases/latest";
  let bridge: PreloadBridgeFixture;
  let errors: unknown[];

  beforeEach(() => {
    bridge = PreloadBridgeFixture.install();
    errors = [];
    TestBed.configureTestingModule({ providers: [{ provide: ErrorHandler, useValue: { handleError: (error: unknown) => errors.push(error) } }] });
  });

  afterEach(() => {
    PreloadBridgeFixture.remove();
    AppearanceFixture.reset();
  });

  async function renderAsync(offersDebianPackage: boolean, address: string | null = releases): Promise<ComponentFixture<SitesNoticeComponent>> {
    TestBed.overrideProvider(BuildTokens.about, { useValue: { description: null, website: null, releases: address, licenses: null, logo: null } });
    const fixture = TestBed.createComponent(SitesNoticeComponent);
    fixture.componentRef.setInput("offersDebianPackage", offersDebianPackage);
    await fixture.whenStable();
    return fixture;
  }

  function buttons(fixture: ComponentFixture<SitesNoticeComponent>): readonly HTMLButtonElement[] {
    return [...DomFixture.host(fixture).querySelectorAll("button")];
  }

  function read(fixture: ComponentFixture<SitesNoticeComponent>): readonly string[] {
    return [...DomFixture.host(fixture).querySelectorAll("h2, p, button")].map(t => t.textContent.trim());
  }

  it("names what is missing and offers the Debian package first on a system that installs one", async () => {
    const fixture = await renderAsync(true);
    const [install, open] = buttons(fixture);
    install?.click();
    open?.click();

    expect(DomFixture.host(fixture).getAttribute("role")).toBe("region");
    expect(DomFixture.host(fixture).getAttribute("aria-label")).toBe("Sites can't open safely in this copy");
    expect(read(fixture)).toEqual([
      "Sites can't open safely in this copy",
      "Your system doesn't let Noldova Desktop Sample use the protection that keeps harmful pages away from your files.",
      "Install the Debian package instead. It has this protection.",
      "Get the Debian package",
      "Open sites anyway"
    ]);
    expect([bridge.links, bridge.webViewCalls, errors]).toEqual([[releases], ["open sites"], []]);
  });

  it("says which system setting helps on a system without Debian packages, and offers no package", async () => {
    const fixture = await renderAsync(false);

    expect(read(fixture).slice(2)).toEqual([
      "To turn the protection on, allow unprivileged user namespaces in your system's settings, then start Noldova Desktop Sample again.",
      "Open sites anyway"
    ]);
  });

  it("covers what lies under it in light and dark", async () => {
    const fixture = await renderAsync(true);
    const panel = DomFixture.host(fixture).querySelector<HTMLElement>(".nol-sites-notice");
    const colors = [ThemeMode.Light, ThemeMode.Dark].map(t => {
      AppearanceFixture.apply(DefaultTheme.theme, t, 13);
      return Object.isNull(panel) ? null : getComputedStyle(panel).backgroundColor;
    });

    expect(colors).toEqual(["rgb(255, 255, 255)", "rgb(31, 31, 31)"]);
  });

  it("offers no package for an app that names no releases, and passes on a link that fails to open", async () => {
    const unnamed = await renderAsync(true, null);
    const labels = buttons(unnamed).map(t => t.textContent.trim());
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ providers: [{ provide: ErrorHandler, useValue: { handleError: (error: unknown) => errors.push(error) } }] });
    const failure = new Error("The link did not open.");
    vi.spyOn(bridge, "openLink").mockRejectedValue(failure);
    const fixture = await renderAsync(true);
    buttons(fixture)[0]?.click();
    await vi.waitFor(() => expect(errors).toEqual([failure]));

    expect(labels).toEqual(["Open sites anyway"]);
  });
});
