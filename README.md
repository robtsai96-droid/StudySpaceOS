# StudySpace OS — 社區共享空間／預約制自習室管理系統

專為大學專題與課程展示打造的完整前後端全端專案，採用**日系極簡無印風（Minimalist Paper & Wood）**設計語言、**Node.js + Express** 後端與 **PostgreSQL** 正規化關聯式資料庫。

---

## 1. 系統架構與資料夾目錄樹

```text
StudySpaceOS/
├── db/
│   ├── schema.sql           # PostgreSQL 建表 SQL（7 張正規化資料表 + GiST 防重複預約約束）
│   ├── seed.sql             # 動態日期繁體中文測試資料（帳號、12 座位、費率、近一週預約、報修）
│   └── init.js              # 免 psql PATH 的 Node.js 一鍵建表與匯入腳本
├── public/
│   ├── index.html           # 品牌總覽入口頁
│   ├── login.html           # 會員／管理員登入與註冊頁（含一鍵展示帳號填入）
│   ├── booking.html         # 前台：視覺化座位圖、日/週曆時段網格、動態定價試算
│   ├── my-bookings.html     # 前台：我的預約紀錄、取消自動退款、加購時數包／月票
│   ├── admin.html           # 後台：KPI 儀表板、SVG 趨勢圖、簽到管理、報修鎖定、費率設定
│   ├── css/
│   │   └── styles.css       # 日系極簡無印風共用設計系統
│   └── js/
│       ├── api.js           # 共用 Fetch 封裝、認證管理、Toast 通知與日期工具
│       ├── login.js         # 登入／註冊邏輯
│       ├── booking.js       # 座位篩選、日/週曆互動、即時試算與預約送出
│       ├── my-bookings.js   # 個人預約查詢、取消與方案購買
│       └── admin.js         # 後台儀表板圖表、訂單管理、報修與費率更新
├── src/
│   ├── config/db.js         # PostgreSQL 連線池與 withTransaction 交易輔助函式
│   ├── middleware/auth.js   # HS256 JWT 驗證與 RBAC 角色權限控管
│   ├── utils/password.js    # PBKDF2-SHA256 密碼雜湊（免原生 C++ 編譯）
│   ├── utils/pricing.js     # 尖峰 18:00-22:00 / 離峰動態定價試算引擎
│   └── routes/
│       ├── auth.js          # /api/auth
│       ├── seats.js         # /api/seats
│       ├── pricing.js       # /api/pricing
│       ├── bookings.js      # /api/bookings（Transaction + FOR UPDATE + 23P01 衝突處理）
│       ├── maintenance.js   # /api/maintenance（自動連動鎖定／解鎖座位）
│       └── admin.js         # /api/admin
├── .env.example             # 環境變數設定範本
├── .gitignore
├── package.json
├── run.bat                  # Windows 11 一鍵啟動腳本（含 chcp 65001）
├── server.js                # Express 主伺服器進入點
└── README.md
```

---

## 2. 展示用測試帳號

| 角色 | Email | 密碼 | 預設權益 |
|---|---|---|---|
| 管理員 | `admin@studyspace.tw` | `Admin1234` | 完整後台管理權限 |
| 會員一（時數包） | `chen@studyspace.tw` | `Demo1234` | 剩餘 `12.5` 小時時數包 |
| 會員二（月票） | `wang@studyspace.tw` | `Demo1234` | 月票有效至今日 +20 天 + `6.0` 小時 |
| 會員三（單次） | `lin@studyspace.tw` | `Demo1234` | 一般單次計費會員 |

---

## 3. Windows 11 環境安裝與啟動步驟

1. **安裝 Node.js LTS（v18+，建議 v20）**：<https://nodejs.org/>
2. **安裝 PostgreSQL（建議 v15 / v16 / v17）**：<https://www.postgresql.org/download/windows/>（安裝時請記下 `postgres` 帳號密碼，預設 port `5432`）
3. 複製 `.env.example` 為 `.env`，修改 `DB_PASSWORD` 為您的 PostgreSQL 密碼
4. **雙擊 `run.bat`**（或在終端機執行 `.\run.bat`），第一次執行請輸入 `Y` 自動建立資料庫、資料表與測試假資料
5. 瀏覽器開啟 <http://localhost:3000>

> **提示**：若要清空重置所有測試資料，可於專案目錄執行：
> ```bash
> npm run db:reset
> ```

---

## 4. 核心技術亮點：Double Booking 雙重防護

1. **應用層交易鎖定（`src/routes/bookings.js`）**：
   - 使用 `BEGIN` → `SELECT ... FROM seats WHERE id = $1 FOR UPDATE` 鎖定座位列
   - 明確檢查時段重疊 `start_time < $end AND end_time > $start`
