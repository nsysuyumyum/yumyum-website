/* =========================================================
   網站內容資料
   幹部之後只要改這個檔案，網站上的公告、活動、作品、食譜就會跟著更新。
   （之後做後台時，這裡會改成從資料庫讀取）
   標示「範例」的內容是暫定的，請換成真實資料。
   ========================================================= */

const SITE = {
  name: "YUMYUM",
  fullName: "中山大學 甜點研究社",
  enName: "NSYSU Baking Club",
  instagram: "https://www.instagram.com/nsysu_yumyum/",
  email: "nsysu.yumyum@example.com", // 範例：請換成社團信箱
  logo: "", // 放入 Logo 後填 "assets/logo.png"
};

/* 公告分類：class 社課 / event 活動 / member 社員 / notice 一般 */
const NEWS = [
  {
    id: 6, date: "2026.11.20", type: "member", title: "【社員】第二學期社費繳交說明（範例）",
    body: [
      "第二學期社費開放繳交，請於期限內完成。",
      "繳交方式與金額請見社員專區，或洽總務幹部。",
    ],
  },
  {
    id: 5, date: "2026.10.01", type: "class", title: "【社課】10/6、10/7 巴斯克乳酪蛋糕 社課通知",
    body: [
      "本週社課是巴斯克乳酪蛋糕！兩個場次擇一參加即可。",
      "請記得攜帶保鮮盒把成品帶回家。",
    ],
  },
  {
    id: 4, date: "2026.09.19", type: "class", title: "【社課】9/22、9/23 提拉米蘇 社課通知",
    body: [
      "本週社課是提拉米蘇，使用手指餅乾、馬斯卡彭起司與咖啡酒製作。",
      "食譜已上傳到 RECIPE 頁面。",
    ],
  },
  {
    id: 3, date: "2026.09.10", type: "class", title: "【社課】9/15、9/18 蛋塔 社課通知",
    body: [
      "新學期第一堂社課：蛋塔！兩個場次擇一參加即可。",
    ],
  },
  {
    id: 2, date: "2026.09.05", type: "event", title: "【活動】9/9 社團聯展 限量販售濃郁布朗尼、杜拜巧克力球",
    body: [
      "社團聯展來啦！甜點研究社這次準備了「濃郁布朗尼」和「杜拜巧克力球」，社展限定、限量販售。",
      "時間：9/9（三）17:00",
      "地點：理工長廊",
      "數量有限，賣完為止，歡迎大家來攤位找我們！",
    ],
  },
  {
    id: 1, date: "2026.09.01", type: "notice", title: "甜點研究社 新學期招生開始！",
    body: [
      "不管你是烘焙新手還是老手，都歡迎加入中山甜點研究社！",
      "學期社員申請期間與抽選方式請見公告，非社員也可以先用 Google 帳號登入，在社課有剩餘名額時報名單堂。",
    ],
  },
];

/* =========================================================
   社課與活動
   報名依身分組依序開放（每一級從自己的開放日起可以報名；幹部不報名、不佔名額）：
     memberOpen 學期社員（優先報名）→ singleOpen 單堂社員 → publicOpen 非社員；fee 費用（單堂社員、非社員同價）；memberPays 學期社員也收同樣費用（預設不收）
     活動（type: "event"）設 signup: true 就能報名；membersOnly: true 是社員限定活動，只開放學期社員、單堂社員
     沒有報名截止，額滿為止。保留名額後 24 小時內要完成（付費的匯款並填末五碼），逾期自動取消；幹部確認收款才算成功；幹部也能隨時加入內定人選
   capacity 是每個場次的名額，剩餘名額會依報名資料自動計算。
   注意：後台修改過的資料存在資料庫（預覽版是瀏覽器），改這裡只影響第一次載入的範例。
   ========================================================= */
function localISO(d) { return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; }
const TODAY = localISO(new Date()); // 預覽時想看不同階段，可改成固定日期，例如 "2026-11-24"

