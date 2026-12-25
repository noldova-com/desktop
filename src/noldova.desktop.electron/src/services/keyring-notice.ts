/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";

import { KeyringNoticeKind } from "../enums/keyring-notice-kind.js";
import { KeyringState } from "../enums/keyring-state.js";
import type { ICommandLineHost } from "../interfaces/i-command-line-host.js";
import type { IProgramHost } from "../interfaces/i-program-host.js";
import { Resources } from "../resources.js";
import type { DeviceState } from "./device-state.js";
import type { ProtectedStorage } from "./protected-storage.js";

export class KeyringNotice {
  private readonly platform: string;
  private readonly storage: ProtectedStorage;
  private readonly deviceState: DeviceState;
  private readonly commandLine: ICommandLineHost;
  private readonly programs: Pick<IProgramHost, "runAsync">;
  private readonly environment: NodeJS.ProcessEnv;
  private isSettled: boolean;
  private isTemporaryTold: boolean = false;

  public constructor(platform: string, storage: ProtectedStorage, deviceState: DeviceState, commandLine: ICommandLineHost, programs: Pick<IProgramHost, "runAsync">, environment: NodeJS.ProcessEnv) {
    this.platform = platform;
    this.storage = storage;
    this.deviceState = deviceState;
    this.commandLine = commandLine;
    this.programs = programs;
    this.environment = environment;
    this.isSettled = platform !== Resources.linuxPlatform;
  }

  public async noteSiteAsync(isTemporary: boolean, show: (kind: KeyringNoticeKind) => boolean): Promise<void> {
    if (isTemporary) {
      this.isTemporaryTold ||= show(this.platform === Resources.macPlatform ? KeyringNoticeKind.KeychainRefused : KeyringNoticeKind.SignInsUnread);
      return;
    }
    if (this.isSettled)
      return;
    this.isSettled = true;
    if (this.commandLine.getSwitchValue(Resources.passwordStoreSwitch) === Resources.noPasswordStore)
      return;
    const state = await this.readAsync();
    const kept = (await this.deviceState.readAsync())[Resources.keyringStateKey] ?? KeyringState.Protected;
    if (state === kept)
      return;
    if (state === KeyringState.Protected || show(state === KeyringState.Locked ? KeyringNoticeKind.KeyringLocked : KeyringNoticeKind.KeyringMissing))
      await this.deviceState.rememberAsync(Resources.keyringStateKey, state);
    else
      this.isSettled = false;
  }

  private async readAsync(): Promise<KeyringState> {
    if (!Object.isNull(await this.storage.readKeyMarkAsync()))
      return KeyringState.Protected;
    const name = Resources.keyringBusNames.get(this.storage.backend);
    const unasked = Object.isUndefined(name) ? Resources.busNameUnowned : null;
    const answer = await this.programs.runAsync(Resources.gdbusPath, [...Resources.busOwnerQueryArguments, name ?? Resources.secretServiceName], this.environment)
      .catch(() => unasked);
    return answer?.trim() === Resources.busNameUnowned ? KeyringState.Missing : KeyringState.Locked;
  }
}