2. **資料庫層硬性約束（`db/schema.sql`）**：
   - 啟用 `btree_gist` 擴充並於 `bookings` 表建立：
     ```sql
     CONSTRAINT no_overlapping_active_bookings
     EXCLUDE USING gist (
         seat_id WITH =,
         tstzrange(start_time, end_time, '[)') WITH &&
     ) WHERE (status IN ('confirmed', 'checked_in'))
     ```
   - 即使在高併發環境下同時搶訂，PostgreSQL 也會拋出 `SQLSTATE 23P01`，後端自動捕捉並回傳 `HTTP 409 Conflict`。

---

## 5. RESTful API 路由總覽

| Method | Endpoint | 權限 | 說明 |
|---|---|---|---|
| `GET` | `/api/health` | 公開 | 健康檢查與 PostgreSQL 連線測試 |
| `POST` | `/api/auth/register` | 公開 | 會員註冊 |
| `POST` | `/api/auth/login` | 公開 | 登入並取得 JWT |
| `GET` | `/api/auth/me` | 登入 | 取得當前會員與時數餘額 |
| `GET` | `/api/seats` | 公開 | 取得座位清單 |
| `GET` | `/api/seats/availability` | 公開 | 指定日期的座位×時段即時網格 |
| `GET` | `/api/seats/week-summary` | 公開 | 連續 7 日飽和度週曆摘要 |
| `PATCH` | `/api/seats/:id/status` | 管理員 | 切換座位為開放／維護中 |
| `GET` | `/api/pricing` | 公開 | 費率規則與方案清單 |
| `PUT` | `/api/pricing/rules/:id` | 管理員 | 調整尖離峰單價 |
| `PUT` | `/api/pricing/packages/:id` | 管理員 | 調整時數包／月票方案 |
| `POST` | `/api/pricing/packages/:id/purchase` | 登入 | 模擬購買時數包或月票 |
| `POST` | `/api/bookings/estimate` | 公開 | 即時試算單次尖離峰或扣抵方案 |
| `POST` | `/api/bookings` | 登入 | 建立預約（交易防護 + 原子扣抵） |
| `GET` | `/api/bookings/my` | 登入 | 查詢個人預約紀錄 |
| `GET` | `/api/bookings` | 管理員 | 篩選查詢全部預約 |
| `PATCH` | `/api/bookings/:id/cancel` | 本人/管理員 | 取消預約並自動退還時數包 |
| `PATCH` | `/api/bookings/:id/status` | 管理員 | 報到 / 完成 / 逾期未到 / 取消 |
| `GET` | `/api/maintenance` | 管理員 | 報修與清潔排程清單 |
| `POST` | `/api/maintenance` | 管理員 | 新增報修（勾選鎖定座位自動維護中） |
| `PATCH` | `/api/maintenance/:id` | 管理員 | 更新狀態（結案自動解除座位鎖定） |
| `GET` | `/api/admin/dashboard` | 管理員 | 今日 KPI 總覽與近 7 日趨勢統計 |

---

## 6. QA 測試驗證清單（Checklist）

- [ ] **環境與編碼**：執行 `run.bat`，CMD / PowerShell 視窗繁體中文顯示無亂碼。
- [ ] **資料庫初始化**：執行 `npm run db:init` 後確認 7 張資料表皆建立成功，重複執行不報錯。
- [ ] **帳號登入**：分別以管理員、時數包會員、月票會員登入，確認頂端導覽列角色與時數餘額正確。
- [ ] **尖離峰跨時段試算**：選擇 `P-01`（獨立包廂）`16:00–20:00`，確認試算結果顯示「離峰 2h × $200 + 尖峰 2h × $260 = NT$ 920」。
- [ ] **防重複預約（Double Booking）**：開兩個瀏覽器視窗同時選取同一座位與時段送出，第二個視窗應收到 `409 Conflict` 衝突提示並自動重整網格。
- [ ] **時數包扣抵與取消退款**：用 `chen@studyspace.tw` 預約 `2h` 時數包（餘額變為 `10.5h`），至「我的預約」取消後應自動退回 `12.5h`。
- [ ] **報修鎖定連動**：後台確認 `W-03` 因插座檢修顯示為「維護中」，前台該列時段網格呈現斜線鎖定且不可預約；後台將該報修單「結案並解鎖」後，前台重新整理即恢復可預約。
- [ ] **後台動態改價**：管理員調整「安靜個人席・尖峰」價格後，前台試算應立即套用新單價。
