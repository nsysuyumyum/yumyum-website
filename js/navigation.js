// 在其他腳本和遠端資料就緒前，先讓手機選單可用。
(() => {
  // 舊書籤仍可開啟，保留登入參數和頁內定位。
  if (/^https?:$/.test(location.protocol) && location.pathname.endsWith(".html")) {
    const path = location.pathname.replace(/\/index\.html$/, "/home").replace(/\.html$/, "");
    history.replaceState(history.state, "", path + location.search + location.hash);
  }
  const fonts = document.querySelector("#site-fonts");
  if (fonts) {
    if (fonts.sheet) fonts.media = "all";
    else fonts.addEventListener("load", () => { fonts.media = "all"; }, { once: true });
  }
  const el = document.getElementById("site-header");
  const toggle = el.querySelector(".menu-toggle");
  const nav = el.querySelector(".main-nav");
  // 上半（Logo、登入）固定在最上面；手機版打開的選單接在固定列下方
  const bar = el.querySelector(".header-bar");
  const setBarH = () => {
    const style = document.documentElement.style;
    style.setProperty("--bar-h", bar.getBoundingClientRect().height + "px");
    style.setProperty("--nav-h", nav.getBoundingClientRect().height + "px");
  };
  setBarH();
  if ("ResizeObserver" in window) {
    const sizes = new ResizeObserver(setBarH);
    sizes.observe(bar);
    sizes.observe(nav);
  } else addEventListener("resize", setBarH);
  const desktop = matchMedia("(width > 780px) and (hover: hover)");
  // 導覽列隨頁面捲動淡出，滑鼠預覽時由樣式恢復完整透明度。
  let scrollFrame = 0;
  const updateNavOpacity = () => {
    scrollFrame = 0;
    if (desktop.matches) {
      nav.style.removeProperty("--nav-scroll-opacity");
      return;
    }
    const height = nav.offsetHeight || 1;
    const progress = Math.min(1, Math.max(0, scrollY / height));
    nav.style.setProperty("--nav-scroll-opacity", String(1 - progress));
  };
  const scheduleNavOpacity = () => {
    if (!scrollFrame) scrollFrame = requestAnimationFrame(updateNavOpacity);
  };
  addEventListener("scroll", scheduleNavOpacity, { passive: true });
  addEventListener("resize", scheduleNavOpacity);
  addEventListener("pageshow", scheduleNavOpacity);
  updateNavOpacity();
  const narrow = matchMedia("(max-width: 780px)");
  let hideTimer;
  const keepOpen = () => clearTimeout(hideTimer);
  const closeMenu = () => {
    keepOpen();
    nav.classList.remove("open", "peek", "reveal");
    toggle.setAttribute("aria-expanded", "false");
  };
  // 使用原導覽列，捲動時保持原本的版面高度。跨過選單邊界時留一點時間。
  bar.addEventListener("pointerenter", e => {
    if (desktop.matches || e.pointerType !== "mouse" || nav.classList.contains("open")) return;
    keepOpen();
    setBarH();
    if (narrow.matches || scrollY > 8) nav.classList.add("reveal");
    nav.classList.add("peek");
    if (narrow.matches) {
      toggle.setAttribute("aria-expanded", "true");
      setBarH();
    }
  });
  nav.addEventListener("pointerenter", keepOpen);
  const leave = () => {
    keepOpen();
    if (nav.classList.contains("peek")) hideTimer = setTimeout(closeMenu, 160);
  };
  bar.addEventListener("pointerleave", leave);
  nav.addEventListener("pointerleave", leave);
  narrow.addEventListener("change", closeMenu);
  toggle.addEventListener("click", () => {
    keepOpen();
    nav.classList.remove("peek", "reveal");
    const open = nav.classList.toggle("open");
    setBarH();
    toggle.setAttribute("aria-expanded", open);
  });
  nav.addEventListener("click", closeMenu);
  document.addEventListener("keydown", e => {
    if (e.key !== "Escape" || !nav.matches(".open, .peek, :focus-within")) return;
    if (!narrow.matches && nav.contains(document.activeElement)) bar.querySelector(".logo").focus({ preventScroll: true });
    closeMenu();
    if (narrow.matches) toggle.focus({ preventScroll: true });
  });
  addEventListener("pageshow", closeMenu);

  // 桌機收合時讓中央區域可點穿，透過滑鼠移動喚回導覽。
  let hovering = false;
  let leaveTimer;
  const renderHeader = () => {
    const fold = desktop.matches && scrollY > 4 && !hovering && !el.matches(":has(.logo:focus-visible, .main-nav a:focus-visible)");
    el.classList.toggle("folded", fold);
  };
  const retract = () => {
    hovering = false;
    clearTimeout(leaveTimer);
    leaveTimer = null;
    renderHeader();
  };
  const delayedRetract = () => {
    if (hovering && !leaveTimer) leaveTimer = setTimeout(retract, 180);
  };
  addEventListener("pointermove", e => {
    if (!desktop.matches || e.pointerType !== "mouse") return;
    if (e.clientY > bar.offsetHeight) return delayedRetract();
    clearTimeout(leaveTimer);
    leaveTimer = null;
    if (!hovering) {
      hovering = true;
      renderHeader();
    }
  }, { passive: true });
  document.documentElement.addEventListener("pointerleave", delayedRetract);
  addEventListener("scroll", () => { if (desktop.matches) retract(); }, { passive: true });
  el.addEventListener("focusin", renderHeader);
  el.addEventListener("focusout", () => queueMicrotask(renderHeader));
  desktop.addEventListener("change", () => {
    closeMenu();
    retract();
    scheduleNavOpacity();
  });
  addEventListener("pageshow", retract);
  renderHeader();

  // 只預取使用者停留的站內靜態頁面，不碰會員資料或登入流程。
  const network = navigator.connection;
  if (network?.saveData || /2g/.test(network?.effectiveType || "")) return;
  const warmed = new Set();
  for (const a of nav.querySelectorAll("a:not(.active)")) {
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
