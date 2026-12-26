import { POPUP_THEME_STORAGE_KEY, POPUP_WIDTH_STORAGE_KEY } from "../../browser/popup-view";

import { styleShell } from "./popup-shell";

describe("styleShell", () => {
  const styleWith = (stored: string | null, prefersDark: boolean) => {
    if (stored == null) {
      localStorage.removeItem(POPUP_THEME_STORAGE_KEY);
    } else {
      localStorage.setItem(POPUP_THEME_STORAGE_KEY, stored);
    }
    window.matchMedia = jest.fn().mockReturnValue({ matches: prefersDark });
    jest.mocked(chrome.extension.getViews).mockReturnValue([]);

    styleShell();

    return document.documentElement.className;
  };

  afterEach(() => {
    document.documentElement.className = "";
    localStorage.clear();
  });

  it.each([
    ["light", true, "theme_light"],
    ["dark", false, "theme_dark"],
  ])("keeps an explicit %s regardless of the OS", (stored, prefersDark, expected) => {
    expect(styleWith(stored, prefersDark)).toBe(expected);
  });

  it.each([
    [null, true, "theme_dark"],
    [null, false, "theme_light"],
    ["system", true, "theme_dark"],
    ["sepia", false, "theme_light"],
  ])("follows the OS for %s (prefersDark=%s)", (stored, prefersDark, expected) => {
    expect(styleWith(stored, prefersDark)).toBe(expected);
  });

  describe("width", () => {
    const widthAt = (url: string, tabViews: Window[] = []) => {
      window.history.replaceState(null, "", url);
      window.matchMedia = jest.fn().mockReturnValue({ matches: false });
      jest
        .mocked(chrome.extension.getViews)
        .mockImplementation(({ type }: { type?: string } = {}) => (type === "tab" ? tabViews : []));

      styleShell();

      return document.body.style.width;
    };

    afterEach(() => {
      document.body.style.width = "";
      window.history.replaceState(null, "", "/");
    });

    it("sizes the popup even when the browser doesn't list it as one", () => {
      expect(widthAt("/popup/index.html")).toBe("480px");
    });

    it("uses the stored width", () => {
      localStorage.setItem(POPUP_WIDTH_STORAGE_KEY, "wide");
      expect(widthAt("/popup/index.html?uilocation=popup")).toBe("600px");
    });

    it("leaves pop-outs and tabs unsized", () => {
      expect(widthAt("/popup/index.html?uilocation=popout")).toBe("");
      expect(widthAt("/popup/index.html?uilocation=tab")).toBe("");
      expect(widthAt("/popup/index.html", [window])).toBe("");
    });
  });
});
