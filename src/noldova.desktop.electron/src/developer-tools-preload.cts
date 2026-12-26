/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import electron = require("electron");

class DeveloperToolsPreload {
  private static readonly FONTS_CHANNEL: string = "desktop:developerToolsFonts";

  public static addFonts(): void {
    const fonts: unknown = electron.ipcRenderer.sendSync(DeveloperToolsPreload.FONTS_CHANNEL);
    if (!Array.isArray(fonts))
      return;
    for (const font of fonts) {
      if (typeof font !== "object" || font === null || !("family" in font) || !("weight" in font) || !("style" in font) || !("bytes" in font))
        continue;
      const { family, weight, style, bytes } = font;
      if (typeof family !== "string" || typeof weight !== "string" || typeof style !== "string" || !(bytes instanceof Uint8Array))
        continue;
      const face = new FontFace(family, new Uint8Array(bytes), { weight, style });
      document.fonts.add(face);
      void face.load().catch(() => undefined);
    }
  }
}

DeveloperToolsPreload.addFonts();
