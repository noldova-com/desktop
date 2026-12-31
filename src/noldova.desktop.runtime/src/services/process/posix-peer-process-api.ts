/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { readFile } from "node:fs/promises";
import type { Socket } from "node:net";
import path from "node:path";

import "@noldova/context.core";

import { AddonIncompleteException } from "../../exceptions/addon-incomplete.exception.js";
import { RuntimeException } from "../../exceptions/runtime.exception.js";
import type { IPeerIdApi } from "../../interfaces/i-peer-id-api.js";
import type { IPeerProcessApi } from "../../interfaces/i-peer-process-api.js";
import type { IPeerUserApi } from "../../interfaces/i-peer-user-api.js";
import type { IPosixProcessAddon } from "../../interfaces/i-posix-process-addon.js";
import { PeerProcess } from "../../models/peer-process.js";
import { Resources } from "../../resources.js";
import { NativeAddon } from "../native/native-addon.js";
import { LinuxProcessStart } from "./linux-process-start.js";

export class PosixPeerProcessApi implements IPeerIdApi, IPeerProcessApi, IPeerUserApi {
  private readonly addon: NativeAddon<IPosixProcessAddon>;
  private readonly platform: string;
  private readonly processFolder: string;
  private readonly userId: number;

  public constructor(addon: NativeAddon<IPosixProcessAddon>, platform: string = process.platform, processFolder: string = Resources.processFolder,
    userId: number = PosixPeerProcessApi.readOwnUser()) {
    this.addon = addon;
    this.platform = platform;
    this.processFolder = processFolder;
    this.userId = userId;
  }

  public static create(platform: string = process.platform): PosixPeerProcessApi {
    const functions = platform === Resources.linuxPlatform
      ? [Resources.peerProcessIdFunction, Resources.peerUserIdFunction]
      : [Resources.peerTokenFunction, Resources.peerUserIdFunction, Resources.readProcessPathFunction, Resources.readEnvironmentFunction];
    return new PosixPeerProcessApi(new NativeAddon<IPosixProcessAddon>(NativeAddon.locate(Resources.posixAddonFile), functions), platform);
  }

  private static readOwnUser(): number {
    const user = process.getuid?.();
    return Object.isUndefined(user) || user !== process.geteuid?.() ? Resources.unknownUserId : user;
  }

  private static isStrings(value: unknown): value is readonly string[] | null {
    return Object.isNull(value) || (Array.isArray(value) && value.every(t => Object.isString(t)));
  }

  private static isToken(value: unknown): value is readonly [number, number] | null {
    return Object.isNull(value) || (Array.isArray(value) && value.length === 2 && value.every(t => Object.isNumber(t) && Number.isInteger(t) && t >= 0));
  }

  private static findDescriptor(socket: Socket): number | null {
    const handle: unknown = Resources.socketHandleField in socket && socket[Resources.socketHandleField];
    if (Object.isNull(handle))
      return null;
    const descriptor: unknown = Object.isObject(handle) && Resources.socketDescriptorField in handle ? handle[Resources.socketDescriptorField] : undefined;
    if (!Object.isNumber(descriptor))
      throw new RuntimeException(Resources.formatSocketMemberMissing(Resources.socketHandleField, Resources.socketDescriptorField));
    return descriptor >= 0 ? descriptor : null;
  }

  public async readAsync(socket: Socket): Promise<PeerProcess | null> {
    if (this.platform !== Resources.linuxPlatform)
      return this.readFromAddon(socket);
    const processId = this.findProcessId(socket);
    if (Object.isNull(processId))
      return null;
    const folder = path.posix.join(this.processFolder, String(processId));
    const startTime = LinuxProcessStart.read(this.processFolder, processId);
    const environment = await readFile(path.posix.join(folder, Resources.environmentFile), Resources.utf8Encoding);
    return new PeerProcess(path.posix.join(folder, Resources.executableLink), environment.split(Resources.environmentSeparator).filter(t => t.length > 0), null, processId, startTime);
  }

  public isSameUserAsync(socket: Socket): Promise<boolean> {
    return Promise.try(() => this.isSameUser(socket));
  }

  public isSameUser(socket: Socket): boolean {
    const descriptor = PosixPeerProcessApi.findDescriptor(socket);
    if (Object.isNull(descriptor) || this.userId === Resources.unknownUserId)
      return false;
    const addon = this.addon.load();
    if (Object.isUndefined(addon.peerUserId))
      throw new AddonIncompleteException(this.addon.name);
    return this.addon.expect(addon.peerUserId(descriptor), (t): t is number => Object.isNumber(t) && Number.isInteger(t)) === this.userId;
  }

  public readProcessId(socket: Socket): number | null {
    return this.platform === Resources.linuxPlatform ? this.findProcessId(socket) : this.readToken(socket)?.[0] ?? null;
  }

  public readSender(socket: Socket): string | null {
    if (this.platform === Resources.linuxPlatform)
      return null;
    const token = this.readToken(socket);
    return Object.isNull(token) ? null : token.join(Resources.senderSeparator);
  }

  public readStart(socket: Socket): string | null {
    if (this.platform !== Resources.linuxPlatform)
      return null;
    const processId = this.findProcessId(socket);
    return Object.isNull(processId) ? null : LinuxProcessStart.read(this.processFolder, processId);
  }

  private findProcessId(socket: Socket): number | null {
    const descriptor = PosixPeerProcessApi.findDescriptor(socket);
    if (Object.isNull(descriptor))
      return null;
    const addon = this.addon.load();
    if (Object.isUndefined(addon.peerProcessId))
      throw new AddonIncompleteException(this.addon.name);
    const processId = this.addon.expect(addon.peerProcessId(descriptor), (t): t is number => Object.isNumber(t) && Number.isInteger(t));
    return processId > 0 ? processId : null;
  }

  private readToken(socket: Socket): readonly [number, number] | null {
    const descriptor = PosixPeerProcessApi.findDescriptor(socket);
    if (Object.isNull(descriptor))
      return null;
    const addon = this.addon.load();
    if (Object.isUndefined(addon.peerToken))
      throw new AddonIncompleteException(this.addon.name);
    const token = this.addon.expect(addon.peerToken(descriptor), PosixPeerProcessApi.isToken);
    return Object.isNull(token) || token[0] <= 0 ? null : token;
  }

  private readFromAddon(socket: Socket): PeerProcess | null {
    const token = this.readToken(socket);
    if (Object.isNull(token))
      return null;
    const sender = token.join(Resources.senderSeparator);
    const addon = this.addon.load();
    if (Object.isUndefined(addon.readProcessPath) || Object.isUndefined(addon.readEnvironment))
      throw new AddonIncompleteException(this.addon.name);
    const program = this.addon.expect(addon.readProcessPath(token[0]), (t): t is string | null => Object.isString(t) || Object.isNull(t));
    const environment = this.addon.expect(addon.readEnvironment(token[0]), PosixPeerProcessApi.isStrings);
    return Object.isNull(program) || Object.isNull(environment) || this.readSender(socket) !== sender ? null : new PeerProcess(program, environment, sender);
  }
}
