// A section is the unit of publication, concurrency control and rollback.
PAGES.content = () => mountContentEditor($("#cms"),false);

const renderFaqPage = PAGES.faq;
PAGES.faq = function () {
  renderFaqPage();
  const tools = $("#faq-tools");
  if (!SiteContent.allowed("faq")) {
    tools.replaceChildren();
    return;
  }
  if (tools.childElementCount) return;
  tools.innerHTML = `<div class="staff-bar">
    <button class="btn-sm dark" type="button" id="faq-edit" aria-controls="faq-editor" aria-expanded="false">✎ 編輯常見問題</button>
    <span id="faq-result" role="status"></span>
  </div><div id="faq-editor" hidden></div>`;
  const button = $("#faq-edit"), panel = $("#faq-editor");
  button.onclick = () => {
    if (panel.hidden) {
      mountContentEditor(panel,true);
      $("#faq-result").textContent="";
    }
    panel.hidden = !panel.hidden;
    button.setAttribute("aria-expanded",String(!panel.hidden));
    button.textContent = panel.hidden ? "✎ 編輯常見問題" : "收合編輯";
  };
};

function mountContentEditor(root, faqOnly) {
  const cms = SiteContent;
  const ids = Object.keys(cms.sections).filter(k=>(k==="faq")===faqOnly && cms.allowed(k));
  if (root.dataset.ready === ids.join(",") && ids.length) return;
  if (!ids.length) {
    delete root.dataset.ready;
    root.innerHTML='<div class="notice-box">請以有管理權限的幹部帳號登入。<p><a class="btn" href="profile.html">前往個人頁 →</a></p></div>';
    return;
  }
  root.dataset.ready=ids.join(",");
  const notes = {
    brand:"以下資訊會顯示在網站頁尾，供訪客聯絡社團。",
    faq:"新增、刪除或調整順序後，預覽整份問答再發布。",
    bank:"發布後會公開收款資訊，請核對銀行代碼和帳號。",
    mail:"選擇一封信件編輯。發布只更新所選模板，不會立即寄信。"
  };
  let mailKey="general", savedMail={};
  let id, revision, dirty=false, busy=false;
  root.innerHTML=`<div class="${faqOnly ? "faq-edit-layout" : "cms-layout"}">
    ${faqOnly ? "" : `<nav class="cms-menu" aria-label="內容區塊">${ids.map(k=>`<button type="button" data-section="${k}">${cms.sections[k][0]}</button>`).join("")}</nav>`}
    <div class="cms-main">
      <div class="cms-head"><div><small id="cms-version"></small><h2 id="cms-title"></h2></div></div>
      <p id="cms-note" class="form-hint"></p>
      <div id="mail-delivery" hidden></div>
      <form id="cms-form"><div id="cms-fields"></div>
        <div class="cms-actions">
        <button type="submit" class="btn" id="cms-preview">預覽與發布 →</button></div>
      </form>
      <p id="cms-status" role="status" tabindex="-1"></p>
    </div></div>
    <dialog class="cms-dialog" aria-labelledby="cms-dialog-title">
      <div class="cms-head"><h2 id="cms-dialog-title"></h2><button type="button" class="btn-sm" id="cms-close">關閉</button></div>
      <div id="cms-body"></div></dialog>`;
  const form=$("#cms-form"), fields=$("#cms-fields"), status=$("#cms-status"), dialog=root.querySelector("dialog"), body=$("#cms-body");
  const message = s => {status.textContent=s; status.focus();};
  const toggle = on => {
    busy=on;
    root.querySelectorAll(":is(#cms-form,.cms-dialog,.cms-menu,.cms-head) :is(button,input,textarea)").forEach(el=>{el.disabled=on;});
    fields.querySelectorAll(".rich-tools select").forEach(el=>{el.disabled=on;});
    fields.querySelectorAll(".rich-edit").forEach(el=>{el.contentEditable=String(!on);});
  };
  function mark() { dirty=true; status.textContent="尚未發布"; }
  form.oninput=mark;
  window.addEventListener("beforeunload",e=>{if (dirty) {e.preventDefault();e.returnValue="";}});
  dialog.oncancel=e=>{if (busy) e.preventDefault();};
  $("#cms-close").onclick=()=>dialog.close();
  function show(title) {
    $("#cms-dialog-title").textContent=title;
    body.replaceChildren();
    if (!dialog.open) dialog.showModal();
    dialog.scrollTop=0;
  }
  function faqRow(item) {
    const row=document.createElement("fieldset");
    row.innerHTML=`<legend></legend>
      <label>問題<input required maxlength="140" data-question></label>
      <label>回答<textarea required rows="3" maxlength="2500" data-answer></textarea></label>
      <div class="cms-row"><button type="button" class="btn-sm" data-up>上移</button><button type="button" class="btn-sm" data-down>下移</button><button type="button" class="btn-sm" data-delete>刪除</button></div>`;
    row.querySelector("input").value=item.q;
    row.querySelector("textarea").value=item.a;
    addRichEditor(row.querySelector("textarea"));
    row.querySelector("[data-up]").onclick=()=>{if(row.previousElementSibling){row.previousElementSibling.before(row);number();}};
    row.querySelector("[data-down]").onclick=()=>{if(row.nextElementSibling){row.before(row.nextElementSibling);number();}};
    row.querySelector("[data-delete]").onclick=async ()=>{
      if ($("#cms-list").childElementCount===1) return message("請至少保留一題。");
      if(await confirmAction("刪除問答", "刪除", "刪除這組問答？發布後才會生效。", true)){row.remove();number();}
    };
    $("#cms-list").append(row);
    return row;
  }
  function number() {
    fields.querySelectorAll("legend").forEach((el,i)=>el.textContent="問題 "+(i+1));
    mark();
    fields._draft?.save();
  }
  function fill(data) {
    fields._draft?.detach();
    fields.replaceChildren();
    const values={...cms.defaults(id),...cms.normalize(id,data)};
    const mail = id==="mail";
    if (mail) {
      const menu=document.createElement("div");
      menu.className="mail-menu";
      for(const [key,[title]] of Object.entries(cms.mailGroups)){
        const button=document.createElement("button");
        button.type="button";
        button.textContent=title;
        button.dataset.mail=key;
        button.setAttribute("aria-pressed",String(key===mailKey));
        button.onclick=async ()=>{
          if(busy || key===mailKey || (dirty && !await confirmAction("切換信件", "放棄並切換", "切換信件會捨棄未發布的修改，確定切換？", true)))return;
          mailKey=key;
          dirty=false;
          select("mail");
          fields.querySelector('[aria-pressed="true"]').focus({preventScroll:true});
        };
        menu.append(button);
      }
      const title=document.createElement("h3"),hint=document.createElement("p");
      title.textContent=cms.mailGroups[mailKey][0];
      hint.className="form-hint";
      hint.textContent=mailKey==="general"?"可直接帶入目前的主旨和內文，請在 Gmail 選擇寄件帳號、填寫收件人並確認寄出。":
        mailKey==="common"?"以下設定套用至所有自動通知。":"系統會自動加上主旨前綴、活動或學期名稱、相關資訊、操作按鈕和信尾。";
      fields.append(menu,title,hint);
    }
    for (const [k,[label,,type]] of Object.entries(cms.sections[id][2])) {
      if(mail && !cms.mailGroups[mailKey][1].includes(k)) continue;
      if(type==="faq") {
        fields.innerHTML='<div id="cms-list"></div><button type="button" class="btn-sm" id="cms-add">＋ 新增問答</button>';
        values.items.forEach(faqRow);
        number();
        $("#cms-add").onclick=()=>{const row=faqRow({q:"",a:""});number();row.querySelector("input").focus();};
        continue;
      }
      const wrap=document.createElement("label");
      wrap.textContent=mail && mailKey!=="common" ? (k.endsWith("Body")?"內文":"主旨") : label;
      const field=document.createElement(type==="long"?"textarea":"input");
      field.name=k;
      field.value=values[k];
      if(type==="long") field.rows=Math.min(10,Math.max(3,field.value.split("\n").length+1));
      else field.type=type||"text";
      field.maxLength=type==="long"?5000:160;
      field.required=true;
      wrap.append(field);
      fields.append(wrap);
      if (type==="long") addRichEditor(field);
    }
    if(mail && mailKey==="general"){
      const compose=document.createElement("button");
      compose.type="button";
      compose.className="btn outline";
      compose.id="cms-gmail";
      compose.textContent="前往 Gmail 撰寫 ↗";
      compose.onclick=()=>{
        if(!form.reportValidity())return;
        const params=new URLSearchParams({view:"cm",fs:"1",su:form.elements.general.value,body:plainArticle(form.elements.generalBody.value)});
        window.open("https://mail.google.com/mail/?"+params,"_blank","noopener,noreferrer");
      };
      fields.append(compose);
    }
    if(id==="faq" || id==="mail") {
      localDraft(fields,[id,id==="mail"?mailKey:"items"],()=>id==="faq"
        ? {items:[...fields.querySelectorAll("fieldset")].map(row=>({q:row.querySelector("[data-question]").value,a:row.querySelector("[data-answer]").value}))}
        : Object.fromEntries([...fields.querySelectorAll("textarea[name],input[name]")].map(el=>[el.name,el.value])),
        draft=>{fill(draft);mark();fields._draft?.save();});
    }
  }
  async function select(next) {
    if(busy || (dirty && !await confirmAction("切換區塊", "放棄並切換", "切換會捨棄未發布的內容，確定切換？", true))) return;
    id=next;
    const delivery = root.querySelector("#mail-delivery");
    delivery.hidden = id!=="mail";
    if (!delivery.hidden && !delivery.childElementCount) renderMailDelivery(delivery);
    const saved=cms.read()[id];
    if(id==="mail") savedMail=saved?.body||{};
    revision=saved?.revision||0;
    $("#cms-version").textContent=Store.live?"正式網站":"本機預覽・僅此瀏覽器";
    $("#cms-preview").textContent=id==="mail"?"預覽信件 →":"預覽與發布 →";
    $("#cms-title").textContent=cms.sections[id][0];
    $("#cms-note").textContent=notes[id]||"預覽內容後再確認發布。";
    root.querySelectorAll("[data-section]").forEach(el=>el.setAttribute("aria-current",String(el.dataset.section===id)));
    fill(saved?.body||{});
    dirty=false;
    status.textContent="";
  }
  root.querySelectorAll("[data-section]").forEach(el=>el.onclick=()=>select(el.dataset.section));
  async function request(data) {
    if (!cms.allowed(id)) throw Error();
    if (Store.live) return Api.content(id,revision,data);
    const all=cms.read(), old=all[id];
    if((old?.revision||0)!==revision)return {ok:false,code:"conflict"};
    const entry={revision:revision+1,body:data,author:currentUser().name,edited_at:new Date().toISOString()};
    all[id]={...old,...entry};
    localStorage.setItem(cms.localKey,JSON.stringify(all));
    return {ok:true,entry};
  }
  form.noValidate=true;
  form.onsubmit=e=>{
    e.preventDefault();
    if(busy||!form.reportValidity())return;
    let data={};
    if(id==="faq") {
      data.items=Array.from(fields.querySelectorAll("fieldset"),row=>({q:row.querySelector("input").value.trim(),a:row.querySelector("textarea").value.trim()}));
      if(data.items.some(x=>!x.q||!x.a))return message("問題與回答都需要填寫。");
    } else for(const el of fields.querySelectorAll("input,textarea")){
      data[el.name]=el.value.trim();
      if(el.required&&!data[el.name])return message("請填寫"+el.parentNode.textContent);
    }
    if(id==="brand"&&(!cms.instagram(data.instagram)||(data.email&&!cms.email(data.email))))return message("請確認 Instagram 個人頁網址及信箱格式。");
    if(id==="bank"&&(!/^[0-9]{3}$/.test(data.bank)||!/^[0-9]{6,20}$/.test(data.account)))return message("請核對銀行代碼及純數字帳號。");
    if(id==="mail") data={...savedMail,...data};
    if(new Blob([JSON.stringify(data)]).size>95000)return message("內容過長，請縮短後重試。");
    show(id==="mail"?"信件預覽 · "+cms.mailGroups[mailKey][0]:"發布預覽 · "+cms.sections[id][0]);
    const preview=(label,value,formatted=false)=>{
      const h=document.createElement("h3"),p=document.createElement("p");
      h.textContent=label;
      body.append(h);
      if (formatted) body.insertAdjacentHTML("beforeend",articleHTML(value));
      else { p.textContent=value; body.append(p); }
    };
    if(id==="faq")data.items.forEach(x=>preview(x.q,x.a,true));
    else if(id==="mail") {
      showComposedMail(body,mailKey,data,cms);
    } else for(const [k,v] of Object.entries(data)) preview(cms.sections[id][2][k][0],v||"使用 Instagram",cms.sections[id][2][k][2]==="long");
    const publish=document.createElement("button");
    publish.id="cms-publish"; publish.className="btn"; publish.textContent="確認發布";
    body.append(publish);
    publish.onclick=async()=>{
      if(busy)return;
      toggle(true);
      let result;
      try { result=await request(data); } catch {} finally {toggle(false);dialog.close();}
      if(!result?.ok)return message(result?.code==="conflict"?"其他幹部已更新內容。請先複製修改，再重新整理比對。":"發布失敗，內容仍保留。請確認權限、網路及資料庫設定。");
      if(Store.live)Store.setting("cms")[id]=result.entry;
      fields._draft?.clear();
      dirty=false;
      cms.apply();
      select(id);
      if (faqOnly) {
        renderFaqPage();
        $("#faq-edit").click();
        $("#faq-result").textContent="已發布";
        $("#faq-edit").focus();
        $("#faq-tools").scrollIntoView({block:"start"});
      } else message("已發布。其他頁面重新整理後即可查看。");
    };
  };
  select(ids.includes(location.hash.slice(1))?location.hash.slice(1):ids[0]);
};