const CLASSES = [
  {
    id: "gingerbread", title: "聖誕薑餅屋（範例）", art: "cookie", tone: "t-caramel", type: "class",
    memberOpen: "2026-11-30", singleOpen: "2026-12-02", publicOpen: "2026-12-03", fee: 300,
    desc: "聖誕節限定！從烤薑餅、組裝到糖霜裝飾，做一棟自己的小屋帶回家。",
    sessions: [
      { id: "g1", date: "2026-12-08", time: "17:30–20:30", place: "CM1037", capacity: 24 },
      { id: "g2", date: "2026-12-09", time: "17:30–20:30", place: "CM1037", capacity: 24 },
    ],
  },
  {
    id: "strawberry-roll", title: "草莓生乳捲", art: "cupcake", tone: "t-cream", type: "class",
    memberOpen: "2026-11-17", singleOpen: "2026-11-26", publicOpen: "2026-11-27", fee: 300,
    desc: "冬天就是要吃草莓！用新鮮現採的草莓做生乳捲。食材份量會依報名人數準備，報名了請務必出席。",
    sessions: [
      { id: "s1", date: "2026-12-01", time: "17:30–20:30", place: "CM1037", capacity: 24 },
      { id: "s2", date: "2026-12-02", time: "17:30–20:30", place: "CM1037", capacity: 24 },
    ],
  },
  {
    id: "xmas-party", title: "社員限定・聖誕交換禮物派對（範例）", art: "cupcake", tone: "t-pistachio", type: "event", signup: true, membersOnly: true,
    memberOpen: "2026-12-03", singleOpen: "2026-12-10", fee: 150,
    desc: "一起做聖誕餅乾、交換禮物！學期社員優先報名，剩下的名額開放給單堂社員。",
    sessions: [{ id: "xp1", date: "2026-12-22", time: "18:00–21:00", place: "CM1037", capacity: 30 }],
  },
  {
    id: "basque", title: "巴斯克乳酪蛋糕", art: "basque", tone: "t-cream", type: "class",
    memberOpen: "2026-09-29", publicOpen: "2026-10-02",
    sessions: [{ id: "b1", date: "2026-10-06" }, { id: "b2", date: "2026-10-07" }],
  },
  {
    id: "tiramisu", title: "提拉米蘇", art: "tiramisu", tone: "t-caramel", type: "class",
    memberOpen: "2026-09-15", publicOpen: "2026-09-18",
    sessions: [{ id: "t1", date: "2026-09-22" }, { id: "t2", date: "2026-09-23" }],
  },
  {
    id: "egg-tart", title: "蛋塔", art: "eggtart", tone: "t-lemon", type: "class",
    memberOpen: "2026-09-08", publicOpen: "2026-09-11",
    sessions: [{ id: "e1", date: "2026-09-15" }, { id: "e2", date: "2026-09-18" }],
  },
  {
    id: "club-expo", title: "社團聯展・限量販售", art: "brownie", tone: "t-choco", type: "event",
    desc: "濃郁布朗尼、杜拜巧克力球，社展限定、限量販售。",
    sessions: [{ id: "x1", date: "2026-09-09", time: "17:00", place: "理工長廊" }],
  },
];

/* 各身分的權益（關於我們、申請頁、Profile、常見問題都會顯示） */
const BENEFITS = [
  { role: "member", name: "學期社員", fee: "學期初繳交全學期社課費用",
    items: [[true, "社課第一順位報名，須自行報名"], [true, "社員限定活動報名資格"]] },
  { role: "single", name: "單堂社員", fee: "單堂社課保留名額後繳交單堂費用",
    items: [[true, "優先報名單堂社課剩餘名額"], [true, "優先報名社員限定活動剩餘名額"], [false, "第一順位報名"]] },
  { role: "general", name: "非社員", fee: "單堂社課保留名額後繳交單堂費用",
    items: [[true, "報名單堂社課剩餘名額"], [false, "第一順位報名"], [false, "優先報名"]] },
];

/* =========================================================
   社員申請（學期初由幹部開放，平常不會出現在選單上）
   ========================================================= */
