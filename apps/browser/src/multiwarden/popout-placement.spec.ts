import { popoutCorrection } from "./popout-placement";

describe("Multiwarden pop-out placement", () => {
  const browser = { left: 1920, top: 0, width: 1600, height: 1000 };

  it("leaves a pop-out over the browser window alone", () => {
    expect(popoutCorrection({ left: 3100, top: 90, width: 380, height: 630 }, browser)).toBeNull();
  });

  it("moves a pop-out that opened on another screen to the browser's top-right corner", () => {
    expect(popoutCorrection({ left: 100, top: 100, width: 380, height: 630 }, browser)).toEqual({
      left: 1920 + 1600 - 380 - 15,
      top: 90,
    });
  });

  it("does nothing when bounds are unknown or reported as 0,0", () => {
    expect(popoutCorrection({ left: 100, top: 100 }, browser)).toBeNull();
    expect(
      popoutCorrection(
        { left: 5000, top: 0, width: 380, height: 630 },
        { left: 0, top: 0, width: 1600, height: 1000 },
      ),
    ).toBeNull();
  });
});
