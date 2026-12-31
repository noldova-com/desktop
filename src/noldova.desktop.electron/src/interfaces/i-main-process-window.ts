/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { AppDetailsOptions, Rectangle, TitleBarOverlayOptions } from "electron";

import type { IPreventableEvent } from "./i-preventable-event.js";
import type { IWindowContents } from "./i-window-contents.js";

export interface IMainProcessWindow {
  readonly id: number;
  readonly webContents: IWindowContents;

  loadURL(url: string): Promise<void>;
  setBackgroundColor(color: string): void;
  setWindowButtonPosition?(position: { x: number; y: number }): void;
  setTitleBarOverlay(options: TitleBarOverlayOptions): void;
  setBackgroundMaterial(material: "acrylic" | "none"): void;
  setVibrancy(type: "hud" | "under-window" | null): void;
  setHasShadow(hasShadow: boolean): void;
  setAppDetails(options: AppDetailsOptions): void;
  setIcon(iconPath: string): void;
  getNormalBounds(): Rectangle;
  getContentBounds(): Rectangle;
  getMediaSourceId(): string;
  getTitle(): string;
  setBounds(bounds: Partial<Rectangle>): void;
  isMaximized(): boolean;
  isFullScreen(): boolean;
  setFullScreen(isFullScreen: boolean): void;
  setSimpleFullScreen(isFullScreen: boolean): void;
  maximize(): void;
  unmaximize(): void;
  minimize(): void;
  isVisible(): boolean;
  isDestroyed(): boolean;
  isMinimized(): boolean;
  isFocused(): boolean;
  getChildWindows(): readonly Pick<IMainProcessWindow, "isFocused">[];
  show(): void;
  hide(): void;
  restore(): void;
  focus(): void;
  close(): void;
  destroy(): void;
  on(event: "close", listener: (event: IPreventableEvent) => void): unknown;
  on(event: "resize", listener: () => void): unknown;
  on(event: "resized", listener: () => void): unknown;
  on(event: "move", listener: () => void): unknown;
  on(event: "moved", listener: () => void): unknown;
  on(event: "will-move", listener: () => void): unknown;
  on(event: "will-resize", listener: () => void): unknown;
  on(event: "maximize", listener: () => void): unknown;
  on(event: "unmaximize", listener: () => void): unknown;
  on(event: "enter-full-screen", listener: () => void): unknown;
  on(event: "leave-full-screen", listener: () => void): unknown;
  on(event: "unresponsive", listener: () => void): unknown;
  on(event: "responsive", listener: () => void): unknown;
  on(event: "show", listener: () => void): unknown;
  on(event: "hide", listener: () => void): unknown;
  on(event: "minimize", listener: () => void): unknown;
  on(event: "restore", listener: () => void): unknown;
  on(event: "focus", listener: () => void): unknown;
  on(event: "blur", listener: () => void): unknown;
  on(event: "page-title-updated", listener: (event: IPreventableEvent, title: string) => void): unknown;
  on(event: "app-command", listener: (event: IPreventableEvent, command: string) => void): unknown;
  on(event: "swipe", listener: (event: IPreventableEvent, direction: string) => void): unknown;
  once(event: "closed", listener: () => void): unknown;
}
