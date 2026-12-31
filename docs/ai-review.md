# AI Code Review 報告

- 檢查範圍：訂單、付款、運費、購物車與相關測試
- 檢查版本：`3f2b719`（以下行數皆以此版本為準）
- 檢查日期：2027-01-01
- 分工：
  - `security-reviewer`：權限、付款驗證、輸入安全（唯讀）
  - `code-reviewer`：商業邏輯與測試品質（唯讀）
  - `test-runner`：執行 `test:unit` 與 `test:integration`（Haiku）

> 執行方式說明：三個 SubAgent 剛建立時，當下的 session 尚未載入。第一輪檢查由內建 agent 讀取並遵守 `.claude/agents/` 的同一份定義執行；修正後的複查改由正式載入的 SubAgent 進行。

## 檢查前的測試結果

| 指令 | 通過 | 失敗 | 略過 |
| --- | --- | --- | --- |
| `npm run test:unit` | 54 | 0 | 1 |
| `npm run test:integration` | 10 | 0 | 0 |

測試全部通過，但下列問題都存在。5 項主要問題都先寫測試重現失敗，確認不是誤報後才修正。

## 主要問題（5 項，皆已修正）

### 1. [高] 會員可以讀取他人的訂單與收件個資

- 位置：`src/routes/orderRoutes.js:351`（`GET /api/orders/:id`）
- 發現者：`security-reviewer`、`code-reviewer`
- 問題：使用只以 id 查詢的 `findOrderById()`，沒有比對擁有者。同檔的付款與查詢付款路由都有使用 `findOrderForUser()`，只有這裡遺漏，與 `docs/FEATURES.md`「他人訂單視為 404」不符。
- 失敗情境：會員 B 用自己的 Token 呼叫 `GET /api/orders/<會員 A 的訂單 id>`，得到 200 與 A 的姓名、Email、地址；應為 404。
- 修正：改用 `findOrderForUser(req.params.id, req.user.userId)`。
- 測試：`tests/orders.test.js`「should return 404 for another member's order」

### 2. [高] 綠界回應缺少 CheckMacValue 時，略過簽章驗證仍標記為已付款

- 位置：`src/services/paymentService.js:15`（`isTradePaid`）
- 發現者：`security-reviewer`、`code-reviewer`
- 問題：條件為 `tradeInfo.CheckMacValue && !verifyCheckMacValue(...)`，欄位不存在或為空字串時整段驗證被跳過。
- 失敗情境：回應只有 `MerchantTradeNo`、`TradeAmt`、`TradeStatus=1` 而沒有簽章，訂單變成 `paid` 且不可逆；應回 500 `ECPAY_QUERY_ERROR` 並維持 `pending`。
- 修正：移除前面的存在判斷，缺少簽章一律視為驗證失敗。
- 測試：`tests/integration/order-checkout.integration.test.js`「keeps the order pending when a paid response fails verification」加入缺少簽章、空簽章、交易編號不符三種回應

### 3. [高] 商品小計剛好 1,500 元時仍收基本運費

- 位置：`src/utils/shipping.js:40`（`qualifiesForFreeShipping`）
- 發現者：`code-reviewer`（`security-reviewer` 列為待確認）
- 問題：判斷式為 `>`，規格為「滿 1,500 元」，應包含等於。前端結帳頁使用 `>=`，因此畫面金額與實際訂單不同。
- 失敗情境：750 元商品買 2 件並選宅配，結帳頁顯示 1,500 元，實際建單為 1,620 元。
- 修正：改為 `>=`。
- 測試：恢復 `tests/shipping.test.js` 的邊界測試，並新增建單 API 的 1,500 元整合測試

### 4. [高] 修改購物車數量時未驗證正整數

- 位置：`src/routes/cartRoutes.js:296`（`PATCH /api/cart/:itemId`）
- 發現者：`security-reviewer`、`code-reviewer`
- 問題：只用 `Number(quantity)` 並排除 `NaN`，沒有使用 `POST /api/cart` 已採用的 `parsePositiveInteger()`。資料表的 `CHECK(quantity > 0)` 擋不住小數。
- 失敗情境：
  - `{"quantity": 0.5}` 回 200，3,980 元的花束可用 1,990 元成立訂單，庫存變成小數
  - `0`、`-1`、`null` 回 500；`[5]`、`true` 被當成 5 與 1 接受。以上都應回 400 `VALIDATION_ERROR`
