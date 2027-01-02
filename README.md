# YUMYUM｜中山大學 甜點研究社 官方網站

[網站版本與發布流程](docs/releases.md) · [更新紀錄](CHANGELOG.md) · [回歸測試](.github/workflows/regression.yml)

## 網站內容管理

幹部從 Profile → 網站內容管理進入 `/content`。正式版以 Google 登入後開放幹部管理功能。選擇區塊、編輯、按「預覽與發布」，確認後才會寫入。其他頁面重新整理可讀到新版本。預覽模式僅存於本機瀏覽器，不會同步到正式站。

所有幹部皆可管理社團資料、FAQ、匯款與繳費設定、Email 通知模板和社務。只有社團帳號可任免他人。卸任後一律轉為非社員。

既有站台先執行 `supabase/club_forms_and_staff.sql`，再發布新版靜態網站。確認新版前端不再讀寫 signup 後執行 `supabase/require_event_registration.sql`。所有社課與活動均需報名。

既有站台在報名期限更新後執行 `supabase/event_signup.sql`，再發布前端。所有活動依三階段時間開放，同一帳號在同一活動只能報名或候補一場。相簿的可見範圍不變。

### 自動遞補與逾期通知上線

1. 確認已套用 Gmail、operations、報名截止與 event_signup 更新。最後執行 `supabase/automatic_signup.sql`，再發布前端。這支更新會替換寄信與申請函式，日後重跑舊版 SQL 後也要最後套用它。
   本次更新包含學期社員名額欄位 `member_limit` 與公布時的上限檢查。舊學期預設不限，設定後超額名單可存草稿，公布時只計中選者，不計候補。
2. 舊版只填日期的期限換算為台灣時間次日 00:00 截止。已公布而沒有順位的舊名單不會自行排序。上線前先核對當期的未繳名單、期限與候補順位，避免排程啟動後誤取消。
3. 以 `supabase/ClubMail.gs` 更新 Apps Script，確認 `sendClubMail` 每分鐘執行。每輪先檢查逾期、遞補，再寄信。即使當日寄信額度用完，名額仍會更新。停用這個排程也會暫停背景遞補，請監看執行紀錄。測試寄送只更換收件人，仍會異動名單，請用隔離資料庫驗證。

Email 通知模板可逐封編輯。通用信件可按「前往 Gmail 撰寫」帶入目前的主旨及內文，確認帳號並填寫收件人後手動寄出。發布通用模板不會排程寄信。

「版本紀錄」提供最近 30 次發布的編輯者、時間與內容。載入舊版後可繼續修改，重新發布會產生新版本。若其他幹部已更新同一區塊，請先複製當前修改，再重新整理比對。

## 本次更新

已部署上一版且已完成寄信與學期功能設定的站台，先備份，在維護期間依序套用 [registration_checks.sql](supabase/registration_checks.sql) 及 [operations.sql](supabase/operations.sql)，再一起部署重建的 HTML、JS 和 CSS。第一份更新統一課程模式為先報先贏，停用舊抽籤 RPC，保留歷史表。第二份更新切換寄信模式的行為，不會回溯還原過去已改寄的工作。自訂 FAQ 如有舊截止說明，請在 FAQ 編輯頁核對。

## 既有網站更新

1. 已建好幹部權限的 Supabase 專案依序套用 supabase/site_update.sql、supabase/content.sql、supabase/registration_checks.sql。若已套用舊版報名函式，可在部署前執行 supabase/manual_waitlist.sql，部署後再執行 drop function if exists public.staff_promote_waitlist(text); 移除舊版。新資料庫先使用 supabase/schema.sql。
2. 有使用寄信功能時，依序套用 supabase/gmail.sql、supabase/operations.sql，更新 Apps Script 的 supabase/ClubMail.gs。依 supabase/GMAIL.md 管理寄信金鑰，不要分享執行結果。修改通知模板只會影響之後領取的信件，不會補寄。
3. 一併發布重建的 HTML、CSS、JS。由授權幹部驗證登入、發布與回復。未設定信箱時使用社團 Instagram。正式收款資料請在「匯款與繳費設定」填入，銀行代碼須三位、帳號須 6 至 20 位純數字，匯款備註固定提示填寫姓名。只填可公開的社團收款資訊。缺漏時前台暫停付費報名，已有的保留期限仍會繼續計時。

