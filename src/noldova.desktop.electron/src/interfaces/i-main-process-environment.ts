/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { Writable } from "node:stream";

import type { WebViewDeclaration } from "@noldova/desktop.protocol";
import type { ProcessPresence } from "@noldova/desktop.runtime";

import type { IDiskFiles } from "./i-disk-files.js";
import type { IProgramHost } from "./i-program-host.js";
import type { IMainProcessFiles } from "./i-main-process-files.js";
import type { IProfileFolderHost } from "./i-profile-folder-host.js";

export interface IMainProcessEnvironment {
  readonly argv: readonly string[];
  readonly env: NodeJS.ProcessEnv;
  readonly platform: string;
  readonly systemVersion: string;
  readonly execPath: string;
  readonly homeFolder: string;
  readonly temporaryFolder: string;
  readonly resourcesFolder: string;
  readonly workingDirectory: string;
  readonly isDefaultApp: boolean;
  readonly errorOutput: Writable;
  readonly processId: number;
  readonly programs: IProgramHost;
  readonly files: IMainProcessFiles;
  readonly diskFiles: IDiskFiles;
  readonly profiles: IProfileFolderHost;
  readonly presence: Pick<ProcessPresence, "stampAsync" | "isRunningAsync">;
  readonly isTerminal: boolean;

  startDetached(executablePath: string, args: readonly string[], onFailure: (error: Error) => void): void;
  startDetachedAsync(executablePath: string, args: readonly string[], environment: NodeJS.ProcessEnv, workingDirectory: string): Promise<void>;
  startApartAsync(executablePath: string, args: readonly string[], environment: NodeJS.ProcessEnv): Promise<void>;
  endProcess(processId: number): void;
  probeProcess(processId: number): void;
  onUncaughtException(listener: (error: unknown) => void): void;
  onUnhandledRejection(listener: (reason: unknown) => void): void;
  readAccountHomeFolder(): string;
  isElevated(): boolean;
  areWebConnectionsPartitioned(): boolean;
  hasAgents?(): boolean;
  readLocalAddressModule(): string | null;
  readWebViewsAsync(): Promise<ReadonlyMap<string, WebViewDeclaration>>;
}
