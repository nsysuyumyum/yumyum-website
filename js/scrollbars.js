// 頁面捲軸浮在內容上方，避免原生捲軸底槽留下固定底色。
(() => {
  if (matchMedia("(forced-colors: active)").matches) return;
  const root = document.documentElement;
  const scroller = document.scrollingElement;
  if (!scroller || !window.PointerEvent) return;
  if (!root.id) root.id = "site-document";
  const axes = [];
  const createAxis = (vertical) => {
    const bar = document.createElement("div");
    bar.className = "page-scrollbar " + (vertical ? "vertical" : "horizontal");
    const makeButton = (direction, label) => {
      const button = document.createElement("button");
      button.type = "button";
      button.tabIndex = -1;
      button.className = "scroll-arrow " + direction;
      button.setAttribute("aria-label", label);
      button.addEventListener("click", () => window.scrollBy({
        [vertical ? "top" : "left"]: direction === "previous" ? -40 : 40, behavior: "instant"
      }));
      return button;
    };
    const track = document.createElement("div");
    track.className = "page-scroll-track";
    const thumb = document.createElement("div");
    thumb.className = "page-scroll-thumb";
    thumb.tabIndex = 0;
    thumb.setAttribute("role", "scrollbar");
    thumb.setAttribute("aria-controls", root.id);
    thumb.setAttribute("aria-label", vertical ? "垂直捲動" : "水平捲動");
    thumb.setAttribute("aria-orientation", vertical ? "vertical" : "horizontal");
    thumb.setAttribute("aria-valuemin", "0");
    track.appendChild(thumb);
    bar.append(makeButton("previous", vertical ? "向上捲動" : "向左捲動"), track,
      makeButton("next", vertical ? "向下捲動" : "向右捲動"));
    document.body.appendChild(bar);
    const axis = { bar, track, thumb, vertical, max: 0, travel: 0 };
    const coordinate = e => vertical ? e.clientY : e.clientX;
    let drag = null;
    const moveTo = value => window.scrollTo({
      [vertical ? "top" : "left"]: value, behavior: "instant"
    });
    thumb.addEventListener("pointerdown", e => {
      if (e.button !== 0) return;
      e.preventDefault();
      drag = { start: coordinate(e), value: vertical ? scrollY : scrollX };
      thumb.setPointerCapture(e.pointerId);
    });
    thumb.addEventListener("pointermove", e => {
      if (drag && axis.travel > 0) moveTo(drag.value + (coordinate(e) - drag.start) * axis.max / axis.travel);
    });
    const stop = () => { drag = null; };
    thumb.addEventListener("pointerup", stop);
    thumb.addEventListener("pointercancel", stop);
    thumb.addEventListener("lostpointercapture", stop);
    track.addEventListener("pointerdown", e => {
      if (e.target !== track || !axis.travel) return;
      const rect = track.getBoundingClientRect();
      const pos = coordinate(e) - (vertical ? rect.top : rect.left);
      const size = vertical ? thumb.offsetHeight : thumb.offsetWidth;
      moveTo(Math.max(0, Math.min(1, (pos - size / 2) / axis.travel)) * axis.max);
    });
    thumb.addEventListener("keydown", e => {
      const value = vertical ? scrollY : scrollX;
      const steps = { ArrowUp: -40, ArrowLeft: -40, ArrowDown: 40, ArrowRight: 40,
        PageUp: -(vertical ? root.clientHeight : root.clientWidth),
        PageDown: vertical ? root.clientHeight : root.clientWidth, Home: -axis.max, End: axis.max };
      if (!(e.key in steps)) return;
      e.preventDefault();
      moveTo(value + steps[e.key]);
    });
    axes.push(axis);
  };
  createAxis(true);
  createAxis(false);
  root.classList.add("has-page-scrollbars");
  const update = () => {
    const sizes = axes.map(({ vertical }) => {
      const view = vertical ? root.clientHeight : root.clientWidth;
      const total = vertical ? scroller.scrollHeight : scroller.scrollWidth;
      return { view, total, max: Math.max(0, total - view) };
    });
    axes.forEach((axis, i) => {
      const { view, total, max } = sizes[i];
      axis.max = max;
      axis.bar.hidden = !max;
      axis.bar.classList.toggle("other-axis", sizes[1 - i].max > 0);
      if (!max) return;
      const length = axis.vertical ? axis.track.clientHeight : axis.track.clientWidth;
      const size = Math.min(length, Math.max(24, length * view / total));
      axis.travel = length - size;
      const value = axis.vertical ? scrollY : scrollX;
      axis.thumb.style[axis.vertical ? "height" : "width"] = size + "px";
      axis.thumb.style[axis.vertical ? "top" : "left"] = (max ? value / max * axis.travel : 0) + "px";
      axis.thumb.setAttribute("aria-valuemax", String(Math.round(max)));
      axis.thumb.setAttribute("aria-valuenow", String(Math.round(value)));
    });
  };
  let frame = 0;
  const schedule = () => {
    if (!frame) frame = requestAnimationFrame(() => { frame = 0; update(); });
  };
  addEventListener("scroll", schedule, { passive: true });
  addEventListener("resize", schedule);
  if ("ResizeObserver" in window) {
    const observer = new ResizeObserver(schedule);
    observer.observe(document.body);
    observer.observe(root);
  }
  update();
})();
