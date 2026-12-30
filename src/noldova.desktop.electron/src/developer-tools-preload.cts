/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import electron = require("electron");

import type { IDeveloperToolsAnswers } from "./interfaces/i-developer-tools-answers.js";
import type { IDeveloperToolsDock } from "./interfaces/i-developer-tools-dock.js";
import type { IDeveloperToolsHost } from "./interfaces/i-developer-tools-host.js";
import type { IDeveloperToolsMessage } from "./interfaces/i-developer-tools-message.js";

class DeveloperToolsPreload {
  private static readonly FONTS_CHANNEL: string = "desktop:developerToolsFonts";
  private static readonly DOCK_CHANNEL: string = "desktop:developerToolsDock";
  private static readonly DOCK_SHOWN_CHANNEL: string = "desktop:developerToolsDockShown";
  private static readonly CHOSEN_EVENT: string = "desktop-dock-chosen";
  private static readonly SHOWN_EVENT: string = "desktop-dock-shown";
  private static readonly UI_MODULE: string = "ui/legacy/legacy.js";
  private static readonly REFUSAL: string = "The developer tools load nothing from the network.";

  public static refuseLoads(): void {
    electron.contextBridge.executeInMainWorld({
      args: [DeveloperToolsPreload.REFUSAL],
      func: (refusal: string): void => {
        const load = "loadNetworkResource";
        const close = "closeWindow";
        let kept: IDeveloperToolsHost | null = null;
        Object.defineProperty(globalThis, "DevToolsHost", {
          configurable: true,
          get: () => kept,
          set: (host: IDeveloperToolsHost) => {
            kept = host;
            const send = host.sendMessageToEmbedder;
            host.sendMessageToEmbedder = (text: string): void => {
              const message: IDeveloperToolsMessage | null = text.includes(load) || text.includes(close) ? JSON.parse(text) : null;
              const answers: IDeveloperToolsAnswers = Reflect.get(globalThis, "DevToolsAPI");
              if (message?.method === load) {
                queueMicrotask(() => answers.embedderMessageAck(message.id, { statusCode: 403 }));
                return;
              }
              if (message?.method === close) {
                (Reflect.get(globalThis, "desktopCloseTools") as () => boolean)();
                return;
              }
              const command: IDeveloperToolsMessage | null = message?.method === "dispatchProtocolMessage" ? JSON.parse(String(message.params[0])) : null;
              if (command?.method === `Network.${load}`) {
                const { id, sessionId } = command;
                queueMicrotask(() => answers.dispatchMessage(JSON.stringify({ id, sessionId, error: { code: -32000, message: refusal } })));
                return;
              }
              send.call(host, text);
              if (text.includes("\"loadCompleted\""))
                void (Reflect.get(globalThis, "desktopOfferDocks") as () => Promise<void>)();
            };
          }
        });
      }
    });
  }

  public static offerDocks(): void {
    electron.contextBridge.executeInMainWorld({
      args: [DeveloperToolsPreload.CHOSEN_EVENT, DeveloperToolsPreload.SHOWN_EVENT, DeveloperToolsPreload.UI_MODULE],
      func: (chosen: string, shown: string, module: string): void => {
        let side = "undocked";
        let dock: IDeveloperToolsDock | null = null;
        const choose = (value: string): boolean => globalThis.dispatchEvent(new CustomEvent(chosen, { detail: value }));
        const show = (): void => dock?.closeButton?.setVisible(side !== "undocked");
        globalThis.addEventListener(shown, event => {
          side = event instanceof CustomEvent ? String(event.detail) : side;
          show();
        });
        Reflect.set(globalThis, "desktopOfferDocks", async (): Promise<void> => {
          if (dock !== null)
            return;
          const kit: { readonly DockController?: { readonly DockController?: { instance(): IDeveloperToolsDock } } } | null =
            await import(new URL(module, globalThis.location.href).href).catch(() => null);
          dock ??= kit?.DockController?.DockController?.instance() ?? null;
          if (dock === null)
            return;
          dock.canDock = (): boolean => true;
          dock.dockSide = (): string => side;
          dock.setDockSide = (value): void => void choose(value);
          show();
        });
        Reflect.set(globalThis, "desktopCloseTools", (): boolean => choose("closed"));
      }
    });
    globalThis.addEventListener(DeveloperToolsPreload.CHOSEN_EVENT, event => {
      if (event instanceof CustomEvent)
        electron.ipcRenderer.send(DeveloperToolsPreload.DOCK_CHANNEL, event.detail);
    });
    electron.ipcRenderer.on(DeveloperToolsPreload.DOCK_SHOWN_CHANNEL, (_event, side: unknown) =>
      globalThis.dispatchEvent(new CustomEvent(DeveloperToolsPreload.SHOWN_EVENT, { detail: side })));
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

DeveloperToolsPreload.offerDocks();
DeveloperToolsPreload.refuseLoads();
DeveloperToolsPreload.addFonts();