// 寄送模式獨立於模板表單，切換時保留尚未發布的內容。
async function renderMailDelivery(root) {
  async function request(action="list", id=null) {
    if (Store.live) return Api.operations(action,id);
    const choices = Store.all("users").filter(u=>u.role==="staff" && u.email);
    if (action==="test" && !choices.some(x=>x.id===id)) return {ok:false};
    if (action!=="list") Store.setSetting("recipient",action==="test" ? id : null);
    return {ok:true,choices,recipient:Store.setting("recipient")};
  }
  function draw(data) {
    const receiver = data.choices.find(x=>x.id===data.recipient);
    root.innerHTML = `<details ${data.recipient?"open":""}>
      <summary>自動寄信 <span class="delivery-state ${data.recipient ? "test" : ""}">${data.recipient ? "測試模式" : "正式模式"}</span></summary>
      <p>${data.recipient ? `測試信只寄至 ${esc(receiver?.email || "已失效的帳號（停止寄送）")}` : "通知會寄給實際收件人。"}</p>
      <label>指定幹部信箱<select data-recipient><option value="">請選擇幹部信箱</option>
      ${data.choices.map(x=>`<option value="${esc(x.id)}" ${x.id===data.recipient?"selected":""}>${esc(x.name)} · ${esc(x.email)}</option>`).join("")}</select></label>
      <p class="form-hint">只影響切換後新增的通知。已排入的正式信仍會寄給社員，測試信也保留原收件人。手動在 Gmail 撰寫的信件不受此設定影響。</p>
      <div class="admin-toolbar"><button type="button" class="btn-sm dark" data-mode="test">${data.recipient?"更新測試信箱":"開啟測試模式"}</button>
      ${data.recipient?'<button type="button" class="btn-sm" data-mode="live">恢復正式寄信</button>':""}</div></details>`;
  }
  root.textContent="讀取寄信設定中…";
  try {
    const data = await request();
    if (!data.ok) throw Error();
    draw(data);
  } catch { root.textContent="無法讀取寄信設定，請重新整理。"; return; }
  root.onclick = async e => {
    const btn = e.target.closest("[data-mode]");
    if (!btn || root.hasAttribute("aria-busy")) return;
    const picker = root.querySelector("[data-recipient]");
    const test = btn.dataset.mode==="test";
    if (test && !picker.value) return toast("請先選擇幹部信箱");
    if (!await confirmAction("調整寄信模式", "確認切換", test ? `已排入的正式通知仍會寄給原收件人。確定只將新通知改寄至 ${picker.selectedOptions[0].textContent}？` :
        "確定恢復正式寄信？新通知將寄給實際收件人。")) return;
    root.setAttribute("aria-busy","true");
    try {
      const res = await request(btn.dataset.mode,test ? picker.value : null);
      if (!res.ok) return toast(({sending:"郵件寄送中，請稍後再切換",recipient:"這個信箱已無法使用，請重新選擇",forbidden:"請確認目前帳號有幹部權限"})[res.code] || "無法更新寄信設定，請重新整理後確認寄信模式");
      draw(res);
      toast("寄信模式已更新");
    } catch { toast("請重新整理後核對寄信模式"); }
    finally { root.removeAttribute("aria-busy"); }
  };
}

