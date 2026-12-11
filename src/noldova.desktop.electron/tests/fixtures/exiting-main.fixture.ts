/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { app } from "electron";

process.stderr.write("exiting main started\n", () => {
  app.exit(3);
});