// 學期社員申請（一學期一輪）。這裡是第一次載入的範例，之後都在「成為社員」頁由幹部編輯
// openAt 開放 → closeAt 截止 → 幹部匯入學期社員／單堂社員名單 → 公布（published）
// 申請開放到最終名單定案之前，幹部以外的人一律視為非社員，定案後才換成新身分組
const APPLY = {
  id: "round-115-2",
  semester: "115-2",
  openAt: "2027-02-16T12:00",
  closeAt: "2027-02-23T23:59",
  publishAt: "2027-02-26T20:00",
  published: false,
  semesterFee: 2000,
  intro: "歡迎申請 115-2 學期社員！學期社員學期初繳交全學期社課費用，每堂社課均須自行報名，學期社員優先開放，還有社員限定活動的報名資格。申請截止後由幹部抽選，抽中是學期社員，沒抽中會成為單堂社員。（範例）",
  questions: ["烘焙經驗（完全新手／做過幾次／很常做）", "想學的甜點", "想對我們說的話"],
  nextOpen: "115-2 學期：2027/2/16（二）中午 12:00 開放申請（範例）",
};



const BANK = { bank: "（銀行代碼）", account: "（帳號）", name: "（戶名）", memo: "姓名＋社課費用（例：王小明社課費用）", feeMemo: "姓名＋學期社費（例：王小明學期社費）" };

/* 預覽用的假帳號（之後換成真正的登入） */
/* 身分組（擇一）：staff 幹部 / member 學期社員 / single 單堂社員（申請學期社員未抽中）/ general 非社員；未登入不能報名 */
const DEMO_USERS = {
  guest: null,
  general: { name: "林同學", sid: "B124000001", dept: "資管116", email: "demo@example.com", roles: ["general"], joined: "2026.09.03",
    registrations: [] },
  single: { name: "蔡同學", sid: "B124000004", dept: "外文115", email: "demo4@example.com", roles: ["single"], joined: "2026.02.18", registrations: [] },
  member: { name: "王小明", sid: "B124000002", dept: "企管115", email: "demo2@example.com", roles: ["member"], joined: "2026.02.20",
    feePaid: true,
    registrations: [
      { classId: "strawberry-roll", sessionId: "s1", status: "confirmed", friends: "陳小美" },
      { classId: "basque", sessionId: "b1", status: "done" },
    ] },
  staff: { name: "陳社長", sid: "B123000003", dept: "化學114", email: "demo3@example.com", roles: ["staff"], staffTitle: "社長", joined: "2025.09.10",
    registrations: [] },
};

/* 活動相簿 GALLERY：照片由幹部在網站上傳（預覽版存在瀏覽器，正式版存在 Supabase Storage） */
const ALBUMS = [
  { id: "al-strawberry", title: "草莓生乳捲社課", date: "2026.12.01", art: "cupcake", tone: "t-cream", photos: [] },
  { id: "al-basque", title: "巴斯克乳酪蛋糕社課", date: "2026.10.06", art: "basque", tone: "t-cream", photos: [] },
  { id: "al-tiramisu", title: "提拉米蘇社課", date: "2026.09.22", art: "tiramisu", tone: "t-caramel", photos: [] },
  { id: "al-eggtart", title: "蛋塔社課", date: "2026.09.15", art: "eggtart", tone: "t-lemon", photos: [] },
  { id: "al-expo", title: "社團聯展・限量販售", date: "2026.09.09", art: "brownie", tone: "t-choco", photos: [] },
];

/* 關於我們（幹部可在頁面上編輯） */
const ABOUT = {
  body: [
    "# 中山大學 甜點研究社",
    "我們是一群喜歡甜點的中山人。不管是第一次打發蛋白，還是已經能自己做泡芙，在這裡都能找到一起烘焙的夥伴。",
    "## 🧁 我們在做什麼",
    "- **每週社課**：蛋塔、提拉米蘇、巴斯克、草莓生乳捲、小松鼠餅乾……每學期都有新菜單",
    "- **社展擺攤**：在社團聯展推出限定甜點，例如濃郁布朗尼、杜拜巧克力球",
    "- **節慶企劃**：聖誕、期末等特別活動（範例）",
    "## 🎫 社員制度",
    "學期社員、單堂社員、非社員的差別和申請方式，請見 [成為社員](membership.html)。",
    "## 👩‍🍳 幹部介紹",
    "- 社長：（姓名）",
    "- 副社長：（姓名）",
    "- 教學：（姓名）",
    "- 總務：（姓名）",
    "- 活動：（姓名）",
    "- 美宣：（姓名）",
    "## 📍 社課地點",
    "CM1037",
  ].join("\n"),
};

