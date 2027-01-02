// Standalone Google Apps Script. Only the club Gmail owner should have edit access.
const SITE = "https://nsysuyumyum.github.io/";
const RPC = "https://atmnhnndhzpeseapbkxc.supabase.co/rest/v1/rpc/club_mail_worker";
const PUBLIC_KEY = "sb_publishable_83XZ7qPl6ttUPTjMCbgFiw_QrhK8Bpa";
const RESERVE = 20;

function checkSetup() {
  worker("check");
  console.log("連線成功，今日剩餘收件人配額 " + MailApp.getRemainingDailyQuota());
}

function worker(action, id, results) {
  // Running worker manually from the editor supplies no action.
  if (action === undefined) return checkSetup();
  const key = PropertiesService.getScriptProperties().getProperty("MAIL_KEY");
  if (!key) throw Error("請先設定 MAIL_KEY");
  const response = UrlFetchApp.fetch(RPC, {
    method: "post", contentType: "application/json", headers: {apikey: PUBLIC_KEY},
    payload: JSON.stringify({p_key:key, p_action:action, p_id:id || null, p_results:!!results}),
    muteHttpExceptions:true, followRedirects:false
  });
  const code = response.getResponseCode();
  if (code !== 200) {
    let reason = "";
    try { reason = JSON.parse(response.getContentText()).code; } catch (_) {}
    const hint = reason === "PGRST202" ? "，請核對 ClubMail.gs 與 gmail.sql 的函式參數及專案"
      : reason === "42501" ? "，請核對 MAIL_KEY 與函式執行權限" : "";
    throw Error("通知服務連線失敗 HTTP " + code + hint);
  }
  const data = JSON.parse(response.getContentText() || "null");
  if (action !== "claim" && !data?.ok) throw Error("通知狀態未更新");
  return data;
}

