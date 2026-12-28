/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { writeFile } from "node:fs/promises";

import { app, BrowserWindow } from "electron";

const page = String(process.argv.at(-2));
const result = String(process.argv.at(-1));

void app.whenReady().then(async () => {
  const window = new BrowserWindow({ show: false });
  await window.loadFile(page);
  window.show();
  await writeFile(result, window.isVisible() ? window.webContents.getTitle() : "hidden");
  app.quit();
}).catch(() => app.exit(1));