function showComposedMail(body,key,copy,cms) {
  const defaults=cms.defaults("mail");
  const note=document.createElement("p");
  note.className="form-hint";
  note.textContent=key==="general"?"通用信件會以純文字帶入 Gmail，寄件者依 Gmail 帳號而定。":"以下以範例資料組合，預覽不會寄信。";
  body.append(note);
  const card=document.createElement("article");
  card.className="mail-sample";
  card.innerHTML='<header><div class="sample-subject"></div><strong></strong><small>收件人　陳小晴 &lt;member@example.org&gt;</small></header><div class="sample-content"></div>';
  const shadow=card.lastChild.attachShadow({mode:"open"});
  function draw(kind) {
    const general=kind==="general";
    const job={to:"member@example.org",kind:kind==="offer"?"published":kind==="single"?"finalized":kind,
      title:"草莓生乳捲社課",date:"2027/03/18",time:"18:30–21:00",place:"學生活動中心・烘焙教室",
      classId:"sample",semester:"115-2 學期",fee:["offer","published"].includes(kind)?2000:350,
      deadline:"2027/03/12 18:00",due:"2027/03/12 17:30",result:kind==="single"?"single":"member",
      offer:kind==="offer",feeStatus:"unpaid",copy};
    const mail=general?{subject:copy.general||defaults.general,name:"Gmail 寄件帳號",body:plainArticle(copy.generalBody||defaults.generalBody)}:renderSampleMail(job);
    card.querySelector(".sample-subject").textContent=mail.subject;
    card.querySelector("strong").textContent=mail.name;
    const message=document.createElement("div");
    message.style.cssText="font:14px/1.55 Arial,sans-serif;color:#222;overflow-wrap:anywhere";
    if(general) {message.style.whiteSpace="pre-wrap";message.style.padding="18px";message.textContent=mail.body;}
    else {
      message.innerHTML=mail.htmlBody;
      for(const a of message.querySelectorAll("a")) {
        a.addEventListener("click",e=>e.preventDefault());
        a.setAttribute("aria-disabled","true");
        a.tabIndex=-1;
      }
    }
    shadow.replaceChildren(message);
  }
  if(key==="common") {
    const select=document.createElement("select");
    select.setAttribute("aria-label","預覽通知類型");
    for(const kind of ["confirmed","promoted","held","published","offer","finalized","single","memberExpired","eventExpired"])
      select.add(new Option(cms.mailGroups[kind][0],kind));
    select.onchange=()=>draw(select.value);
    body.append(select);
  }
  body.append(card);
  draw(key==="common"?"confirmed":key);
}
