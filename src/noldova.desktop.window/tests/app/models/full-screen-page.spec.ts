/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { FullScreenPage } from "../../../src/app/models/full-screen-page";

describe("FullScreenPage", () => {
  it("keeps its view and its site", () => {
    const page = new FullScreenPage("7", "example.com");

    expect([page.view, page.site]).toEqual(["7", "example.com"]);
  });

  it.each([
    ["https://example.com", "example.com"],
    ["http://localhost:4200", "localhost:4200"],
    ["file://", "This page"],
    ["no address", "This page"],
    [null, "This page"]
  ])("names the site of the origin %s as %s", (origin, site) => {
    expect(FullScreenPage.siteOf(origin)).toBe(site);
  });
});
