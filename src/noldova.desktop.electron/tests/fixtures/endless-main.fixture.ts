/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { app } from "electron";

process.stderr.write("endless main started\n");
void app.whenReady().then(() => {
  process.stderr.write("endless main ready\n");
});
