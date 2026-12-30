-- =====================================================================
-- StudySpace OS — 社區共享空間／預約制自習室管理系統
-- PostgreSQL 關聯式資料庫建表腳本 (schema.sql)
-- 編碼：UTF-8
-- =====================================================================

-- 啟用 btree_gist 擴充，用於 EXCLUDE USING gist 複合範圍排除約束
-- （防止同一座位在重疊時段出現兩筆有效預約，資料庫層 Double Booking 防護）
CREATE EXTENSION IF NOT EXISTS btree_gist;

-- 通用 updated_at 自動更新觸發函式
CREATE OR REPLACE FUNCTION set_updated_at()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- ---------------------------------------------------------------------
-- 1. users：會員與管理員帳號表
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS users (
    id                  SERIAL PRIMARY KEY,
    name                VARCHAR(80)     NOT NULL,
    email               VARCHAR(160)    NOT NULL UNIQUE,
    password_hash       TEXT            NOT NULL,
    phone               VARCHAR(30)     DEFAULT '',
    role                VARCHAR(20)     NOT NULL DEFAULT 'member'
                        CHECK (role IN ('member', 'admin')),
    remaining_hours     NUMERIC(8, 2)   NOT NULL DEFAULT 0.00
                        CHECK (remaining_hours >= 0),
    monthly_pass_until  DATE            NULL,
    is_active           BOOLEAN         NOT NULL DEFAULT TRUE,
    created_at          TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMPTZ     NOT NULL DEFAULT NOW()
);

COMMENT ON TABLE users IS '會員與管理員帳號、時數包餘額與月票效期';
COMMENT ON COLUMN users.remaining_hours IS '剩餘可用時數包時數（小時）';
COMMENT ON COLUMN users.monthly_pass_until IS '月票有效截止日期（含當日）';

DROP TRIGGER IF EXISTS trg_users_updated_at ON users;
CREATE TRIGGER trg_users_updated_at
    BEFORE UPDATE ON users
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- ---------------------------------------------------------------------
-- 2. seats：座位與空間資源表
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS seats (
    id              SERIAL PRIMARY KEY,
    seat_code       VARCHAR(20)     NOT NULL UNIQUE,
    name            VARCHAR(80)     NOT NULL,
    category        VARCHAR(30)     NOT NULL
                    CHECK (category IN ('quiet', 'window', 'duo', 'pod')),
    capacity        INT             NOT NULL DEFAULT 1
                    CHECK (capacity BETWEEN 1 AND 12),
    zone_label      VARCHAR(60)     NOT NULL DEFAULT '主閱讀區',
    equipment_tags  TEXT[]          NOT NULL DEFAULT '{}',
    status          VARCHAR(20)     NOT NULL DEFAULT 'available'
                    CHECK (status IN ('available', 'maintenance')),
    description     TEXT            NOT NULL DEFAULT '',
    sort_order      INT             NOT NULL DEFAULT 0,
    created_at      TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ     NOT NULL DEFAULT NOW()
);

COMMENT ON TABLE seats IS '座位清單、區域分類、設備標籤與目前開放狀態';
COMMENT ON COLUMN seats.category IS 'quiet=安靜個人席, window=靠窗插座席, duo=雙人討論桌, pod=小型獨立包廂';
COMMENT ON COLUMN seats.status IS 'available=開放預約, maintenance=維護中（前台自動鎖定）';

DROP TRIGGER IF EXISTS trg_seats_updated_at ON seats;
CREATE TRIGGER trg_seats_updated_at
    BEFORE UPDATE ON seats
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- ---------------------------------------------------------------------
-- 3. pricing_rules：尖峰／離峰動態費率規則表
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS pricing_rules (
    id              SERIAL PRIMARY KEY,
    category        VARCHAR(30)     NOT NULL
                    CHECK (category IN ('quiet', 'window', 'duo', 'pod')),
    period_type     VARCHAR(20)     NOT NULL
                    CHECK (period_type IN ('peak', 'off_peak')),
    start_hour      INT             NOT NULL CHECK (start_hour BETWEEN 0 AND 23),
    end_hour        INT             NOT NULL CHECK (end_hour BETWEEN 1 AND 24),
    hourly_rate     INT             NOT NULL CHECK (hourly_rate >= 0),
    label           VARCHAR(80)     NOT NULL,
    updated_at      TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
    UNIQUE (category, period_type)
);

COMMENT ON TABLE pricing_rules IS '依座位類型與尖離峰時段定義之每小時費率（新台幣）';
COMMENT ON COLUMN pricing_rules.period_type IS 'peak=尖峰（預設 18:00-22:00）, off_peak=離峰（其餘營業時間）';

DROP TRIGGER IF EXISTS trg_pricing_rules_updated_at ON pricing_rules;
CREATE TRIGGER trg_pricing_rules_updated_at
    BEFORE UPDATE ON pricing_rules
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- ---------------------------------------------------------------------
-- 4. packages：時數包與月票方案表
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS packages (
    id              SERIAL PRIMARY KEY,
    name            VARCHAR(80)     NOT NULL UNIQUE,
    package_type    VARCHAR(20)     NOT NULL
                    CHECK (package_type IN ('hours', 'monthly')),
    hours_included  NUMERIC(8, 2)   NOT NULL DEFAULT 0.00
                    CHECK (hours_included >= 0),
    duration_days   INT             NULL
                    CHECK (duration_days IS NULL OR duration_days > 0),
    price           INT             NOT NULL CHECK (price >= 0),
    description     TEXT            NOT NULL DEFAULT '',
    is_active       BOOLEAN         NOT NULL DEFAULT TRUE,
    sort_order      INT             NOT NULL DEFAULT 0,
    updated_at      TIMESTAMPTZ     NOT NULL DEFAULT NOW()
);

