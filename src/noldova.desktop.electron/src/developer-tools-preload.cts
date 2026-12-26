/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import electron = require("electron");

import type { IDeveloperToolsAnswers } from "./interfaces/i-developer-tools-answers.js";
import type { IDeveloperToolsHost } from "./interfaces/i-developer-tools-host.js";
import type { IDeveloperToolsMessage } from "./interfaces/i-developer-tools-message.js";

class DeveloperToolsPreload {
  private static readonly FONTS_CHANNEL: string = "desktop:developerToolsFonts";
  private static readonly REFUSAL: string = "The developer tools load nothing from the network.";

  public static refuseLoads(): void {
    electron.contextBridge.executeInMainWorld({
      args: [DeveloperToolsPreload.REFUSAL],
      func: (refusal: string): void => {
        const load = "loadNetworkResource";
        let kept: IDeveloperToolsHost | null = null;
        Object.defineProperty(globalThis, "DevToolsHost", {
          configurable: true,
          get: () => kept,
          set: (host: IDeveloperToolsHost) => {
            kept = host;
            const send = host.sendMessageToEmbedder;
            host.sendMessageToEmbedder = (text: string): void => {
              const message: IDeveloperToolsMessage | null = text.includes(load) ? JSON.parse(text) : null;
              const answers: IDeveloperToolsAnswers = Reflect.get(globalThis, "DevToolsAPI");
              if (message?.method === load) {
                queueMicrotask(() => answers.embedderMessageAck(message.id, { statusCode: 403 }));
                return;
              }
              const command: IDeveloperToolsMessage | null = message?.method === "dispatchProtocolMessage" ? JSON.parse(String(message.params[0])) : null;
              if (command?.method === `Network.${load}`) {
                const { id, sessionId } = command;
                queueMicrotask(() => answers.dispatchMessage(JSON.stringify({ id, sessionId, error: { code: -32000, message: refusal } })));
                return;
              }
              send.call(host, text);
            };
          }
        });
      }
    });
  }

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

DeveloperToolsPreload.refuseLoads();
DeveloperToolsPreload.addFonts();
