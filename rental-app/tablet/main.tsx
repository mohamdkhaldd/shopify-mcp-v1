import React from "react";
import ReactDOM from "react-dom/client";
import { Capacitor } from "@capacitor/core";
import { startBackend } from "./backend";
import { installNegativeRed } from "../src/utils/negativeRed";

// MK-Tech on the tablet / web: the same screens as the laptop — التأجير
// (src/) or التشغيل (operations/src/), or the activation / chooser page —
// with window.api served by the in-app backend instead of Electron.
// the web version keeps a copy on the phone so it opens without internet
if (!Capacitor.isNativePlatform() && "serviceWorker" in navigator) navigator.serviceWorker.register("./sw.js").catch(() => {});

const root = ReactDOM.createRoot(document.getElementById("root")!);
root.render(<div style={{ display: "flex", height: "100vh", alignItems: "center", justifyContent: "center", fontFamily: "Cairo", color: "#64748b" }}>جاري تحميل البرنامج...</div>);

startBackend()
  .then(async ({ page, api }) => {
    window.api = api;
    // each program brings only its own styles
    if (page === "operations") {
      const [{ default: App }, { ThemeProvider }, { BrandProvider }] = await Promise.all([
        import("../operations/src/App"),
        import("../operations/src/theme"),
        import("../operations/src/brand"),
        import("../operations/src/index.css"),
      ]);
      document.title = "MK-Tech إدارة المعدات";
      root.render(
        <React.StrictMode>
          <ThemeProvider>
            <BrandProvider>
              <App />
            </BrandProvider>
          </ThemeProvider>
        </React.StrictMode>,
      );
      return;
    }
    const [{ default: App }, { default: Launcher }, { ThemeProvider }] = await Promise.all([
      import("../src/App"),
      import("../src/components/Launcher"),
      import("../src/theme"),
      import("../src/index.css"),
    ]);
    root.render(
      <React.StrictMode>
        <ThemeProvider>{page === "launcher" ? <Launcher /> : <App />}</ThemeProvider>
      </React.StrictMode>,
    );
  })
  .catch((err: unknown) =>
    root.render(<div style={{ padding: 24, fontFamily: "Cairo", direction: "rtl", color: "#be123c" }}>حصل خطأ وقت تشغيل البرنامج: {String((err as Error)?.message ?? err)}</div>),
  );

// خانات الأرقام: المتصفح من غير step بيقبل أرقام صحيحة بس (١٫٥٠ يطلع "قيمة مش صالحة").
// أي خانة رقم في البرنامج بتقبل كسور (قروش) — بنحط step="any" على كل واحدة تظهر.
if (typeof document !== "undefined") {
  const allowDecimals = (root: ParentNode) =>
    root.querySelectorAll?.("input[type=number]:not([step])").forEach((el) => el.setAttribute("step", "any"));
  allowDecimals(document);
  new MutationObserver(() => allowDecimals(document)).observe(document.documentElement, { childList: true, subtree: true });
}


installNegativeRed();