// 僅將幹部編輯的信件內文和信尾套用網站長文格式。動態資料一律當作純文字。
// 儲存文字和格式，不直接使用貼上或資料庫提供的 HTML。
function richURL(value) {
  return typeof value==="string" && /^(?:https?:\/\/[^\s<>"']+|[\w-]+(?:\.html)?(?:[?#][^\s<>"']*)?)$/i.test(value);
}
function renderRich(value, plain, base="") {
  if (!value.startsWith("YY1:[")) return null;
  const escape = s => plain ? s : s.replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;").replaceAll('"',"&quot;");
  function node(n, depth) {
    if (typeof n === "string") return escape(n);
    if (!Array.isArray(n) || depth>48) throw new Error();
    const [tag,attr,children] = n;
    if (tag==="img") {
      const [src,alt]=Array.isArray(attr)?attr:[];
      if(typeof src!=="string" || typeof alt!=="string") return "";
      const web=/^https:\/\/[^\s<>"']+$/i.test(src);
      if (!web && !/^data:image\/(?:webp|png|jpeg);base64,[a-zA-Z0-9+/=]+$/.test(src)) return "";
      return plain ? (alt||"圖片")+(web?" ("+src+")":"") : '<img referrerpolicy="no-referrer" src="'+escape(src)+'" alt="'+escape(alt)+'" style="max-width:100%;height:auto">';
    }
    if (tag==="br") return plain ? "\n" : "<br>";
    if (!["p","div","h2","h3","b","strong","i","em","u","ol","ul","li","a","span","font","s","strike","blockquote"].includes(tag)) throw new Error();
    const body = children.map(child=>node(child,depth+1)).join("");
    if (tag==="a" && richURL(attr)) {
      const url = /^https?:/i.test(attr) ? attr : base+attr.replace(/\.html(?=[?#]|$)/, "");
      return plain ? body+" ("+url+")" : '<a href="'+escape(url)+'" rel="noopener noreferrer">'+body+'</a>';
    }
    if (plain) return (tag==="li"?"• ":"")+body+(/^(div|p|h2|h3|li|blockquote)$/.test(tag)?"\n":"");
    const styles=[];
    if (Array.isArray(attr)) {
      const [face,size,color,align,bold,italic,underline,background,leading]=attr;
      if (typeof background==="string" && /^#[0-9a-f]{6}$/i.test(background)) styles.push("background-color:"+background);
      if (["1","1.25","1.5","1.75","2","2.5"].includes(leading)) styles.push("line-height:"+leading);
      if (["Arial","Georgia","Verdana","Courier New","LXGW WenKai TC","Noto Sans TC"].includes(face)) styles.push("font-family:'"+face+"'");
      if ([1,2,3,4,5,6,7].includes(size)) styles.push("font-size:"+[0,10,13,16,18,24,32,48][size]+"px");
      if (typeof color==="string" && /^#[0-9a-f]{6}$/i.test(color)) styles.push("color:"+color);
      if (["left","right","center","justify"].includes(align)) styles.push("text-align:"+align);
      if (bold) styles.push("font-weight:700");
      if (italic) styles.push("font-style:italic");
      if (underline) styles.push("text-decoration:underline");
    }
    const name = tag==="font" || tag==="a" ? "span" : tag;
    return "<"+name+(styles.length?' style="'+styles.join(";")+'"':"")+">"+body+"</"+name+">";
  }
  try {
    const out=JSON.parse(value.slice(4)).map(n=>node(n,0)).join("");
    return plain ? out.trimEnd() : out;
  } catch { return null; }
}

function mailArticle(value, plain) {
  const formatted = renderRich(String(value),plain,SITE);
  if (formatted !== null) return formatted;
  const safe = text => plain ? text : text.replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;").replaceAll('"',"&quot;");
  const bold = text => safe(text).replace(/\*\*(.+?)\*\*/g,plain ? "$1" : "<strong>$1</strong>");
  function inline(line) {
    let out="", last=0;
    const links=/\[([^\]\n]+)\]\((https?:\/\/[^\s<>"'()]+|[\w-]+(?:\.html)?(?:[?#][^\s<>"'()]*)?)\)/gi;
    for (const m of line.matchAll(links)) {
      const url=/^https?:\/\//i.test(m[2]) ? m[2] : SITE+m[2].replace(/\.html(?=[?#]|$)/, "");
      out+=bold(line.slice(last,m.index));
      out+=plain ? bold(m[1])+" ("+url+")" : '<a style="color:#89512d" href="'+safe(url)+'">'+bold(m[1])+'</a>';
      last=m.index+m[0].length;
    }
    return out+bold(line.slice(last));
  }
  let list=false, out=[];
  for (const line of String(value).split(/\r?\n/)) {
    const heading=line.match(/^(##?)\s+(.+)$/), item=line.match(/^(?:-\s+|•\s*)(.+)$/);
    if (plain) { out.push(inline(heading ? heading[2] : line)); continue; }
    if (Boolean(item)!==list) { out.push(item ? "<ul>" : "</ul>"); list=Boolean(item); }
    if (!line.trim()) { out.push("<br>"); continue; }
    const tag=item ? "li" : heading ? (heading[1]==="#" ? "h2" : "h3") : "div";
    out.push("<"+tag+">"+inline(item ? item[1] : heading ? heading[2] : line)+"</"+tag+">");
  }
  if(list) out.push("</ul>");
  return out.join(plain ? "\n" : "");
}

function renderMail(j) {
  if (!/^[^\s,;<>@]+@[^\s,;<>@]+$/.test(j.to)) throw Error("收件地址格式錯誤");
  const escape = value => String(value).replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;");
  let heading, title, lines, url, button, intro="";
  if (j.kind==="memberExpired" || j.kind==="eventExpired") {
    const member = j.kind==="memberExpired";
    heading = member ? "繳費逾期申請失敗" : "繳費逾期報名取消";
    title = member ? j.semester : j.title;
    intro = member ? "社費繳費逾期，申請已取消並釋出名額。本期為非社員，無法成為單堂社員。" : "繳費逾期，活動報名已取消並釋出名額。";
    lines = member ? [] : [j.date+"　"+(j.time || "")];
    url = SITE + (member ? "membership" : "event-detail?id="+encodeURIComponent(j.classId));
    button = member ? "查看申請結果" : "查看活動";
  } else if (["published","finalized"].includes(j.kind)) {
    const final = j.kind === "finalized";
    heading = final ? "社員最終結果" : j.offer ? "學期社員遞補成功・繳費通知" : "學期社員中選通知";
    title = j.semester;
    url = SITE + "membership";
    button = "查看錄取結果";
    if (j.result === "single") {
      if (final) {
        heading = "單堂社員錄取通知";
        lines = ["恭喜你錄取本學期的單堂社員！", "單堂社員免繳學期社費，無須辦理入社繳費手續。",
          "日後若報名付費社課，請在保留名額後依該場次的通知繳費。"];
      } else {
        lines = [j.demoted ? "你已移出學期社員中選名單。" : "學期社員候補中。若有名額釋出，請留意網站上的遞補結果。",
          "目前無須繳交學期社費。若最終名單公布時未遞補為學期社員，你將成為單堂社員。"];
      }
    } else {
      lines = [j.result === "member" ? (final ? "學期社員" : "學期社員中選，完成繳費並公布最終名單後生效") : "未錄取"];
    }
    if (!final && j.result === "member" && (!j.feeStatus || j.feeStatus === "unpaid")) {
      if (!j.offer) heading += "・繳費通知";
      lines.push("學期社費 NT$" + j.fee, j.due ? "繳費期限 " + j.due : "請查看網站的繳費說明", "如已繳費，請登入確認對帳狀態，勿重複匯款。");
    } else if (!final && j.result === "member") {
      lines = [j.feeStatus === "paid" ? "學期社費已確認，請等待名單定案。" : "已收到繳費資料，請等待幹部對帳，無須再次繳費。"];
    }
  } else {
    const done = j.kind === "confirmed";
    heading = done ? "報名成功" : j.kind === "promoted" ? "候補遞補成功" : "社課繳費截止提醒";
    title = j.title;
    lines = [j.date + "　" + (j.time || "時間待定"), j.place || "地點待定"];
    url = SITE + "event-detail?id=" + encodeURIComponent(j.classId);
    button = done ? "查看報名紀錄" : "完成報名";
    if (done) lines.push("報名已確認，期待與你見面！");
    else {
      heading += j.fee > 0 ? "・請完成繳費" : "・請完成報名";
      lines.push("截止時間 " + j.deadline + "（台灣時間）",
        j.fee > 0 ? "應繳 NT$" + j.fee + "。請登入查看匯款資訊，匯款後填寫末五碼及時間，待幹部確認。" : "本場免繳費，請登入送出報名資料。",
        "逾期未完成將釋出名額。");
    }
  }
  const copy = j.copy || {};
  const field = (key, fallback) => typeof copy[key] === "string" && copy[key].trim() ? copy[key].trim() : fallback;
  const kind = j.offer ? "offer" : j.kind === "finalized" && j.result === "single" ? "single" : j.kind;
  if (["confirmed","promoted","held","published","offer","finalized","single","memberExpired","eventExpired"].includes(kind)) {
    if (!(kind === "published" && j.result !== "member")) {
      heading = field(kind, heading);
      intro = field(kind + "Body", intro);
      if (intro) {
        if (kind === "confirmed") lines.pop();
        if (kind === "single") lines.shift();
      }
    }
  }
  if (!kind.endsWith("Expired")) button = field(["published","finalized"].includes(j.kind) ? "resultButton" : j.kind === "confirmed" ? "doneButton" : "actionButton",button);
  const subject = (field("prefix","【YUMYUM】") + heading + "｜" + title).replace(/[\r\n]+/g," ").slice(0,200);
  const foot = field("footer","中山大學甜點研究社｜最新狀態以登入後的網站紀錄為準。");
  return {to:j.to, name:field("sender","YUMYUM 甜點研究社").replace(/[\r\n]+/g," "), subject,
    body:[heading,title,...(intro ? [mailArticle(intro,true)] : []),...lines,button,url,mailArticle(foot,true)].join("\n"),
    htmlBody:'<div style="background:#f7efe3;color:#3b2a24;padding:24px;max-width:540px;margin:auto;line-height:1.7">' +
      '<b>YUMYUM　甜點研究社</b><h2>' + escape(heading) + '</h2><h3>' + escape(title) + '</h3>' +
      (intro ? mailArticle(intro,false) : "") + lines.map(line=>'<p>'+escape(line)+'</p>').join("") +
      '<a style="display:inline-block;background:#523629;color:white;padding:10px 18px;border-radius:24px" href="' + url + '">' + escape(button) + '</a><div style="margin-top:16px">' + mailArticle(foot,false) + '</div></div>'};
}

function sendClubMail() {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(1000)) return;
  try {
    const start = Date.now();
    worker("tick");
    let quota = MailApp.getRemainingDailyQuota();
    for (let n=0; n<10 && quota>0 && Date.now()-start<45000; n++) {
      const job = worker("claim", null, quota>RESERVE);
      if (!job) break;
      let mail;
      try { mail = renderMail(job); }
      catch (_) { worker("failed",job.id); continue; }
      try { MailApp.sendEmail(mail); }
      catch (_) {
        worker("uncertain",job.id);
        throw Error("寄送結果不明，請核對 Gmail 與通知佇列");
      }
      quota--;
      worker("sent",job.id);
    }
  } finally { lock.releaseLock(); }
}

function enableClubMail() {
  checkSetup();
  if (!ScriptApp.getProjectTriggers().some(t => t.getHandlerFunction()==="sendClubMail"))
    ScriptApp.newTrigger("sendClubMail").timeBased().everyMinutes(1).create();
}

function pauseClubMail() {
  ScriptApp.getProjectTriggers().filter(t => t.getHandlerFunction()==="sendClubMail")
    .forEach(t=>ScriptApp.deleteTrigger(t));
}
