/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import type { JsonObject } from "@noldova/context.json";

import { ButtonPlace } from "../../../src/app/services/button-place";

describe("ButtonPlace", () => {
  const places: string[] = [];
  let arrived: () => void = () => undefined;
  let place: ButtonPlace | null = null;

  const add = (style: string, parent: HTMLElement = document.body): HTMLElement => {
    const element = document.createElement("div");
    element.setAttribute("style", `position: absolute; ${style}`);
    parent.append(element);
    return element;
  };
  const follow = (button: HTMLElement): void => {
    place = new ButtonPlace(button, (t: JsonObject | null) => {
      places.push(Object.isNull(t) ? "none" : Object.values(t).join(" "));
      arrived();
    });
  };
  const waitAsync = async (text: string): Promise<void> => {
    while (places.at(-1) !== text)
      await new Promise<void>(resolve => {
        arrived = resolve;
      });
  };
  const point = (type: string, target: HTMLElement, clientX: number, clientY: number): void => {
    target.dispatchEvent(new PointerEvent(type, { bubbles: true, clientX, clientY }));
  };

  afterEach(() => {
    place?.end();
    place = null;
    places.length = 0;
    document.body.replaceChildren();
  });

  it("tells each new place of a button that only moves, with no scroll and no pointer", async () => {
    const button = add("left: 10px; top: 20px; width: 32px; height: 32px");
    follow(button);
    await waitAsync("10 20 32 32");

    button.style.left = "60px";
    await waitAsync("60 20 32 32");
    button.style.left = "61px";
    await waitAsync("61 20 32 32");
    button.style.transform = "translateY(40px)";
    await waitAsync("61 60 32 32");

    expect(places).toEqual(["10 20 32 32", "60 20 32 32", "61 20 32 32", "61 60 32 32"]);
  });

  it("tells the new place of a button that something beside it pushes away", async () => {
    const beside = add("", add("left: 10px; top: 20px; width: 200px; height: 32px; display: flex"));
    beside.setAttribute("style", "width: 0");
    const button = document.createElement("div");
    button.setAttribute("style", "width: 32px");
    beside.after(button);
    follow(button);
    await waitAsync("10 20 32 32");

    beside.style.width = "50px";
    await waitAsync("60 20 32 32");

    expect(places.filter(t => t !== "none")).toEqual(["10 20 32 32", "60 20 32 32"]);
  });

  it("follows a button out of the visible part and back", async () => {
    const button = add("left: 10px; top: 20px; width: 32px; height: 32px");
    follow(button);
    await waitAsync("10 20 32 32");

    button.style.left = "-100px";
    await waitAsync("none");
    button.style.left = "10px";
    await waitAsync("10 20 32 32");

    expect(places).toEqual(["10 20 32 32", "none", "10 20 32 32"]);
  });

  it("tells no place while its surroundings cut a part off", async () => {
    const surroundings = add("left: 0; top: 0; width: 100px; height: 100px; overflow: hidden");
    follow(add("left: 10px; top: 20px; width: 32px; height: 32px", surroundings));
    await waitAsync("10 20 32 32");

    surroundings.style.width = "34px";
    await waitAsync("none");
    surroundings.style.width = "100px";
    await waitAsync("10 20 32 32");

    expect(places).toEqual(["10 20 32 32", "none", "10 20 32 32"]);
  });

  it.each(["visibility: hidden", "opacity: 0", "display: none"])("tells no place for a press where its button is hidden by %s", async style => {
    const button = add("left: 10px; top: 20px; width: 32px; height: 32px");
    const shown = button.getAttribute("style") ?? "";
    follow(button);
    await waitAsync("10 20 32 32");

    button.setAttribute("style", `${shown}; ${style}`);
    point("pointerdown", document.body, 20, 30);
    const hidden = places.at(-1);
    button.setAttribute("style", shown);
    point("pointerover", button, 20, 30);
    await waitAsync("10 20 32 32");

    expect(hidden).toBe("none");
  });

  it.each([0, 1])("takes the place back from a button that opacity on it or around it (%i up) hides for some frames, with no event", async level => {
    const surroundings = add("left: 0; top: 0; width: 100px; height: 100px");
    const button = add("left: 10px; top: 20px; width: 32px; height: 32px", surroundings);
    follow(button);
    await waitAsync("10 20 32 32");

    const hidden = level === 0 ? button : surroundings;
    hidden.style.opacity = "0";
    await waitAsync("none");
    hidden.style.opacity = "1";
    await waitAsync("10 20 32 32");

    expect(places).toEqual(["10 20 32 32", "none", "10 20 32 32"]);
  });

  it("takes the place back while a rule added to the page hides its button", async () => {
    const button = add("left: 10px; top: 20px; width: 32px; height: 32px");
    button.className = "placed";
    follow(button);
    await waitAsync("10 20 32 32");

    const rule = document.createElement("style");
    rule.textContent = ".placed { opacity: 0; }";
    document.head.append(rule);
    await waitAsync("none");
    rule.remove();
    await waitAsync("10 20 32 32");

    expect(places).toEqual(["10 20 32 32", "none", "10 20 32 32"]);
  });

  it("takes the place back while its button fades out and in", async () => {
    const button = add("left: 10px; top: 20px; width: 32px; height: 32px; transition: opacity 40ms linear");
    follow(button);
    await waitAsync("10 20 32 32");

    button.style.opacity = "0";
    await waitAsync("none");
    button.style.opacity = "1";
    await waitAsync("10 20 32 32");

    expect(places).toEqual(["10 20 32 32", "none", "10 20 32 32"]);
  });

  it("takes the place back while an animation that a script started hides its button", async () => {
    const button = add("left: 10px; top: 20px; width: 32px; height: 32px");
    follow(button);
    await waitAsync("10 20 32 32");

    const animation = button.animate({ opacity: [0, 0] }, 60_000);
    await waitAsync("none");
    animation.cancel();
    await waitAsync("10 20 32 32");

    expect(places).toEqual(["10 20 32 32", "none", "10 20 32 32"]);
  });

  it("takes the place back while something elsewhere in the page covers its button, with no event", async () => {
    follow(add("left: 10px; top: 20px; width: 32px; height: 32px"));
    const cover = add("left: 0; top: 0; width: 100px; height: 100px", add("left: 0; top: 0"));
    await waitAsync("none");

    cover.style.left = "200px";
    await waitAsync("10 20 32 32");
    cover.style.left = "0";
    await waitAsync("none");

    expect(places.slice(-3)).toEqual(["none", "10 20 32 32", "none"]);
  });

  it("tells no place while its surroundings cut a few pixels off a wide button", async () => {
    const surroundings = add("left: 0; top: 0; width: 74px; height: 100px; overflow: hidden");
    follow(add("left: 10px; top: 20px; width: 64px; height: 32px", surroundings));
    await waitAsync("10 20 64 32");

    for (const width of [73, 74, 73.5, 66]) {
      const isWhole = width >= 73.5;
      surroundings.style.width = `${width}px`;
      await waitAsync(isWhole ? "10 20 64 32" : "none");
    }

    expect(places).toEqual(["10 20 64 32", "none", "10 20 64 32", "none"]);
  });

  it("tells no place for a press on something that covers it there", async () => {
    follow(add("left: 10px; top: 20px; width: 32px; height: 32px"));
    await waitAsync("10 20 32 32");

    const cover = add("left: 0; top: 0; width: 20px; height: 100px");
    point("pointerdown", cover, 15, 30);
    const covered = places.at(-1);
    point("pointerover", document.body, 200, 200);
    const beside = places.at(-1);
    cover.style.width = "100px";
    point("pointerover", cover, 60, 30);

    expect([covered, beside, places.at(-1)]).toEqual(["none", "10 20 32 32", "none"]);
  });

  it("tells no place for a pointer on the free edge of a button whose middle is covered, until the middle is free", async () => {
    const button = add("left: 10px; top: 20px; width: 32px; height: 32px");
    follow(button);
    await waitAsync("10 20 32 32");

    const cover = add("left: 20px; top: 0; width: 100px; height: 100px");
    await waitAsync("none");
    point("pointerover", button, 12, 30);
    point("pointerdown", button, 12, 30);
    const covered = [...places];
    cover.remove();
    await waitAsync("10 20 32 32");

    expect(covered).toEqual(["10 20 32 32", "none"]);
    expect(places).toEqual(["10 20 32 32", "none", "10 20 32 32"]);
  });

  it("takes the place back at its end and follows no longer", async () => {
    const button = add("left: 10px; top: 20px; width: 32px; height: 32px");
    follow(button);
    await waitAsync("10 20 32 32");

    place?.end();
    place = null;
    button.style.left = "60px";
    point("pointerover", button, 70, 30);
    point("pointerdown", button, 70, 30);
    document.body.dispatchEvent(new Event("scroll"));

    expect(places).toEqual(["10 20 32 32", "none"]);
  });
});
