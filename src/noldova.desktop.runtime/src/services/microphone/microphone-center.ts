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
import { type MicrophoneEvent, MicrophoneEventKind, MicrophoneReceiverLost } from "@noldova/desktop.protocol";

import type { IMicrophoneReceiver } from "../../interfaces/i-microphone-receiver.js";
import type { ClientClosure } from "../../models/client-closure.js";
import type { EventChannel } from "../../models/event-channel.js";
import { HeardMicrophone } from "../../models/heard-microphone.js";
import { Registration } from "../../models/registration.js";
import { Resources } from "../../resources.js";
import type { ClientClosures } from "../endpoint/client-closures.js";

export class MicrophoneCenter {
  private readonly moduleId: string | null;
  private readonly diagnostics: Writable;
  private readonly lost: EventChannel | null;
  private registration: Registration | null = null;
  private receiver: IMicrophoneReceiver | null = null;
  private heard: HeardMicrophone | null = null;

  public constructor(moduleId: string | null, closures: ClientClosures, diagnostics: Writable, lost: EventChannel | null = null) {
    this.moduleId = moduleId;
    this.diagnostics = diagnostics;
    this.lost = lost;
    closures.listen(t => this.close(t));
  }

  public receive(moduleId: string, receiver: IMicrophoneReceiver): Registration {
    if (this.moduleId !== moduleId)
      throw new ArgumentException(Resources.formatMicrophoneNotNamed(moduleId), Resources.receiverParameter);
    if (!Object.isNull(this.registration))
      throw new ArgumentException(Resources.formatMicrophoneTaken(moduleId), Resources.receiverParameter);
    const registration = new Registration(() => this.release(registration));
    this.registration = registration;
    this.receiver = receiver;
    return registration;
  }

  public hear(connection: number, event: MicrophoneEvent): boolean {
    if (event.kind === MicrophoneEventKind.Started) {
      this.end();
      const receiver = this.receiver;
      if (Object.isNull(receiver))
        return false;
      const started = new HeardMicrophone(connection, event.attempt, receiver);
      this.heard = started;
      return this.tell(() => receiver.onStarted(event.window)) && this.heard === started;
    }
    const heard = this.heard;
    if (heard?.connection !== connection || heard.attempt !== event.attempt)
      return false;
    if (event.kind === MicrophoneEventKind.Ended)
      return this.end();
    return this.tell(() => heard.receiver.onSound(MicrophoneCenter.samplesOf(event.samples))) && this.heard === heard;
  }

  private release(registration: Registration): void {
    if (this.registration !== registration)
      return;
    const heard = this.heard;
    this.registration = null;
    this.receiver = null;
    this.heard = null;
    if (!Object.isNull(heard))
      this.lost?.publishTo(heard.connection, null, new MicrophoneReceiverLost(heard.attempt).toJson());
  }

  private static samplesOf(text: string): Int16Array {
    const bytes = Buffer.from(text, Resources.base64Encoding);
    const samples = new Int16Array(Math.floor(bytes.length / Int16Array.BYTES_PER_ELEMENT));
    for (const [i] of samples.entries())
      samples[i] = bytes.readInt16LE(i * Int16Array.BYTES_PER_ELEMENT);
    return samples;
  }

  private end(): boolean {
    const heard = this.heard;
    if (Object.isNull(heard))
      return false;
    this.heard = null;
    return this.tell(() => heard.receiver.onEnded());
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
