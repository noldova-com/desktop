/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { DocumentMarkerPlacement } from "../enums/document-marker-placement.js";
import type { DocumentMarkerTone } from "../enums/document-marker-tone.js";

export interface IDocumentMarker {
  readonly glyph: string | null;
  readonly label: string;
  readonly tone?: DocumentMarkerTone;
  readonly placement?: DocumentMarkerPlacement;
}
