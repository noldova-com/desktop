/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

export type TrackFormat = (name: string, value: string, saving: Promise<void>) => Promise<void>;