發布內容透過資料庫讀取。靜態 HTML 的搜尋與分享摘要、系統驗證及交易規則仍由程式控制。Email 的日期、金額、報名狀態也由系統帶入，請勿在自訂內文重複填寫。

## 提示文字審核

執行 `python scripts/render_hint_review.py` 可從「提示文字清單.md」更新[提示文字審核頁](docs/提示文字審核.html)。根目錄的 HTML 會納入網站驗收與預覽建置，審核文件請放在 `docs/`。

## 驗收

GitHub Actions 在 PR、推送到 `main` 或手動執行時，平行檢查單元測試、暫存 PostgreSQL 和瀏覽器操作。一般分支推送可在開 PR 前手動測試。失敗時可從該次執行的 Artifacts 下載紀錄，保留 7 天。瀏覽器組會附上各組輸出與仍可擷取的畫面。

本機執行完整的 15 組瀏覽器測試可用 `python -m pip install -r tests/requirements.txt`，安裝 Edge 或 Playwright Chromium 後執行 `python -B tests/run_browser.py`。預設輸出到 `ux-results/regression/`。Excel 測試會下載並驗證 SheetJS，離線時可設定 `UX_XLSX` 指向相同版本的本機檔案。

要保留的驗收 HTML 放在 `reports/acceptance/`，根目錄只放正式頁面。CSV 和含個資的報告留在本機。提交前確認報告可公開。

- 安裝 Python Playwright 與 Edge 後，在專案根目錄分別執行 python -B tests/ux_regression.py、python -B tests/ux_content.py、python -B tests/ux_content_live.py、python -B tests/ux_round2.py、python -B tests/ux_flows.py 及 python -B tests/ux_edges.py。測試不連線到正式站，結果寫到 ux-results/content。
- 在隔離資料庫載入 seed.sql 後可執行 tests/db/content.sql 和 tests/db/repeated_signup.sql。測試後回滾。實際多人並行仍須在獨立測試站驗證。

本機可將環境變數 `UX_CHANNEL` 設為空字串以使用 Playwright Chromium，並以 `UX_OUT` 指定測試輸出目錄。

## 前端模組

- `js/main.js` 負責初始化與依權限載入管理工具。建置時由 `scripts/build_pages.py` 寫入各頁的模組路徑與版本。
- `js/member.js` 提供共用會員、台灣時間和報名規則。`js/registration.js` 僅在活動詳情頁載入，負責報名、候補、倒數與名額更新。
- `js/staff.js` 提供共用管理介面。社課、社員管理及入社審核分別使用 `staff-events.js`、`staff-members.js` 和 `staff-membership.js`。正式權限仍由資料庫控管。

## 重新產生頁面

修改 JS、CSS、頁首或頁尾後，請在專案根目錄執行 `python scripts/build_pages.py .`（需 Node.js），再執行 `node --test tests/*.test.js`。建置會用 `scripts/render_shell.js` 產生共用導覽與頁尾，並更新檔案版本以避免瀏覽器沿用舊快取。發布時一併提交產生的 HTML。

## 網站入口

