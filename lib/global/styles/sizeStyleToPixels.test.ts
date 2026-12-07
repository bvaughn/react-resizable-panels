// @vitest-environment jsdom

import { beforeEach, describe, expect, onTestFinished, test } from "vitest";
import {
  setDefaultElementStyle,
  setElementStyle
} from "../../shared/utils/test/mockGetComputedStyle";
import { sizeStyleToPixels } from "./sizeStyleToPixels";

describe("sizeStyleToPixels", () => {
  let panelElement: HTMLElement;

  beforeEach(() => {
    panelElement = document.createElement("div");
  });

  describe("implicit units", () => {
    test("% units", () => {
      expect(
        sizeStyleToPixels({
          axisSize: 800,
          itemElement: panelElement,
          styleProp: "100"
        })
      ).toBe(800);

      expect(
        sizeStyleToPixels({
          axisSize: 800,
          itemElement: panelElement,
          styleProp: "50"
        })
      ).toBe(400);

      expect(
        sizeStyleToPixels({
          axisSize: 800,
          itemElement: panelElement,
          styleProp: "0"
        })
      ).toBe(0);
    });

    test("px units", () => {
      expect(
        sizeStyleToPixels({
          axisSize: 800,
          itemElement: panelElement,
          styleProp: 800
        })
      ).toBe(800);

      expect(
        sizeStyleToPixels({
          axisSize: 800,
          itemElement: panelElement,
          styleProp: 400
        })
      ).toBe(400);

      expect(
        sizeStyleToPixels({
          axisSize: 800,
          itemElement: panelElement,
          styleProp: 0
        })
      ).toBe(0);
    });
  });

  describe("explicit units", () => {
    test("% units", () => {
      expect(
        sizeStyleToPixels({
          axisSize: 800,
          itemElement: panelElement,
          styleProp: "100%"
        })
      ).toBe(800);

      expect(
        sizeStyleToPixels({
          axisSize: 800,
          itemElement: panelElement,
          styleProp: "50%"
        })
      ).toBe(400);

      expect(
        sizeStyleToPixels({
          axisSize: 800,
          itemElement: panelElement,
          styleProp: "0%"
        })
      ).toBe(0);
    });

    test("px units", () => {
      expect(
        sizeStyleToPixels({
          axisSize: 800,
          itemElement: panelElement,
          styleProp: "800px"
        })
      ).toBe(800);

      expect(
        sizeStyleToPixels({
          axisSize: 800,
          itemElement: panelElement,
          styleProp: "400px"
        })
      ).toBe(400);

      expect(
        sizeStyleToPixels({
          axisSize: 800,
          itemElement: panelElement,
          styleProp: "0px"
        })
      ).toBe(0);
    });

    test.each(["20PX", " 20px ", " 20PX "])(
      "treats %j as pixels, not a percentage",
      (styleProp) => {
        expect(
          sizeStyleToPixels({
            axisSize: 800,
            itemElement: panelElement,
            styleProp
          })
        ).toBe(20);
      }
    );

    test("rem units", () => {
      setElementStyle(document.body, {
        fontSize: 10
      } as unknown as CSSStyleDeclaration);
      setElementStyle(document.documentElement, {
        fontSize: 20
      } as unknown as CSSStyleDeclaration);

      expect(
        sizeStyleToPixels({
          axisSize: 100,
          itemElement: panelElement,
          styleProp: "1rem"
        })
      ).toBe(20);

      expect(
        sizeStyleToPixels({
          axisSize: 100,
          itemElement: panelElement,
          styleProp: ".5rem"
        })
      ).toBe(10);

      expect(
        sizeStyleToPixels({
          axisSize: 100,
          itemElement: panelElement,
          styleProp: "0rem"
        })
      ).toBe(0);
    });

    test("em units", () => {
      setDefaultElementStyle({
        fontSize: 20
      } as unknown as CSSStyleDeclaration);

      expect(
        sizeStyleToPixels({
          axisSize: 100,
          itemElement: panelElement,
          styleProp: "1em"
        })
      ).toBe(20);

      expect(
        sizeStyleToPixels({
          axisSize: 100,
          itemElement: panelElement,
          styleProp: ".5em"
        })
      ).toBe(10);

      expect(
        sizeStyleToPixels({
          axisSize: 100,
          itemElement: panelElement,
          styleProp: "0em"
        })
      ).toBe(0);
    });

    test("vh units", () => {
      window.innerHeight = 800;
      window.innerWidth = 1200;

      expect(
        sizeStyleToPixels({
          axisSize: 1600,
          itemElement: panelElement,
          styleProp: "100vh"
        })
      ).toBe(800);

      expect(
        sizeStyleToPixels({
          axisSize: 1600,
          itemElement: panelElement,
          styleProp: "50vh"
        })
      ).toBe(400);

      expect(
        sizeStyleToPixels({
          axisSize: 1600,
          itemElement: panelElement,
          styleProp: "0vh"
        })
      ).toBe(0);
    });

    test("vw units", () => {
      window.innerHeight = 1200;
      window.innerWidth = 800;

      expect(
        sizeStyleToPixels({
          axisSize: 1600,
          itemElement: panelElement,
          styleProp: "100vw"
        })
      ).toBe(800);

      expect(
        sizeStyleToPixels({
          axisSize: 1600,
          itemElement: panelElement,
          styleProp: "50vw"
        })
      ).toBe(400);

      expect(
        sizeStyleToPixels({
          axisSize: 1600,
          itemElement: panelElement,
          styleProp: "0vw"
        })
      ).toBe(0);
    });
  });

  test("vh and vw units use the item's own window", () => {
    window.innerHeight = 800;
    window.innerWidth = 1200;

    const iframe = document.createElement("iframe");
    document.body.appendChild(iframe);
    onTestFinished(() => iframe.remove());

    const ownerWindow = iframe.contentWindow!;
    Object.defineProperty(ownerWindow, "innerHeight", { value: 400 });
    Object.defineProperty(ownerWindow, "innerWidth", { value: 600 });
    const itemElement = ownerWindow.document.createElement("div");

    expect(
      sizeStyleToPixels({
        axisSize: 1600,
        itemElement,
        styleProp: "50vh"
      })
    ).toBe(200);

    expect(
      sizeStyleToPixels({
        axisSize: 1600,
        itemElement,
        styleProp: "50vw"
      })
    ).toBe(300);
  });
});
