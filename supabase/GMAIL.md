# 社團 Gmail 通知設定

GitHub Pages 只提供網站。請由社團帳號擁有人完成下列一次性設定。只需要一個 Apps Script 專案，請勿讓多位幹部各自啟用。請勿分享專案編輯權限、MAIL_KEY、Gmail 密碼或 service_role 金鑰。

## 安裝

1. 在 [Supabase SQL Editor](https://supabase.com/dashboard/project/atmnhnndhzpeseapbkxc/sql/new) 確認是社團正式專案，執行 [gmail.sql](gmail.sql) 全文。此步驟需要原有 schema.sql 已安裝。保留結果中的 mail_key，勿傳到聊天室或提交 Git。自此開始記錄新通知，不補寄歷史資料。
2. 使用**社團 Gmail** 開啟 [Google Apps Script](https://script.google.com/home)，新增獨立專案，將 Code.gs 內容全部替換為 [ClubMail.gs](ClubMail.gs)，儲存。不必部署成網路應用程式。
3. 左側齒輪「專案設定」→「指令碼屬性」→「新增指令碼屬性」，名稱填 MAIL_KEY，值貼上第一步的金鑰並儲存。程式已填入網站公開的 Supabase publishable key，不必另填資料庫密碼。
4. 回到編輯器，在函式選單選 checkSetup 並執行。核對 Google 授權畫面中的帳號與程式權限。此步驟查連線及剩餘收件人配額，不寄信。若出現 HTTP 401 或 403，核對專案及金鑰。若出現 404，檢查 SQL 是否已安裝。
5. 確認下方待寄統計，準備好正式寄送再執行 enableClubMail 一次。到左側「觸發條件」確認只有一個 sendClubMail 排程。每分鐘檢查一次，每輪最多 10 封，每封一位收件人。執行 pauseClubMail 可停止後續排程，已排入的通知仍會保留。勿手動執行 sendClubMail 測試，這會處理真實通知。
6. 使用社團控制的測試會員及測試場次進行驗收。確認保留、候補遞補、對帳確認分別收到正確內容。未完成對帳前不應收到成功通知。請勿為測試而公布正式名單。

## 更新既有專案

本次候補優先更新可直接執行 [waitlist.sql](waitlist.sql)，已包含新版 Gmail 佇列。上一版 ClubMail.gs 及已啟用的排程可繼續使用。

若需單獨更新寄信程式，先執行 pauseClubMail，在 SQL Editor 重跑新版 gmail.sql，保留原本的 MAIL_KEY。再將新版 ClubMail.gs 覆蓋到原專案，儲存後先執行 checkSetup，再執行 enableClubMail。SQL 可重跑，不會補寄舊信。更新不會替過去已遞補者補寄，請核對舊紀錄。

## 寄送規則

- 付費社課在截止前最後 6 小時內首次排程檢查到仍待繳費才寄一次。逾期、已取消、免繳、已送匯款資料及報名成功均不催繳。社課候補遞補仍即時通知，付費者待幹部確認後才寄成功信。
- 「成為社員」按公布結果，只通知學期社員中選者。等候遞補者暫不發信。
- 每分鐘先執行 `tick`，付費活動保留逾期寄「繳費逾期報名取消」，學期社費逾期寄「繳費逾期申請失敗」。已送出待對帳、已確認、免費活動及自行取消均不寄逾期通知。兩封信可在「網站內容管理 → Email 通知模板」調整。
- 活動依身分及加入候補時間自動遞補。社員申請依匯入時指定的順位自動遞補，每位有 48 小時繳費，系統會寄出個人期限。請最後套用 `automatic_signup.sql`，再更新 Apps Script。
- 全部學期社員已繳清後，按「完成對帳，定案並通知單堂社員」並再次確認，才寄送單堂社員免繳學期社費通知。各批只寄當輪申請者本人已驗證的帳號信箱。
- 每日剩餘收件人額度在 20 以內時，暫停社員結果，額度恢復再繼續。用盡後所有信件都需等待，網站的 24 小時保留期限不會延長。開放報名前請確認剩餘配額，並提醒社員登入網站直接確認狀態。
- 連線中斷且尚未領取的工作會留在佇列。寄送或回寫結果不明的通知不自動重寄，避免重複催款。sent 僅代表 MailApp 已接受，不保證送達收件匣。
- [Google 配額](https://developers.google.com/apps-script/guides/services/quotas) · [排程與授權帳號](https://developers.google.com/apps-script/guides/triggers/installable)

## 管理與交接

在 Supabase SQL Editor 查看統計及異常項目。另可查看 Apps Script 左側「執行項目」及社團信箱的退信。

```sql
select kind,state,count(*) from club_private.mail_jobs group by kind,state;
select id,kind,source_id,state,updated_at from club_private.mail_jobs
where state in ('failed','uncertain','sending') order by updated_at desc;
```

queued 等待寄送，sending 處理中，skipped 代表已失效或缺少有效收件資訊，failed 表示信件產生失敗，uncertain 表示送信結果不明。處理超過 15 分鐘的工作，下次領取時會標為 uncertain。確認未寄出且仍需通知，修正原因後可針對單一工作重新排隊。

```sql
update club_private.mail_jobs set state='queued',updated_at=now()
where id='填入單一工作 UUID' and state in ('failed','uncertain');
```

交接時由舊排程擁有人執行 pauseClubMail。若需撤銷舊憑證，在 SQL Editor 執行下列指令，將結果更新至新專案的指令碼屬性，再執行 checkSetup 和 enableClubMail。

```sql
update club_private.mail_key set secret=default returning secret;
```

## 信件預覽與同步

網站內容管理的「預覽信件」使用範例資料，無須執行寄信排程。自動通知使用 js/mail-preview.js 內的排版函式，通用信件依 Gmail 撰寫連結顯示純文字。更新 ClubMail.gs 的 renderMail 或 mailArticle 時請同步網站排版函式，並讓 js/main.js 和 ClubMail.gs 的 renderRich 保持一致。

更新現有專案只需在社團帳號的 Apps Script 編輯器儲存 ClubMail.gs 的內容。保留指令碼屬性及既有排程，不需要新增觸發條件或執行 sendClubMail。
