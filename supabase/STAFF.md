# 幹部權限上線

先以兩個測試帳號驗收。備份資料庫，保留管理端登入。前端與 schema 需配合更新，請安排同一維護時段。

1. 在 SQL Editor 套用同版本的 schema.sql。現有幹部未指派職務時無管理權，職稱不會自動轉成權限。
2. 使用下方查詢核對身分，以實際 UUID 取代範例，逐一指派。日常任免由指定的社團帳號在網站完成。
3. 部署前端。幹部以 Google 登入，站內無需額外驗證。測試登入及登出後的權限，確認不同職務看到正確工具。

| scope | 權限 |
|---|---|
| content | 公告、日誌、相簿、食譜、網站設定 |
| operations | 會員個資、社費、社員申請、活動、報名及分組 |
| both | 上述兩組，僅供兼任者 |

兩組都可管理共用 media 圖片。社務人員仍可讀取全體會員資料。請依職務最小化授權。

```sql
select id, name, staff_title from public.profiles where role = 'staff';

insert into club_private.staff_access(user_id, scope)
select id, 'content' from public.profiles
where role = 'staff' and id = '<UUID>'::uuid
on conflict (user_id) do update set scope = excluded.scope;
```

若需要撤銷管理權，從 club_private.staff_access 刪除該 UUID 的資料列。資料庫管理員將 profiles.role 從 staff 改為其他合法身分時，也會自動撤銷。

管理端可查詢最近的異動。這份紀錄只涵蓋資料表寫入，沒有記錄瀏覽、匯出、Storage 檔案操作或失敗的請求。actor 為空可能代表管理端或系統操作。請依社團個資保留規範管理日誌。

```sql
select logged_at, actor, entity, action, target
from club_private.audit_log order by logged_at desc limit 100;
```

## 網站任免

社團帳號登入後，前往「社員管理」，搜尋對象並核對學號，在名單左側按「任命」或「調整／卸任」。選擇職務與職稱，卸任時指定轉回的社員身分。原有繳費資料會保留。完成後請確認名單已更新。

任免權只給 staff_access 中 appointing_account 為 true 且 scope 為 both 的唯一帳號。職稱不影響權限。更換社團帳號時才需要由資料庫管理員重新指定。不可透過網站任免自己。

## 相簿與網站設定

上線時先套用 schema.sql，再發布同版本的 HTML 與 JS。確認 Storage 的 club-albums 為私有，並檢查專案自訂的 Storage 政策是否也涵蓋此空間。公開的 media 保留給宣傳相簿和一般網站圖片。網站只能讀寫 settings 的 about 項目，請勿在介紹中放入私密資料。

相簿可完全公開或指定活動，後者限已確認報名的參與者及有職務的幹部查看。舊限定相簿請補選活動。只有內容編輯及兼任者能上傳相簿圖片。已有照片後不能切換公開範圍。活動限定相簿的簽名網址有效一小時，持有網址者在期限內可以看圖，請勿轉傳。停留過久無法載入照片時請重新整理。

既有相簿及舊網址仍公開。要調整舊照片的可見範圍，請先備份原檔，另建活動限定相簿重新上傳，以不同帳號確認可見範圍，再確認無其他頁面引用後移除公開相簿和對應的公開檔案。先前已下載或快取的副本無法收回。刪除相簿不會自動刪除 Storage 中的原檔。

## 更新外部腳本

更換 Supabase SDK 或 XLSX 版本時，同步更新載入網址、JS 的 SHA-384 完整性值及 scripts/build_pages.py 的 CSP 和預載設定。執行 `python scripts/build_pages.py .` 與 `node tests/privacy.test.js` 後，再驗證登入、PDF 上傳和試算表匯出。

## 社員欄位與活動公告

既有站台可執行 member_fields_and_news.sql。社員管理的信箱及職稱皆為唯讀。Google 登入信箱在建立會員時從 auth.users 取得，已驗證的信箱異動會同步到 profiles。只有具任免權的社團帳號可透過「任命」或「調整／卸任」設定其他幹部的職稱。本次更新不會改寫舊公告或報名紀錄。
