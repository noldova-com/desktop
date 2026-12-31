/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { Writable } from "node:stream";

import "@noldova/context.core";
import { ArgumentException } from "@noldova/context.exceptions";
import { type MicrophoneEvent, MicrophoneEventKind } from "@noldova/desktop.protocol";

import type { IMicrophoneReceiver } from "../../interfaces/i-microphone-receiver.js";
import type { ClientClosure } from "../../models/client-closure.js";
import { Registration } from "../../models/registration.js";
import { Resources } from "../../resources.js";
import type { ClientClosures } from "../endpoint/client-closures.js";

export class MicrophoneCenter {
  private readonly moduleId: string | null;
  private readonly diagnostics: Writable;
  private receiver: IMicrophoneReceiver | null = null;
  private heard: { readonly connection: number; readonly attempt: number } | null = null;

  public constructor(moduleId: string | null, closures: ClientClosures, diagnostics: Writable) {
    this.moduleId = moduleId;
    this.diagnostics = diagnostics;
    closures.listen(t => this.close(t));
  }

  public receive(moduleId: string, receiver: IMicrophoneReceiver): Registration {
    if (this.moduleId !== moduleId)
      throw new ArgumentException(Resources.formatMicrophoneNotNamed(moduleId), Resources.receiverParameter);
    if (!Object.isNull(this.receiver))
      throw new ArgumentException(Resources.formatMicrophoneTaken(moduleId), Resources.receiverParameter);
    this.receiver = receiver;
    return new Registration(() => {
      if (this.receiver !== receiver)
        return;
      this.receiver = null;
      this.heard = null;
    });
  }

  public hear(connection: number, event: MicrophoneEvent): boolean {
    const receiver = this.receiver;
    if (Object.isNull(receiver))
      return false;
    if (event.kind === MicrophoneEventKind.Started) {
      this.end();
      this.heard = { connection, attempt: event.attempt };
      return this.tell(() => receiver.onStarted(event.window));
    }
    if (this.heard?.connection !== connection || this.heard.attempt !== event.attempt)
      return false;
    if (event.kind === MicrophoneEventKind.Ended)
      return this.end();
    return this.tell(() => receiver.onSound(MicrophoneCenter.samplesOf(event.samples)));
  }

  private static samplesOf(text: string): Int16Array {
    const bytes = Buffer.from(text, Resources.base64Encoding);
    const samples = new Int16Array(Math.floor(bytes.length / Int16Array.BYTES_PER_ELEMENT));
    for (const [i] of samples.entries())
      samples[i] = bytes.readInt16LE(i * Int16Array.BYTES_PER_ELEMENT);
    return samples;
  }

  private end(): boolean {
    const receiver = this.receiver;
    if (Object.isNull(this.heard) || Object.isNull(receiver))
      return false;
    this.heard = null;
    return this.tell(() => receiver.onEnded());
  }

  private tell(tell: () => void): boolean {
    try {
      tell();
      return true;
    }
    catch (error) {
      this.heard = null;
      this.diagnostics.write(Resources.formatMicrophoneNotReceived(String(error)));
      return false;
    }
  }

  private close(closure: ClientClosure): void {
    if (Object.isNull(closure.window) && closure.connection === this.heard?.connection)
      this.end();
  }
}
