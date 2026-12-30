/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: ".",
  projects: process.platform === "win32"
    ? [{ name: "first start", testMatch: "first-start.setup.ts", timeout: 240_000 }, { name: "", testMatch: "**/*.spec.ts", dependencies: ["first start"] }]
    : [{ testMatch: "**/*.spec.ts" }],
  outputDir: "../../../../_build/ui/results",
  timeout: 60000,
  expect: {
    timeout: 20000
  },
  retries: 0,
  workers: 1,
  fullyParallel: false,
  forbidOnly: true,
  globalSetup: "./fixtures/run-setup.ts",
  globalTeardown: "./fixtures/run-teardown.ts",
  reporter: [
    ["list", { printFailuresInline: true }],
    ["html", { outputFolder: "../../../../_build/ui/report", open: "never" }],
    ["json", { outputFile: "../../../../_build/ui/report.json" }]
  ]
});
