// Only plain text, fixed destinations and named fields cross the publishing boundary.
const SiteContent = (() => {
  const baseSite = { ...SITE }, baseBank = { ...BANK };
  const benefits = JSON.parse(JSON.stringify(BENEFITS));
  const sections = {
    brand: ["社團資料", "content", {
      name:["社團簡稱", SITE.name], fullName:["中文全名", SITE.fullName], enName:["英文全名", SITE.enName],
      instagram:["社團 Instagram 網址", SITE.instagram, "url"], email:["社團信箱", SITE.email, "email"],
      slogan:["頁尾標語","一起用奶油、麵粉和糖，做出讓人開心的甜點。","long"],
      contact:["聯絡連結名稱","聯絡我們"]
    }],
    home: ["首頁與內容列表", "content", {
      title:["首頁大標題","中山大學\n甜點研究社","long"], events:["首頁社課區","近期社課・活動"],
      signIn:["登入按鈕","用 Google 登入 →"], profile:["登入後按鈕","我的 Profile →"],
      more:["查看更多","VIEW MORE →"], upcoming:["近期列表","即將舉行"], archive:["過去列表","過去的社課與活動"],
      noEvents:["沒有近期社課","目前沒有即將舉行的社課"], noNews:["沒有公告","目前沒有公告"],
      noAlbums:["沒有相簿","還沒有相簿"], noRecipes:["沒有食譜","還沒有食譜"],
      photos:["相簿準備中","照片整理中，敬請期待！"], recipe:["食譜準備中","食譜 PDF 整理中，敬請期待！"],
      noEvent:["活動失效說明","找不到這堂社課或活動，請確認連結或返回列表。"],
      photoTag:["相簿列表提示","照片整理中"], recipeTag:["食譜列表提示","食譜整理中"],
      noNewsDetail:["公告失效說明","找不到這則公告，請返回列表。"], noRecipeDetail:["食譜失效說明","找不到這份食譜，請返回列表。"],
      noAlbumDetail:["相簿失效說明","相簿不存在或目前無權查看。請用參與活動的帳號登入。"],
      cloud:["相簿連結","雲端相簿資料夾 →"]
    }],
    nav:["導覽與頁面標題","content",{}],
    login:["登入與首次填寫","content",{
      welcome:["歡迎詞","歡迎來到 YUMYUM"], guide:["登入說明","用 Google 帳號登入，不用另外記密碼。\n第一次登入就會自動建立帳號。","long"],
      button:["登入按鈕","使用 Google 帳號登入"], first:["首次登入標題","第一次登入：補上基本資料"],
      info:["首次登入說明","只需要填一次，之後報名社課就會自動帶入。","long"],
      note:["填寫後提醒","完成後是「非社員」。學期社員請在學期初的申請期間另外申請。","long"]
    }],
    faq:["常見問題","content",{items:["問題與回答", FAQ, "faq"]}],
    member:["社員制度與申請","operations",{
      notChosen:["未錄取說明","你一樣可以在社課開放非社員報名時報名。"],
      noRecords:["個人頁空白提醒","還沒有報名紀錄，"],
      goEvents:["瀏覽社課按鈕","去看看社課 →"],
      title:["制度標題","社員制度"],
      system:["制度介紹","申請期間：僅開放學期社員申請，無單堂社員申請管道。\n抽選結果：抽中者須於期限內繳清學期社費，待最終名單公布後取得學期社員資格。\n未抽中者：已於期限內完成申請但未抽中者，自動列入候補。最終名單公布時仍未遞補者，成為單堂社員。\n未申請者：未於期限內完成申請者，皆為非社員。\n社課依序開放報名：學期社員 → 單堂社員 → 非社員","long"],
      before:["申請前提醒","還不是社員也可以先用 Google 登入，在活動開放非社員報名時報名。","long"],
      pending:["名單定案前","最終名單公佈前，身分暫時是非社員。公佈後才會換成新身分組。","long"],
      receipt:["申請送出","已收到你的申請"], results:["公布通知說明","學期社員中選者會先收到通知，候補結束後，單堂社員於名單定案後通知。","long"],
      overdue:["逾期處理說明","逾期未繳將由幹部確認是否移至候補，請盡快聯絡幹部。","long"],
      waiting:["候補提醒","有名額時幹部會遞補，遞補後這裡會出現繳費方式。","long"],
      chosen:["中選提醒","繳清社費、幹部公布最終名單後才生效。在那之前身分暫時是非社員。","long"],
      singleResult:["單堂社員結果說明","你可以比非社員更早報名社課和社員限定活動，費用依各活動公告為準。","long"],
      member:["學期社員報名提醒","學期社員可優先報名，每堂課都要自行選場次，未報名不保留名額。","long"],
      faqIntro:["常見問題頁引言","身分權益與學期社員申請，請見"],
    }],
    signup:["報名須知與繳費提醒","operations",{
      walkIn:["免報名活動","不需要報名，歡迎直接來現場！"],
      later:["未公布場次","場次還沒公布，敬請期待！"],
      guest:["未登入提醒","報名需要先登入。"],
      limited:["社員限定說明","學期社員&單堂社員"],
      inQueue:["候補中提醒","有名額釋出時幹部會幫你遞補，並寄信通知。"],
      grouped:["幹部分組說明","依「想同組的人」分組，每個場次分開排，已取消的不列入。","long"],
      tool:["分組工具說明","從試算表貼上場次、學號、姓名、想同組的人。多人用頓號隔開，第一列標題會自動略過。","long"],
      reserve:["保留步驟","選好場次送出就先保留名額"], lottery:["抽籤說明","期間內登記即可，幹部依身分順序抽籤。","long"],
      friends:["共同參與人","對方也報名同一場次時，幹部會依分組人數安排同組。","long"],
      attendance:["出席提醒","食材份量依報名人數準備，報名了請務必出席 🙏","long"],
      queue:["候補說明","名額釋出後，幹部會依序遞補。","long"],
      pay:["保留後繳費提醒","完成匯款後填下面的資料送出，幹部對帳完成才算報名成功。","long"],
      review:["待對帳提醒","幹部確認收款後才會顯示報名成功並寄出確認信。","long"],
      success:["報名成功提醒","請留意信箱中的報名確認信。需要更改請聯絡幹部。","long"],
      done:["活動結束","已經結束囉，期待下一次！"], change:["資料更正","資料填錯或需要更改場次，請"]
    }],
    bank:["匯款與繳費設定","both",{
      bank:["銀行代碼（3 位）",BANK.bank], account:["帳號",BANK.account],
      name:["戶名",BANK.name], memo:["匯款備註",BANK.memo]
    }],
    mail:["Email 通知模板","both",{
      sender:["寄件人顯示名稱","YUMYUM 甜點研究社"], prefix:["主旨前綴","【YUMYUM】"],
      footer:["信尾","中山大學甜點研究社｜最新狀態以登入後的網站紀錄為準。","long"],
      resultButton:["入社按鈕","查看錄取結果"], doneButton:["成功按鈕","查看報名紀錄"], actionButton:["待完成按鈕","完成報名"]
    }]
  };
  const pages = {index:["首頁","HOME"], news:["最新公告","NEWS"], event:["社課活動","EVENT"], gallery:["活動相簿","GALLERY"],
    recipe:["食譜","RECIPE"], membership:["成為社員","MEMBERSHIP"], about:["關於我們","ABOUT"], faq:["常見問題","FAQ"], login:["登入","LOGIN"], profile:["我的資料","PROFILE"]};
  for (const [key,[zh,en]] of Object.entries(pages)) {
    sections.nav[2][key] = [zh+"・中文", zh];
    sections.nav[2][key+"En"] = [zh+"・英文",en];
  }
  for (const b of benefits) {
    sections.member[2][b.role+"Fee"] = [b.name+"・費用說明",b.fee,"long"];
    sections.member[2][b.role+"Rights"] = [b.name+"・權益（每行一項，不包含的項目以 - 開頭）",b.items.map(([ok,t])=>(ok?"":"- ")+t).join("\n"),"long"];
  }
  const templates = {confirmed:["報名成功","報名已確認，期待與你見面！"], promoted:["候補遞補成功","你已取得遞補名額，請於期限內完成報名。"],
    held:["社課繳費截止提醒","請確認下列報名期限與繳費狀態。"],published:["學期社員中選通知","請查看本學期的申請結果與後續步驟。"],
    offer:["學期社員遞補成功・繳費通知","你已遞補為學期社員，請確認下方資訊。"],finalized:["社員最終結果","本學期社員名單已定案。"],
    single:["單堂社員錄取通知","恭喜你錄取本學期的單堂社員！"]};
  for (const [key,[title,body]] of Object.entries(templates)) {
    sections.mail[2][key] = [title+"・主旨", title];
    sections.mail[2][key+"Body"] = [title+"・內文",body,"long"];
  }

  sections.mail[2].general = ["主旨","【YUMYUM】社團通知"];
  sections.mail[2].generalBody = ["內文","大家好，\n\n這裡是中山大學甜點研究社。想跟大家分享以下消息：\n\n【請填寫通知內容】\n\n如有疑問，歡迎直接回信。謝謝大家！\n\n中山大學甜點研究社 YUMYUM","long"];
  const mailGroups = {
    general:["通用信件",["general","generalBody"]],
    ...Object.fromEntries(Object.entries(templates).map(([key,[title]])=>[key,[title,[key,key+"Body"]]])),
    common:["自動通知共用設定",["sender","prefix","footer","resultButton","doneButton","actionButton"]]
  };
  // 固定文案只取程式內的值，不套用先前發布的版本。
  const {home,nav,login,member,signup,...editable} = sections;
  const {instagram:ig,email:contactEmail} = sections.brand[2];
  editable.brand = ["社團資料","content",{instagram:ig,email:contactEmail}];
  function normalize(id, body={}) {
    const data = {...body};
    if (id==="brand" && (!data.email || "fullName" in data)) data.email = baseSite.email;
    if (id==="bank" && "feeMemo" in data) data.memo = baseBank.memo;
    return data;
  }

  const localKey = "ym-site-content-v1";
  const read = () => Store.live ? Store.setting("cms") || {} : JSON.parse(localStorage.getItem(localKey) || "{}");
  let published = {};
  const defaults = id => Object.fromEntries(Object.entries(editable[id][2]).map(([k,v])=>[k,v[1]]));
  function allowed(id) {
    if (!Object.hasOwn(editable,id) || currentUser()?.role !== "staff") return false;
    return !Store.live || Backend.scope === "both" || (sections[id][1] !== "both" && Backend.canManage(sections[id][1]));
  }
  function text(id,k) {
    const value = editable[id] && Object.hasOwn(editable[id][2],k) ? published[id]?.body?.[k] : null;
    return typeof value === "string" && value.trim() ? value : sections[id][2][k][1];
  }
  function faq() {
    const items = published.faq?.body?.items;
    return Array.isArray(items) ? items.filter(f=>typeof f?.q==="string" && typeof f.a==="string") : FAQ;
  }
  const instagram = s => /^https:\/\/(www\.)?instagram\.com\/[a-z0-9_.]+\/?$/i.test(s);
  const email = s => /^[^\s@<>,;?]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(s);
  function apply() {
    try { published = read(); } catch { published = {}; }
    for (const id of ["brand","bank"]) if (published[id]) published[id]={...published[id],body:normalize(id,published[id].body)};
    for (const key of ["name","fullName","enName"]) SITE[key] = text("brand",key);
    SITE.instagram = instagram(text("brand","instagram")) ? text("brand","instagram") : baseSite.instagram;
    SITE.email = email(text("brand","email")) ? text("brand","email") : "";
    for (const k of Object.keys(baseBank)) BANK[k] = text("bank",k);
    for (const b of BENEFITS) {
      b.fee = text("member",b.role+"Fee");
      b.items = text("member",b.role+"Rights").split("\n").map(s=>s.trim()).filter(Boolean).map(s=>[!s.startsWith("-"),s.replace(/^-\s*/,"")]);
    }
    const put = (sel,v) => document.querySelectorAll(sel).forEach(el=>{ el.textContent=v; });
    put(".logo-text strong,.slide-tag",SITE.name);
    put(".logo-text small",SITE.fullName);
    put(".copyright",`© ${new Date().getFullYear()} ${SITE.fullName} ${SITE.enName}. All rights reserved.`);
    const footer = $(".footer-about p");
    footer.replaceChildren(text("brand","slogan"),document.createElement("br"),SITE.enName);
    $('.social a[aria-label="Instagram"]').href=SITE.instagram;
    const mail = $('.social a[aria-label="Email"]');
    mail.style.display = SITE.email ? "" : "none";
    const contact = $("[data-contact]");
    mail.href = contact.href = SITE.email ? "mailto:"+SITE.email : SITE.instagram;
    contact.textContent=text("brand","contact");
    for (const a of document.querySelectorAll(".main-nav a")) {
      const key=a.getAttribute("href").split(".")[0];
      if (!pages[key]) continue;
      const span=document.createElement("span");
      span.textContent=text("nav",key);
      a.replaceChildren(text("nav",key+"En"),span);
    }
    const key = document.body.dataset.page.replace("-detail","");
    if (pages[key]) {
      put(".page-hero .zh",text("nav",key));
      put(".page-hero h1",text("nav",key+"En"));
    }
    if (key==="home") {
      put(".hero-card h2",text("home","title"));
      put("#hero-login",text("home","signIn"));
      put(".section-head .view-more",text("home","more"));
      document.querySelectorAll(".section-title .zh").forEach((el,i)=>el.textContent=[text("nav","news"),text("home","events"),text("nav","gallery")][i]);
    }
    if (key==="event") document.querySelectorAll(".section-title .zh").forEach((el,i)=>el.textContent=text("home",i?"archive":"upcoming"));
    if(key==="faq") {
      const link=$('main a[href="membership.html"]');
      link.textContent=text("nav","membership");
      link.parentNode.replaceChildren(text("member","faqIntro")+" ",link,"。");
    }
    if(key==="grouping")put("#g-input + .form-hint",text("signup","tool"));
    if(key==="home")document.querySelectorAll(".section-title .en").forEach((el,i)=>el.textContent=text("nav",["newsEn","eventEn","galleryEn"][i]));
    if (key==="login") {
      put("#login-step h3",text("login","welcome"));
      put("#login-step p:first-of-type",text("login","guide"));
      put("#google-login",text("login","button"));
      put("#profile-step h3",text("login","first"));
      put("#profile-step > p",text("login","info"));
      put("#onboard-form p:last-child",text("login","note"));
    }
    put('.site-footer a[href="faq.html"]',text("nav","faq"));
  }
  return { sections:editable, mailGroups, normalize, defaults, text, faq, apply, allowed, read, localKey, instagram, email };
})();
const siteCopy = (group, field) => esc(SiteContent.text(group,field)).replace(/\n/g,"<br>");
