/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

describe("The test server's connections", () => {
  it("are kept for 10 minutes by the server the test page loads from, so the browser opens no new one between spec files", async () => {
    const response = await fetch(location.href, { cache: "no-store" });

    expect([response.ok, response.headers.get("keep-alive")]).toEqual([true, "timeout=600"]);
  });
});