- 修正：改用 `parsePositiveInteger()`，不符時回 400。
- 測試：`tests/cart.test.js`「should reject invalid quantity when updating a cart item」

### 5. [中] 免運邊界測試被 skip，掩蓋問題 3

- 位置：`tests/shipping.test.js:29`（`it.skip('商品小計 1,500 元時免基本運費')`）
- 發現者：`test-runner`（列出略過的測試）、`code-reviewer`
- 問題：唯一驗證「剛好 1,500 元」的測試不會執行，其餘案例只測 1,000、1,499、2,000 元，因此運費寫錯時 CI 仍然通過。
- 修正：移除 `.skip`，並確認修正前會失敗、修正後通過。

## 一併修正的其他問題

| 嚴重度 | 位置 | 問題 | 修正 |
| --- | --- | --- | --- |
| 中 | `src/routes/orderRoutes.js:438` | 模擬付款的 `action` 傳 `"constructor"` 回 500、傳 `["success"]` 會付款成功（僅測試環境開放） | 檢查型別並改用 `Object.hasOwn()` |
| 中 | `tests/orders.test.js:64` | 空購物車測試沒有確認錯誤碼；配送欄位的 400 規則沒有測試 | 斷言 `CART_EMPTY`，補上無效 Email、配送方式與 boolean 欄位測試 |
| 中 | `tests/cart.test.js:46` | 購物車的庫存上限與擁有者檢查沒有測試 | 補上 `STOCK_INSUFFICIENT` 與跨 session 404 測試 |
| 低 | `src/database.js:84` | `merchant_trade_no` 的 migration 用空的 `catch` 吞掉所有錯誤 | 併入先檢查欄位再 `ALTER TABLE` 的流程 |
| 低 | `src/routes/orderRoutes.js:242` | 訂單列表的 OpenAPI 缺少 `is_remote_area`、`is_express` | 補上欄位並重新產生 `openapi.json` |

## 已知但這次未處理

以下屬於設計調整或部署設定，超出這次作業範圍：

| 嚴重度 | 位置 | 問題 | 未處理原因 |
| --- | --- | --- | --- |
| 中 | `src/services/orderService.js:67` | 未付款訂單會一直占用庫存，沒有逾時釋放 | 需要新增逾時取消的功能設計 |
| 中 | `src/database.js` 的 `seedAdminUser()` | 未設定 `ADMIN_PASSWORD` 時使用公開的預設密碼 | 起始專案的教學預設值；正式部署前必須設定 |
| 低 | `src/middleware/authMiddleware.js:18` | 管理員權限取自 Token，不是資料庫目前的角色 | 目前沒有變更角色的功能 |
| 低 | `src/routes/orderRoutes.js:496` | 付款查詢沒有頻率限制與逾時 | 需要決定限流策略 |
| 低 | `src/services/orderService.js:48` | 若資料庫在修正前已存入小數的購物車數量，結帳時不會再檢查 | 修正後無法再產生；專案沒有既有資料庫，不受影響 |
| 低 | `src/utils/ecpay.js:7` | 正式站漏設 `ECPAY_ENV` 時會靜默使用綠界測試環境 | 部署設定問題；正式部署前必須設定 |
| 低 | `src/services/orderService.js:9` | 訂單編號每日約 105 萬種，碰撞時回 500 | 編號格式由文件指定，交易會回滾，不會留下錯誤資料 |

## 修正後的測試結果

| 指令 | 通過 | 失敗 | 略過 |
| --- | --- | --- | --- |
| `npm run test:unit` | 61 | 0 | 0 |
| `npm run test:integration` | 11 | 0 | 0 |

## 修正後的複查

由正式載入的三個 SubAgent 檢查修正內容：

| SubAgent | 結果 |
| --- | --- |
| `security-reviewer` | 高 0／中 0／低 1（既有小數數量，已列入上方未處理清單） |
| `code-reviewer` | 高 0／中 0／低 0 |
| `test-runner` | unit 61 項、integration 11 項全部通過，無略過 |

`tests/acceptance/` 沒有任何變更。