/* 食譜（內容取自社團 IG 貼文） */
const RECIPES = [  // 食譜只有名稱和 PDF（media，由幹部在網站上傳）；art／tone 是還沒上傳 PDF 時卡片用的插圖
  { id: "squirrel-cookies", title: "小松鼠餅乾", art: "cookie", tone: "t-choco", media: [] },
  { id: "cream-puff", title: "泡芙", art: "puff", tone: "t-cream", media: [] },
  { id: "tiramisu", title: "提拉米蘇", art: "tiramisu", tone: "t-caramel", media: [] },
  { id: "lemon-tart", title: "檸檬塔", art: "tart", tone: "t-lemon", media: [] },
];

/* 幹部日誌 STAFF BLOG */
const BLOG = [
  {
    id: 2, date: "2026.10.08", author: "社長（範例）", title: "巴斯克社課花絮：烤到焦焦的才是精髓！",
    art: "basque", tone: "t-cream",
    body: ["這篇是範例文章，之後由幹部撰寫社課花絮、備課心得或採買日記。"],
  },
  {
    id: 1, date: "2026.09.10", author: "活動長（範例）", title: "社團聯展完售感謝！布朗尼一小時賣光",
    art: "brownie", tone: "t-choco",
    body: ["這篇是範例文章，之後由幹部撰寫活動紀錄。"],
  },
];

const FAQ = [
  { q: "身分組有哪些？", a: "幹部、學期社員、單堂社員、非社員四種。社課依序開放報名：學期社員 → 單堂社員 → 非社員，前面報完剩下的名額才開放給下一級；幹部不需要報名，也不佔名額。沒有登入不能報名。" },
  { q: "怎麼成為學期社員？", a: "每學期初在「成為社員」頁開放申請，申請截止後由幹部抽選。抽中是學期社員，有申請但沒抽中會成為單堂社員。結果公布後會顯示在「成為社員」頁和 Profile，也會寄 Email 通知。公布後中選者要在期限內繳清學期社費，沒中選者先列為候補；最終名單定案前大家的身分都暫時是非社員。" },
  { q: "學期社員、單堂社員、非社員有什麼不一樣？", a: "學期社員學期初繳交全學期社課費用，可優先報名社課，未報名不保留名額，也有社員限定活動的報名資格。單堂社員保留名額後繳單堂費用，可以優先報名社課和社員限定活動的剩餘名額。非社員保留名額後繳單堂費用，只能報名社課剩下的名額，不能參加社員限定活動。" },
  { q: "什麼是社員限定活動？", a: "只開放給社員的特別活動（例如節慶派對）。學期社員有報名資格，剩下的名額再開放給單堂社員，非社員不能報名。" },
  { q: "要怎麼登入？", a: "用 Google 帳號登入就好，不用另外設定密碼。第一次登入時填一次姓名、學號、系級。" },
  { q: "學期社員也要每堂報名嗎？", a: "要。每堂社課通常有好幾個場次，學期社員要在報名期間選擇參加哪一個場次。" },
  { q: "完全沒有烘焙經驗也可以參加嗎？", a: "當然可以！社課會由幹部一步一步帶著做，大部分社員都是從零開始的。" },
  { q: "報名流程是什麼？", a: "社課沒有報名截止時間，額滿為止。第一步選場次送出，就先幫你保留名額。第二步（24 小時內完成，逾期自動取消、需要重新報名）：學期社員填共同參與人送出，就報名成功並收到確認信；單堂社員和非社員會看到繳費資訊，匯款後填共同參與人和匯款帳號末五碼送出，幹部對帳完成才算報名成功，並寄確認信。" },
  { q: "共同參與人是什麼？", a: "想跟你同組的人。只要對方也報名同一個場次，我們就會把你們排在同一組。" },
  { q: "單堂社員和非社員怎麼繳費？", a: "保留名額後才繳單堂費用，一律匯款，備註請寫「姓名＋社課費用」。匯款完成後回到社課頁填寫匯款帳號末五碼送出，幹部對帳完成就報名成功。保留名額後 24 小時內要完成匯款並送出，逾期會自動取消，需要重新報名。" },
  { q: "報名了可以不來嗎？", a: "食材份量是依報名人數準備的，報名了請務必出席。真的無法參加請盡早聯絡幹部。" },
];
