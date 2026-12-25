/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { Task } from "electron";

import type { JsonObject } from "@noldova/context.json";

import type { IChildProcessGoneDetails } from "./i-child-process-gone-details.js";
import type { ICommandLineHost } from "./i-command-line-host.js";
import type { IDeviceChooserContents } from "./i-device-chooser-contents.js";
import type { IDockHost } from "./i-dock-host.js";
import type { IPreventableEvent } from "./i-preventable-event.js";

export interface IApplicationHost {
  readonly isPackaged: boolean;
  readonly dock: IDockHost | undefined;
  readonly commandLine: ICommandLineHost;

  setName(name: string): void;
  setAppUserModelId(id: string): void;
  setDesktopName(name: string): void;
  setUserTasks(tasks: Task[]): boolean;
  setPath(name: "downloads" | "userData", path: string): void;
  getPath(name: "downloads" | "sessionData" | "temp"): string;
  requestSingleInstanceLock(additionalData?: JsonObject): boolean;
  releaseSingleInstanceLock(): void;
  getPreferredSystemLanguages(): string[];
  isInApplicationsFolder(): boolean;
  enableSandbox(): void;
  quit(): void;
  relaunch(options?: { execPath: string, args: string[] }): void;
  exit(exitCode: number): void;
  show(): void;
  whenReady(): Promise<unknown>;
  on(event: "second-instance", listener: (event: unknown, argv: string[], workingDirectory: string, additionalData: unknown) => void): unknown;
  on(event: "window-all-closed", listener: () => void): unknown;
  on(event: "activate", listener: () => void): unknown;
  on(event: "open-file", listener: (event: IPreventableEvent, path: string) => void): unknown;
  on(event: "will-quit", listener: () => void): unknown;
  on(event: "before-quit", listener: (event: IPreventableEvent) => void): unknown;
  on(event: "child-process-gone", listener: (event: unknown, details: IChildProcessGoneDetails) => void): unknown;
  on(event: "web-contents-created", listener: (event: unknown, contents: IDeviceChooserContents) => void): unknown;
}