COMMENT ON TABLE packages IS '可購買之時數包與月票方案';

DROP TRIGGER IF EXISTS trg_packages_updated_at ON packages;
CREATE TRIGGER trg_packages_updated_at
    BEFORE UPDATE ON packages
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- ---------------------------------------------------------------------
-- 5. package_purchases：會員方案購買紀錄表
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS package_purchases (
    id              SERIAL PRIMARY KEY,
    user_id         INT             NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    package_id      INT             NOT NULL REFERENCES packages(id) ON DELETE RESTRICT,
    package_name    VARCHAR(80)     NOT NULL,
    price_paid      INT             NOT NULL CHECK (price_paid >= 0),
    hours_added     NUMERIC(8, 2)   NOT NULL DEFAULT 0.00,
    days_added      INT             NOT NULL DEFAULT 0,
    purchased_at    TIMESTAMPTZ     NOT NULL DEFAULT NOW()
);

COMMENT ON TABLE package_purchases IS '會員購買時數包或月票之交易紀錄';

-- ---------------------------------------------------------------------
-- 6. bookings：座位時段預約紀錄表
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS bookings (
    id              SERIAL PRIMARY KEY,
    booking_code    VARCHAR(32)     NOT NULL UNIQUE,
    user_id         INT             NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    seat_id         INT             NOT NULL REFERENCES seats(id) ON DELETE RESTRICT,
    start_time      TIMESTAMPTZ     NOT NULL,
    end_time        TIMESTAMPTZ     NOT NULL,
    duration_hours  NUMERIC(5, 2)   NOT NULL CHECK (duration_hours > 0),
    billing_type    VARCHAR(20)     NOT NULL
                    CHECK (billing_type IN ('single', 'hours_pack', 'monthly_pass')),
    peak_hours      NUMERIC(5, 2)   NOT NULL DEFAULT 0.00,
    off_peak_hours  NUMERIC(5, 2)   NOT NULL DEFAULT 0.00,
    unit_summary    TEXT            NOT NULL DEFAULT '',
    total_amount    INT             NOT NULL DEFAULT 0 CHECK (total_amount >= 0),
    hours_deducted  NUMERIC(5, 2)   NOT NULL DEFAULT 0.00 CHECK (hours_deducted >= 0),
    status          VARCHAR(20)     NOT NULL DEFAULT 'confirmed'
                    CHECK (status IN ('confirmed', 'checked_in', 'completed', 'cancelled', 'no_show')),
    note            TEXT            NOT NULL DEFAULT '',
    checked_in_at   TIMESTAMPTZ     NULL,
    created_at      TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
    CONSTRAINT chk_booking_time_order CHECK (end_time > start_time),
    -- 核心防重複預約（Double Booking）資料庫層硬性約束：
    -- 僅針對有效狀態 (confirmed / checked_in) 檢查同一 seat_id 的時間區間 '[)' 是否重疊
    CONSTRAINT no_overlapping_active_bookings
        EXCLUDE USING gist (
            seat_id WITH =,
            tstzrange(start_time, end_time, '[)') WITH &&
        )
        WHERE (status IN ('confirmed', 'checked_in'))
);

COMMENT ON TABLE bookings IS '會員座位時段預約紀錄（內建 GiST 時間範圍排除約束防止撞期）';
COMMENT ON COLUMN bookings.status IS 'confirmed=已預約, checked_in=已報到, completed=已完成, cancelled=已取消, no_show=逾期未到';

CREATE INDEX IF NOT EXISTS idx_bookings_time_range ON bookings (start_time, end_time);
CREATE INDEX IF NOT EXISTS idx_bookings_user_id ON bookings (user_id);
CREATE INDEX IF NOT EXISTS idx_bookings_seat_id ON bookings (seat_id);
CREATE INDEX IF NOT EXISTS idx_bookings_status ON bookings (status);

DROP TRIGGER IF EXISTS trg_bookings_updated_at ON bookings;
CREATE TRIGGER trg_bookings_updated_at
    BEFORE UPDATE ON bookings
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- ---------------------------------------------------------------------
-- 7. maintenance_logs：設施報修與清潔排程表
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS maintenance_logs (
    id              SERIAL PRIMARY KEY,
    seat_id         INT             NULL REFERENCES seats(id) ON DELETE SET NULL,
    reported_by     INT             NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    equipment_type  VARCHAR(30)     NOT NULL
                    CHECK (equipment_type IN ('ac', 'outlet', 'lamp', 'whiteboard', 'cleaning', 'other')),
    title           VARCHAR(120)    NOT NULL,
    description     TEXT            NOT NULL DEFAULT '',
    severity        VARCHAR(20)     NOT NULL DEFAULT 'medium'
                    CHECK (severity IN ('low', 'medium', 'high')),
    status          VARCHAR(20)     NOT NULL DEFAULT 'pending'
                    CHECK (status IN ('pending', 'in_progress', 'resolved')),
    lock_seat       BOOLEAN         NOT NULL DEFAULT FALSE,
    scheduled_date  DATE            NULL,
    reported_at     TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
    resolved_at     TIMESTAMPTZ     NULL
);

COMMENT ON TABLE maintenance_logs IS '座位設備報修與例行清潔排程紀錄';
COMMENT ON COLUMN maintenance_logs.seat_id IS '若為全區公共設施（例如全區冷氣），可為 NULL';
COMMENT ON COLUMN maintenance_logs.equipment_type IS 'ac=冷氣, outlet=插座, lamp=檯燈, whiteboard=白板, cleaning=清潔, other=其他';

CREATE INDEX IF NOT EXISTS idx_maintenance_status ON maintenance_logs (status);
CREATE INDEX IF NOT EXISTS idx_maintenance_seat_id ON maintenance_logs (seat_id);
