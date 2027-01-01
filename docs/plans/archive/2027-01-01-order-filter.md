# 2027-01-01 我的訂單篩選與分頁

來源：Issue #3

## User Story
作為會員，我希望依狀態篩選並分頁查看自己的訂單，以便快速找到需要的訂單。

## Spec
### API 規格
- `GET /api/orders`（JWT）：`status`（pending、paid、failed）、`page`（預設 1）、`limit`（預設 10，最大 50）
- 回應：`{ data: { orders, pagination: { total, page, limit, totalPages } }, error, message }`
- 無效參數：400 `VALIDATION_ERROR`

### 資料庫變更
- 無

### 業務規則
- 只回傳本人的訂單，`total` 為符合篩選條件的筆數
- 依 `created_at` 由新到舊；`created_at` 只精確到秒，以 `rowid` 作為第二排序，確保翻頁穩定
- 前端訂單頁改讀新格式，超過 10 筆時顯示頁碼，避免看不到較早的訂單

### 不在範圍
- 後台訂單列表、日期或關鍵字搜尋、前端狀態篩選 UI

## Tasks
- [x] 實作篩選、分頁與參數驗證
- [x] 調整前端訂單頁
- [x] 撰寫 API 測試
- [x] 更新 docs 與 openapi.json
