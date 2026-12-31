/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";

import { BrowserWindow, type CustomScheme, type Session, session } from "electron";

import "@noldova/context.core";

import type { IMicrophoneCapture } from "../interfaces/i-microphone-capture.js";
import type { IMicrophoneHost } from "../interfaces/i-microphone-host.js";
import type { IMicrophoneListener } from "../interfaces/i-microphone-listener.js";
import { Resources } from "../resources.js";
import { DeviceFolderOwner } from "./device-folder-owner.js";

export class ElectronMicrophone implements IMicrophoneHost {
  public readonly scheme: CustomScheme = { scheme: Resources.microphoneScheme, privileges: { standard: true, secure: true } };
  public readonly receiver: string;

  public constructor(receiver: string) {
    this.receiver = receiver;
  }

  public readOwnerAsync(deviceFolder: string): Promise<string> {
    return DeviceFolderOwner.readAsync(deviceFolder);
  }

  public open(listener: IMicrophoneListener): IMicrophoneCapture {
    const profile = session.fromPartition(`${Resources.microphoneScheme}-${randomUUID()}`, { cache: false });
    const window = new BrowserWindow({
      show: false,
      webPreferences: { ...Resources.popUpPreferences, session: profile, backgroundThrottling: false, preload: fileURLToPath(new URL(Resources.microphonePreloadFile, import.meta.url)) }
    });
    const page = window.webContents;
    ElectronMicrophone.guard(profile, page.id);
    page.setWindowOpenHandler(() => ({ action: Resources.denyWindowOpen }));
    page.on(Resources.willFrameNavigateEvent, navigation => navigation.preventDefault());
    page.on(Resources.renderProcessGoneEvent, (_event, details) => listener.onFailed(details.reason));
    page.ipc.on(Resources.microphoneOpenedChannel, () => listener.onOpened());
    page.ipc.on(Resources.microphoneFailedChannel, (_event, reason: unknown) => listener.onFailed(String(reason)));
    page.ipc.on(Resources.microphoneSoundChannel, (_event, samples: unknown) => {
      if (samples instanceof Uint8Array)
        listener.onSound(samples);
    });
    window.loadURL(Resources.microphoneAddress).catch((error: unknown) => listener.onFailed(String(error)));
    return {
      close: () => {
        if (!window.isDestroyed())
          window.destroy();
      }
    };
  }

  private static guard(profile: Session, listener: number): void {
    profile.protocol.handle(Resources.microphoneScheme, () => new Response(Resources.microphonePage, { headers: Resources.microphonePageHeaders }));
    profile.webRequest.onBeforeRequest((request, callback) => callback({ cancel: request.url !== Resources.microphoneAddress }));
    profile.setPermissionRequestHandler((contents, permission, callback, details) => callback(contents.id === listener && permission === Resources.microphonePermission
      && "mediaTypes" in details && details.mediaTypes?.join() === Resources.microphoneMediaTypes));
    profile.setPermissionCheckHandler((contents, permission, _origin, details) => contents?.id === listener && permission === Resources.microphonePermission
      && details.mediaType === Resources.microphoneMediaTypes);
    profile.setDevicePermissionHandler(() => false);
    profile.setDisplayMediaRequestHandler((_request, callback) => callback({}));
  }
}
