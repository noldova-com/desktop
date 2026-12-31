/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import electron = require("electron");

import type { ITrackSounds } from "./interfaces/i-track-sounds.js";

declare const MediaStreamTrackProcessor: new (options: { readonly track: MediaStreamTrack }) => ITrackSounds;

class MicrophonePreload {
  private static readonly ADDRESS: string = "desktop-microphone://listener/";
  private static readonly OPENED_CHANNEL: string = "desktop:microphoneOpened";
  private static readonly SOUND_CHANNEL: string = "desktop:microphoneSound";
  private static readonly FAILED_CHANNEL: string = "desktop:microphoneFailed";
  private static readonly ENDED: string = "The microphone ended by itself.";
  private static readonly PIECE_LENGTH: number = 1600;
  private static readonly SAMPLE_BYTES: number = 2;
  private static readonly LOUDEST: number = 32767;
  private static readonly UNHEARD: AudioContextOptions & { readonly sinkId: { readonly type: "none" } } = { sampleRate: 16000, sinkId: { type: "none" } };

  private pieces: Float32Array[] = [];
  private length: number = 0;

  public async listenAsync(): Promise<void> {
    if (location.href !== MicrophonePreload.ADDRESS)
      return;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
      const audio = new AudioContext(MicrophonePreload.UNHEARD);
      const heard = audio.createMediaStreamDestination();
      audio.createMediaStreamSource(stream).connect(heard);
      for (const track of stream.getAudioTracks())
        track.addEventListener("ended", () => this.fail(MicrophonePreload.ENDED));
      for (const track of heard.stream.getAudioTracks())
        await this.passAsync(new MediaStreamTrackProcessor({ track }).readable.getReader());
    }
    catch (error) {
      this.fail(String(error));
    }
  }

  private async passAsync(reader: ReadableStreamDefaultReader<AudioData>): Promise<void> {
    let sound = await reader.read();
    electron.ipcRenderer.send(MicrophonePreload.OPENED_CHANNEL);
    while (!sound.done) {
      const piece = new Float32Array(sound.value.numberOfFrames);
      sound.value.copyTo(piece, { planeIndex: 0, format: "f32-planar" });
      sound.value.close();
      this.pieces.push(piece);
      this.length += piece.length;
      if (this.length >= MicrophonePreload.PIECE_LENGTH)
        this.send();
      sound = await reader.read();
    }
    this.fail(MicrophonePreload.ENDED);
  }

  private send(): void {
    const view = new DataView(new ArrayBuffer(this.length * MicrophonePreload.SAMPLE_BYTES));
    let place = 0;
    for (const sample of this.pieces.flatMap(t => [...t])) {
      view.setInt16(place, Math.round(Math.max(-1, Math.min(1, sample)) * MicrophonePreload.LOUDEST), true);
      place += MicrophonePreload.SAMPLE_BYTES;
    }
    this.pieces = [];
    this.length = 0;
    electron.ipcRenderer.send(MicrophonePreload.SOUND_CHANNEL, new Uint8Array(view.buffer));
  }

  private fail(reason: string): void {
    electron.ipcRenderer.send(MicrophonePreload.FAILED_CHANNEL, reason);
  }
}

void new MicrophonePreload().listenAsync();
