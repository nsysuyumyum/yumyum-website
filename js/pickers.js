// 保留原生欄位的手動輸入、表單驗證及事件。觸控裝置使用系統選擇器。
(() => {
  const desktop = matchMedia("(min-width: 761px) and (pointer: fine)");
  const dates = 'input[type=date],input[type=time],input[type=datetime-local]';
  const pad = n => String(n).padStart(2,"0");
  const iso = d => d.toISOString().slice(0,10);
  const dateAt = (day, offset=0) => {
    const d = new Date(day+"T00:00:00Z");
    d.setUTCDate(d.getUTCDate()+offset);
    return d;
  };
  function openPicker(input) {
    const hasDate = input.type !== "time", hasTime = input.type !== "date";
    const now = NOW(), todayKey = now.slice(0,10);
    const min = hasDate ? input.min.slice(0,10) : "";
    const max = hasDate ? input.max.slice(0,10) : "";
    const clamp = key => min && key<min ? min : max && key>max ? max : key;
    let day = clamp(hasDate && input.value ? input.value.slice(0,10) : todayKey);
    let month = day.slice(0,7);
    const clock = (input.value || now).split("T").pop().split(":");
    const dialog = document.createElement("dialog");
    dialog.className = "date-panel";
    dialog.setAttribute("aria-labelledby","picker-label");
    dialog.innerHTML = `<header><h2 id="picker-label">選擇${hasDate ? hasTime ? "日期與時間" : "日期" : "時間"}</h2>
      <button type="button" data-dismiss aria-label="取消並關閉">×</button></header>
      ${hasDate ? `<div class="month-nav">
        <button type="button" data-prev aria-label="上個月">‹</button>
        <select aria-label="年份" data-year></select><select aria-label="月份" data-month></select>
        <button type="button" data-next aria-label="下個月">›</button></div>
        <div class="weekdays" aria-hidden="true">${[..."日一二三四五六"].map(x=>"<span>"+x+"</span>").join("")}</div>
        <div class="month-days" role="group" aria-label="日期"></div>` : ""}
      ${hasTime ? `<div class="clock-row"><span>台灣時間</span><select aria-label="小時" data-hour></select>
        <b>：</b><select aria-label="分鐘" data-minute></select></div>` : ""}
      <p role="status"></p>
      <footer><button type="button" data-clear>清除</button><button type="button" data-current>${hasDate ? "今天" : "現在"}</button>
        <button type="button" class="btn-sm dark" data-apply>確定</button></footer>`;
    const find = selector => dialog.querySelector(selector);
    const range = (select, start, end, value, suffix="") => {
      select.replaceChildren();
      for (let i=start;i<=end;i++) select.add(new Option(pad(i)+suffix,pad(i)));
      select.value = pad(value);
    };
    const hour = find("[data-hour]"), minute = find("[data-minute]");
    if (hasTime) {
      range(hour,0,23,clock[0]);
      range(minute,0,59,clock[1]);
    }
    const status = find("[role=status]");
    const check = input.cloneNode(false);
    const value = () => (hasDate ? day : "") + (hasDate && hasTime ? "T" : "") + (hasTime ? hour.value+":"+minute.value : "");
    function preview() {
      check.value = value();
      find("[data-apply]").disabled = !check.validity.valid;
      status.textContent = check.validity.valid ? (hasDate ? day.replaceAll("-"," / ") : "") : check.validationMessage;
    }
    const grid = find(".month-days"), year = find("[data-year]"), months = find("[data-month]");
    function paint(focusDay=false) {
      if (!grid) return preview();
      const first = month+"-01", start = dateAt(first);
      const end = dateAt(first);
      end.setUTCMonth(end.getUTCMonth()+1,0);
      const y = start.getUTCFullYear();
      range(year, Math.max(1,y-10,Number(min.slice(0,4))),Math.min(9999,y+10,max ? Number(max.slice(0,4)) : 9999),y," 年");
      range(months, min.startsWith(y+"-") ? +min.slice(5,7) : 1, max.startsWith(y+"-") ? +max.slice(5,7) : 12,month.slice(5)," 月");
      find("[data-prev]").disabled = (min && first<=min) || month==="0001-01";
      find("[data-next]").disabled = (max && iso(end)>=max) || month==="9999-12";
      grid.replaceChildren();
      for(let i=1;i<=end.getUTCDate();i++) {
        const key = month+"-"+pad(i);
        const btn = document.createElement("button");
        btn.type="button";
        btn.textContent=i;
        btn.dataset.day=key;
        btn.setAttribute("aria-label",key);
        btn.setAttribute("aria-pressed",String(key===day));
        if (key===todayKey) btn.setAttribute("aria-current","date");
        if (i===1) btn.style.gridColumnStart=start.getUTCDay()+1;
        btn.disabled = clamp(key)!==key;
        btn.tabIndex=key===day ? 0 : -1;
        grid.append(btn);
      }
      preview();
      if (focusDay) grid.querySelector('[tabindex="0"]')?.focus();
    }
    function choose(key) {
      day=clamp(key);
      month=day.slice(0,7);
      paint(true);
    }
    function shift(y,m) {
      const d=dateAt(month+"-01");
      d.setUTCFullYear(y,m,0);
      d.setUTCDate(Math.min(+day.slice(8),d.getUTCDate()));
      choose(iso(d));
    }
    if (grid) {
      find("[data-current]").disabled = clamp(todayKey)!==todayKey;
      find("[data-prev]").onclick=()=>shift(+year.value,+months.value-1);
      find("[data-next]").onclick=()=>shift(+year.value,+months.value+1);
      year.onchange=months.onchange=()=>shift(+year.value,+months.value);
      grid.onclick=e=>{ if (e.target.dataset.day) choose(e.target.dataset.day); };
      grid.onkeydown=e=>{
        const move={ArrowLeft:-1,ArrowRight:1,ArrowUp:-7,ArrowDown:7}[e.key];
        if (!move) return;
        e.preventDefault();
        const next = dateAt(day,move);
        if (next.getUTCFullYear()>0 && next.getUTCFullYear()<10000) choose(iso(next));
      };
    }
    dialog.onchange=preview;
    find("[data-current]").onclick=()=>{
      if (hasDate) return choose(todayKey);
      const time = NOW();
      hour.value=time.slice(11,13);
      minute.value=time.slice(14,16);
      preview();
    };
    const commit = next => {
      dialog.close();
      if (!input.isConnected || input.disabled || input.readOnly || input.value===next) return;
      input.value=next;
      input.dispatchEvent(new Event("input",{bubbles:true}));
      input.dispatchEvent(new Event("change",{bubbles:true}));
    };
    find("[data-clear]").onclick=()=>commit("");
    find("[data-apply]").onclick=()=>commit(value());
    find("[data-dismiss]").onclick=()=>dialog.close();
    dialog.onclose=()=>dialog.remove();
    dialog.onclick=e=>{
      if (e.target!==dialog) return;
      const r=dialog.getBoundingClientRect();
      if(e.clientX<r.left || e.clientX>r.right || e.clientY<r.top || e.clientY>r.bottom) dialog.close();
    };
    paint();
    document.body.append(dialog);
    dialog.showModal();
    (grid?.querySelector('[tabindex="0"]') || hour)?.focus();
  }
  const eligible = el => el.matches?.(dates) && !el.matches(":disabled") && !el.readOnly;
  document.addEventListener("click", e=>{
    const el=e.target;
    if (!eligible(el) || e.defaultPrevented) return;
    if (desktop.matches && typeof HTMLDialogElement!=="undefined") {
      e.preventDefault();
      openPicker(el);
    } else {
      try { el.showPicker(); e.preventDefault(); } catch { /* 原生輸入 */ }
    }
  });
  document.addEventListener("keydown", e=>{
    if (desktop.matches && eligible(e.target) && (e.key===" " || (e.altKey && e.key==="ArrowDown"))) {
      e.preventDefault();
      openPicker(e.target);
    }
  });

  // 以文字顯示原有 title，焦點離開後還原，觸控裝置不攔截。
  if (!("showPopover" in HTMLElement.prototype)) return;
  const tip=document.createElement("div");
  tip.className="club-tip";
  tip.popover="manual";
  tip.setAttribute("aria-hidden","true");
  let anchor, timer;
  function hideTip() {
    clearTimeout(timer);
    if (anchor) {
      if (!anchor.hasAttribute("title")) anchor.title=tip.textContent;
      anchor=null;
    }
    tip.remove();
  }
  function showTip(e) {
    const el=e.target.closest?.("button[title],a[title],input[title],select[title]");
    if (!desktop.matches || !el?.title || el===anchor) return;
    hideTip();
    anchor=el;
    tip.textContent=el.title;
    if (!el.hasAttribute("aria-label") && el.matches("button.icon-btn")) el.setAttribute("aria-label",el.title);
    el.removeAttribute("title");
    timer=setTimeout(()=>{
      if (!el.isConnected || !el.getClientRects().length || !el.matches(":hover,:focus-visible")) return hideTip();
      document.body.append(tip);
      tip.showPopover();
      const rect=el.getBoundingClientRect();
      tip.style.left=Math.max(8,Math.min(innerWidth-tip.offsetWidth-8,rect.left+(rect.width-tip.offsetWidth)/2))+"px";
      tip.style.top=(rect.top>tip.offsetHeight+12 ? rect.top-tip.offsetHeight-7 : rect.bottom+7)+"px";
    },350);
  }
  document.addEventListener("pointerover",showTip);
  document.addEventListener("focusin",e=>{if(e.target.matches(":focus-visible")) showTip(e);});
  document.addEventListener("pointerout",e=>{if(anchor && !anchor.contains(e.relatedTarget)) hideTip();});
  document.addEventListener("scroll",()=>{ if (tip.isConnected) hideTip(); },true);
  for (const name of ["pointerdown","keydown","focusout"]) document.addEventListener(name,hideTip,true);
})();
