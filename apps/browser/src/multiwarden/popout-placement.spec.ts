import { browserUiExtraHeight, fitOnScreen, popoutCorrection } from "./popout-placement";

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

  it("moves a pop-out that mostly hangs off the browser window", () => {
    expect(popoutCorrection({ left: 3400, top: 90, width: 380, height: 630 }, browser)).toEqual({
      left: 1920 + 1600 - 380 - 15,
      top: 90,
    });
  });

  it("leaves a pop-out alone when it is already where it would be moved to", () => {
    const small = { left: 100, top: 100, width: 300, height: 400 };
    expect(popoutCorrection({ left: 100, top: 190, width: 380, height: 630 }, small)).toBeNull();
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

describe("Multiwarden pop-out fit on screen", () => {
  const screen = { availLeft: 1920, availTop: 0, availWidth: 1920, availHeight: 1040 };

  it("leaves a pop-out that is on its screen alone", () => {
    expect(fitOnScreen({ left: 3000, top: 90, width: 480, height: 570 }, screen)).toBeNull();
  });

  it("tolerates window frames a few pixels past the edge", () => {
    expect(fitOnScreen({ left: 3366, top: -8, width: 480, height: 570 }, screen)).toBeNull();
  });

  it("pulls a pop-out straddling two screens onto one", () => {
    expect(fitOnScreen({ left: 1700, top: 90, width: 480, height: 570 }, screen)).toEqual({
      left: 1920,
      top: 90,
    });
  });

  it("pulls a pop-out below the taskbar back up", () => {
    expect(fitOnScreen({ left: 3000, top: 800, width: 480, height: 570 }, screen)).toEqual({
      left: 3000,
      top: 1040 - 570,
    });
  });

  it("does nothing when bounds are unknown", () => {
    expect(fitOnScreen({ left: 3000, top: 90 }, screen)).toBeNull();
    expect(
      fitOnScreen({ left: 0, top: 0, width: 480, height: 570 }, { ...screen, availWidth: 0 }),
    ).toBeNull();
  });
});

describe("Multiwarden pop-out room for browser UI", () => {
  it("adds nothing for a bare pop-out window", () => {
    expect(browserUiExtraHeight(570, 535)).toBe(0);
  });

  it("adds the height of an address bar and toolbar, as Vivaldi shows", () => {
    expect(browserUiExtraHeight(570, 488)).toBe(570 - 488 - 40);
  });

  it("adds nothing when sizes are unknown", () => {
    expect(browserUiExtraHeight(0, 0)).toBe(0);
  });
});