[正式網站](https://nsysuyumyum.github.io/home) 的根網址為 `https://nsysuyumyum.github.io/`。Supabase Auth 的 Site URL 使用此根網址，Redirect URLs 允許 `https://nsysuyumyum.github.io/login`。舊連結由建置程式產生的轉址頁處理。更新寄信連結時，須同步修改社團 Google Apps Script 和網站信件預覽。

| 功能 | 頁面 |
|---|---|
| 首頁、關於我們、常見問題與隱私權 | `/home`、`/about`、`/faq` |
| 公告、活動、相簿、食譜 | `/news`、`/event`、`/gallery`、`/recipe` 及各自的 `-detail?id=…` 詳細頁 |
| Google 登入、我的社課 | `/login`、`/profile` |
| 成為社員、學期社費、歷屆申請 | `/membership` |
| 會員名單、任免 | `/members` |
| 網站內容、寄信與收費設定 | `/content` |
| 獨立分組工具 | `/grouping` |

正式站以 Google 登入，第一次填寫姓名、學號和系級。預覽版可切換身分，資料只存在該瀏覽器。權限設定見 [幹部權限](supabase/STAFF.md)。

## 社課與候補

1. 社務幹部在活動頁新增社課，設定場次、各身分開放時間、收費對象與金額。依學期社員、單堂社員、非社員順序開放，先報先贏。先開放的身分仍可繼續報名。幹部不報名。
2. 本人選場次並保留名額。免費者確認資料送出。付費者匯款後填帳號末五碼、匯款日期及時分，等待幹部確認收款。共同參與人可留空，不能代他人報名。
3. 保留以 24 小時或場次結束兩者較早者為限。時間採台灣時間。舊資料只有單一時間時以該時間截止，無法辨識時間時以當日結束為限。已送出的待對帳款項可事後核對。
4. 額滿可候補。名額釋出後依當下的學期社員、單堂社員、非社員順序自動遞補，同一身分以加入候補時間排序。收到遞補通知後仍須完成第二步。
5. 社務幹部在參與名單核對入帳、調整場次、產生分組、預覽簽到表並下載 PDF。表格只橫向固定姓名，沒有姓名欄的場次表可整列捲動。

## 成為社員

幹部可從 Profile 的「社員申請管理」或「成為社員」進入本期管理頁。點申請者姓名可查看完整回答。用「切換學期」查閱歷屆資料，用「查看社員頁」查看目前的公開說明。

申請名單能依狀態篩選，中選名單能搜尋繳費狀態。勾選後可匯出已選資料或批次對帳，搜尋時會取消勾選被隱藏的列。繳費逾期者以淡色刪除線保留在中選表格中，不能勾選或對帳，也不計入有效中選人數。

1. 幹部在「成為社員」設定學期、申請期間、名額、社費、問題及繳費期限。申請開放至定案前，非幹部依非社員身分報名。
2. 截止後，分別用「匯入中選名單」和「匯入候補名單」上傳兩份 .xlsx。每份只需一欄學號，每列一人，多欄時請保留「學號」欄。若保留舊版「結果」或已標記的「申請狀態」欄，每次只帶入符合該入口的資料。同一學號不可同時中選與候補。
   候補依 Excel 由上到下列在唯讀表格。變更順位時調整 Excel 列順序後重新匯入，只替換該份名單。候補人數不限，也可以不設候補。若要清空已匯入的候補，可上傳只有「學號」標題列的候補檔並確認清空。
3. 每次確認匯入後自動儲存草稿，展開中選和候補名單核對後再按「公布結果」。中選者匯款後填寫社費資料，幹部逐筆或批次對帳。逾期未送件的申請自動取消，該生本期為非社員。候補依順位自動遞補，每人自遞補起有 48 小時繳費。待對帳與已繳清者不受影響，未中選且未遞補者定案後為單堂社員。
4. 所有中選者完成繳費後，按結束對帳並確認定案，更新學期社員及單堂社員身分。歷屆名單只供查閱。

## 圖片、食譜與通知

- 公告、相簿、食譜、關於我們及 FAQ 在各自頁面編輯。相簿分公開及指定活動參與者，請在上傳前選定範圍。
- 圖片長邊最多 1920px。食譜使用 PDF，最多顯示前 15 頁。相簿原檔可另外提供 HTTPS 雲端連結。
- 自動寄信模式只影響切換後新增的通知。已排隊的正式信仍按原收件人寄出，測試信仍送原測試信箱。手動 Gmail 不受影響。詳見 [寄信操作](supabase/OPERATIONS.md)。

[使用者操作劇本](docs/使用者操作劇本.html) · [全站檢查報告](docs/全站檢查報告.md)
