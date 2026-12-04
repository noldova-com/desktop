/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

export class FramedPage {
  public static html(frame: string): string {
    return `<!doctype html><title>Loading</title><body style="margin:0"><p style="margin:0;height:40px">Framed</p><iframe src="${frame}" style="border:0;display:block;width:400px;height:200px"></iframe><script>new PerformanceObserver((list, observer) => { if (list.getEntriesByName("first-contentful-paint").length > 0) { observer.disconnect(); document.title = "Framed"; } }).observe({ type: "paint", buffered: true });</script></body>`;
  }
}
