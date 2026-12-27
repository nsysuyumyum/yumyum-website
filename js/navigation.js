// 在其他腳本和遠端資料就緒前，先讓手機選單可用。
(() => {
  const fonts = document.querySelector("#site-fonts");
  if (fonts) {
    if (fonts.sheet) fonts.media = "all";
    else fonts.addEventListener("load", () => { fonts.media = "all"; }, { once: true });
  }
  const el = document.getElementById("site-header");
  const toggle = el.querySelector(".menu-toggle");
  const nav = el.querySelector(".main-nav");
  const bar = el.querySelector(".header-bar");
  const setBarH = () => document.documentElement.style.setProperty("--bar-h", bar.getBoundingClientRect().height + "px");
  setBarH();
  if ("ResizeObserver" in window) new ResizeObserver(setBarH).observe(bar);
  else addEventListener("resize", setBarH);

  const setOpen = open => {
    nav.classList.toggle("open", open);
    toggle.setAttribute("aria-expanded", String(open));
  };
  const closeMenu = () => setOpen(false);
  toggle.addEventListener("click", () => {
    setOpen(!nav.classList.contains("open"));
    if (nav.classList.contains("open")) nav.querySelector("a").focus({ preventScroll: true });
  });
  nav.addEventListener("click", closeMenu);
  document.addEventListener("pointerdown", e => {
    if (!bar.contains(e.target)) closeMenu();
  });
  document.addEventListener("keydown", e => {
    if (e.key !== "Escape" || !nav.classList.contains("open")) return;
    closeMenu();
    toggle.focus({ preventScroll: true });
  });
  matchMedia("(max-width: 960px)").addEventListener("change", closeMenu);
  addEventListener("pageshow", closeMenu);

  // 只預取使用者停留的站內靜態頁面，不碰會員資料或登入流程。
  const network = navigator.connection;
  if (network?.saveData || /2g/.test(network?.effectiveType || "")) return;
  const warmed = new Set();
  for (const a of nav.querySelectorAll("a:not([aria-current])")) {
    let timer;
    const warm = () => {
      if (warmed.has(a.href) || a.origin !== location.origin || warmed.size >= 3) return;
      warmed.add(a.href);
      const link = document.createElement("link");
      link.rel = "prefetch";
      link.href = a.href;
      document.head.appendChild(link);
    };
    a.addEventListener("pointerenter", () => { timer = setTimeout(warm, 100); });
    a.addEventListener("pointerleave", () => clearTimeout(timer));
    a.addEventListener("focus", warm);
  }
})();
