-- =====================================================================
-- StudySpace OS — 繁體中文測試假資料 (seed.sql)
-- 特色：
--   1. 所有日期以 CURRENT_DATE（Asia/Taipei）動態推算，無論何時匯入，
--      後台儀表板的「今日總預約人次、營收、近一週趨勢」皆有即時資料。
--   2. 密碼皆以 PBKDF2-SHA256 (100,000 iterations) 安全雜湊：
--      - 管理員：admin@studyspace.tw / Admin1234
--      - 會員一：chen@studyspace.tw  / Demo1234  （剩餘 12.5 小時時數包）
--      - 會員二：wang@studyspace.tw  / Demo1234  （月票有效中 + 剩餘 6 小時）
--      - 會員三：lin@studyspace.tw   / Demo1234  （一般單次計費會員）
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. 帳號測試資料 (users)
-- ---------------------------------------------------------------------
INSERT INTO users (name, email, password_hash, phone, role, remaining_hours, monthly_pass_until)
VALUES
    (
        '林書硯（空間店長）',
        'admin@studyspace.tw',
        'pbkdf2_sha256$100000$a1b2c3d4e5f60718293a4b5c6d7e8f90$9efd45fb63a062c7c1285ea4506dde6d208d1ef16e1882f5687c21732128a119',
        '0912-345-678',
        'admin',
        0.00,
        NULL
    ),
    (
        '陳思涵',
        'chen@studyspace.tw',
        'pbkdf2_sha256$100000$11223344556677889900aabbccddeeff$82de5ccc5f358380c88b1d5c1b7aac617c13320204bcd5e79fa5489481146b53',
        '0923-456-789',
        'member',
        12.50,
        NULL
    ),
    (
        '王柏宇',
        'wang@studyspace.tw',
        'pbkdf2_sha256$100000$ffeeddccbbaa00998877665544332211$dee9f797421f281ff1d7870168045cb5a84f5780c60d3d3794dafab40480e28d',
        '0934-567-890',
        'member',
        6.00,
        (CURRENT_DATE + 20)
    ),
    (
        '林祐誠',
        'lin@studyspace.tw',
        'pbkdf2_sha256$100000$0102030405060708090a0b0c0d0e0f10$4cf53a5cc99d2cebd28a5af2eca128b6fb33fe1bae652b7a245fdad92cf0fae0',
        '0956-789-012',
        'member',
        0.00,
        NULL
    )
ON CONFLICT (email) DO NOTHING;

-- ---------------------------------------------------------------------
-- 2. 座位資料 (seats)：12 個空間座位，涵蓋 4 大分類
-- ---------------------------------------------------------------------
INSERT INTO seats (seat_code, name, category, capacity, zone_label, equipment_tags, status, description, sort_order)
VALUES
    ('Q-01', '靜謐席 01', 'quiet', 1, 'A 區・極靜閱讀', ARRAY['LED護眼檯燈', '隔板', 'USB-C插座'], 'available', '遠離走道與交談區，適合專注閱讀與論文寫作。', 10),
    ('Q-02', '靜謐席 02', 'quiet', 1, 'A 區・極靜閱讀', ARRAY['LED護眼檯燈', '隔板', '人體工學椅'], 'available', '備有柔和黃光檯燈與寬敞桌面，久坐不疲勞。', 20),
    ('Q-03', '靜謐席 03', 'quiet', 1, 'A 區・極靜閱讀', ARRAY['LED護眼檯燈', '隔板', '掛衣鉤'], 'available', '緊鄰書架與植栽，視線放鬆。', 30),
    ('Q-04', '靜謐席 04', 'quiet', 1, 'A 區・極靜閱讀', ARRAY['LED護眼檯燈', '隔板', '插座'], 'available', '獨立單人側邊位，具基本電源插座。', 40),

    ('W-01', '窗景席 01', 'window', 1, 'B 區・採光靠窗', ARRAY['雙孔插座', 'Type-C快充', '自然採光', '置物籃'], 'available', '面向社區中庭綠意，自然光充足且電力配置完整。', 50),
    ('W-02', '窗景席 02', 'window', 1, 'B 區・採光靠窗', ARRAY['雙孔插座', 'Type-C快充', '自然採光', '螢幕架'], 'available', '附木質筆電增高架，適合長時間編程與遠距辦公。', 60),
    ('W-03', '窗景席 03', 'window', 1, 'B 區・採光靠窗', ARRAY['雙孔插座', '自然採光', '捲簾'], 'maintenance', '目前因插座接觸不良安排檢修中，暫停開放預約。', 70),

    ('D-01', '討論桌 01', 'duo', 2, 'C 區・輕聲共創', ARRAY['雙人寬桌', '兩組插座', '桌面白板'], 'available', '適合專題組員討論、家教或一對一簡報演練。', 80),
    ('D-02', '討論桌 02', 'duo', 2, 'C 區・輕聲共創', ARRAY['雙人寬桌', '兩組插座', '外接螢幕'], 'available', '配備 24 吋外接螢幕與 HDMI 轉接線。', 90),
    ('D-03', '討論桌 03', 'duo', 2, 'C 區・輕聲共創', ARRAY['雙人寬桌', '壁掛白板', '白板筆'], 'available', '側邊附大型玻璃白板，方便經濟圖表與架構推演。', 100),

    ('P-01', '獨立包廂 01', 'pod', 4, 'D 區・隔音包廂', ARRAY['隔音玻璃門', '冷氣獨立控溫', '壁掛白板', '視訊補光燈', '27吋螢幕'], 'available', '完全獨立隔音空間，適合線上面試、團隊會議與錄音。', 110),
    ('P-02', '獨立包廂 02', 'pod', 4, 'D 區・隔音包廂', ARRAY['隔音玻璃門', '冷氣獨立控溫', '投影電視', '延長線'], 'available', '可容納 4 人小組討論或小型讀書會。', 120)
ON CONFLICT (seat_code) DO NOTHING;

-- ---------------------------------------------------------------------
-- 3. 尖峰／離峰動態費率規則 (pricing_rules)
-- ---------------------------------------------------------------------
INSERT INTO pricing_rules (category, period_type, start_hour, end_hour, hourly_rate, label)
VALUES
    ('quiet',  'off_peak',  8, 18,  50, '安靜個人席・離峰時段'),
    ('quiet',  'peak',     18, 22,  70, '安靜個人席・尖峰時段'),
    ('window', 'off_peak',  8, 18,  65, '靠窗插座席・離峰時段'),
    ('window', 'peak',     18, 22,  90, '靠窗插座席・尖峰時段'),
    ('duo',    'off_peak',  8, 18, 120, '雙人討論桌・離峰時段'),
    ('duo',    'peak',     18, 22, 160, '雙人討論桌・尖峰時段'),
    ('pod',    'off_peak',  8, 18, 200, '小型獨立包廂・離峰時段'),
    ('pod',    'peak',     18, 22, 260, '小型獨立包廂・尖峰時段')
ON CONFLICT (category, period_type) DO NOTHING;

-- ---------------------------------------------------------------------
-- 4. 時數包與月票方案 (packages)
-- ---------------------------------------------------------------------
INSERT INTO packages (name, package_type, hours_included, duration_days, price, description, is_active, sort_order)
VALUES
    ('10 小時輕量包', 'hours', 10.00, NULL, 520, '適合每週自習 1–2 次的同學，無使用期限，尖離峰皆可折抵。', TRUE, 10),
    ('20 小時進修包', 'hours', 20.00, NULL, 960, '平均每小時 NT$ 48，期中考與證照準備首選。', TRUE, 20),
    ('40 小時衝刺包', 'hours', 40.00, NULL, 1760, '平均每小時 NT$ 44，專題與研究所考生高 CP 值方案。', TRUE, 30),
    ('30 日暢讀月票', 'monthly', 0.00, 30, 2680, '效期內可免費預約安靜個人席、靠窗插座席與雙人討論桌（每日限一次）。', TRUE, 40)
ON CONFLICT (name) DO NOTHING;

-- ---------------------------------------------------------------------
-- 5. 近一週模擬購買紀錄 (package_purchases)
-- ---------------------------------------------------------------------
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM package_purchases) THEN
        INSERT INTO package_purchases (user_id, package_id, package_name, price_paid, hours_added, days_added, purchased_at)
        VALUES
            (
                (SELECT id FROM users WHERE email = 'chen@studyspace.tw'),
                (SELECT id FROM packages WHERE name = '20 小時進修包'),
                '20 小時進修包', 960, 20.00, 0,
                ((CURRENT_DATE - 6) + TIME '10:30') AT TIME ZONE 'Asia/Taipei'
            ),
            (
                (SELECT id FROM users WHERE email = 'wang@studyspace.tw'),
                (SELECT id FROM packages WHERE name = '30 日暢讀月票'),
                '30 日暢讀月票', 2680, 0.00, 30,
                ((CURRENT_DATE - 10) + TIME '14:15') AT TIME ZONE 'Asia/Taipei'
            );
    END IF;
END $$;

-- ---------------------------------------------------------------------
-- 6. 近一週與今日／明日模擬預約資料 (bookings)
--    注意：每一天皆確保同一座位不重疊，以符合 GiST 防重疊約束。
-- ---------------------------------------------------------------------
INSERT INTO bookings (
    booking_code, user_id, seat_id, start_time, end_time,
    duration_hours, billing_type, peak_hours, off_peak_hours,
    unit_summary, total_amount, hours_deducted, status, note, checked_in_at
)
VALUES
    -- ===== 今日預約 (CURRENT_DATE) =====
    (
        'SS-TODAY-01',
        (SELECT id FROM users WHERE email = 'lin@studyspace.tw'),
        (SELECT id FROM seats WHERE seat_code = 'Q-01'),
        ((CURRENT_DATE) + TIME '09:00') AT TIME ZONE 'Asia/Taipei',
        ((CURRENT_DATE) + TIME '12:00') AT TIME ZONE 'Asia/Taipei',
        3.00, 'single', 0.00, 3.00, '離峰 3h × $50', 150, 0.00,
        'checked_in', '準備計量經濟期末報告',
        ((CURRENT_DATE) + TIME '09:05') AT TIME ZONE 'Asia/Taipei'
    ),
    (
        'SS-TODAY-02',
        (SELECT id FROM users WHERE email = 'chen@studyspace.tw'),
        (SELECT id FROM seats WHERE seat_code = 'Q-02'),
        ((CURRENT_DATE) + TIME '10:00') AT TIME ZONE 'Asia/Taipei',
        ((CURRENT_DATE) + TIME '13:00') AT TIME ZONE 'Asia/Taipei',
        3.00, 'hours_pack', 0.00, 3.00, '時數包扣抵 3.0h', 0, 3.00,
        'checked_in', '系統分析 ERD 複習',
        ((CURRENT_DATE) + TIME '10:02') AT TIME ZONE 'Asia/Taipei'
    ),
    (
        'SS-TODAY-03',
        (SELECT id FROM users WHERE email = 'lin@studyspace.tw'),
        (SELECT id FROM seats WHERE seat_code = 'W-01'),
        ((CURRENT_DATE) + TIME '13:00') AT TIME ZONE 'Asia/Taipei',
        ((CURRENT_DATE) + TIME '16:00') AT TIME ZONE 'Asia/Taipei',
        3.00, 'single', 0.00, 3.00, '離峰 3h × $65', 195, 0.00,
        'confirmed', '筆電需要靠窗插座', NULL
    ),
    (
        'SS-TODAY-04',
        (SELECT id FROM users WHERE email = 'lin@studyspace.tw'),
        (SELECT id FROM seats WHERE seat_code = 'W-02'),
        ((CURRENT_DATE) + TIME '18:00') AT TIME ZONE 'Asia/Taipei',
        ((CURRENT_DATE) + TIME '21:00') AT TIME ZONE 'Asia/Taipei',
        3.00, 'single', 3.00, 0.00, '尖峰 3h × $90', 270, 0.00,
        'confirmed', '晚間遠距會議', NULL
    ),
    (
        'SS-TODAY-05',
        (SELECT id FROM users WHERE email = 'wang@studyspace.tw'),
        (SELECT id FROM seats WHERE seat_code = 'D-01'),
        ((CURRENT_DATE) + TIME '14:00') AT TIME ZONE 'Asia/Taipei',
        ((CURRENT_DATE) + TIME '17:00') AT TIME ZONE 'Asia/Taipei',
        3.00, 'monthly_pass', 0.00, 3.00, '月票方案扣抵', 0, 0.00,
        'checked_in', '雙人專題簡報討論',
        ((CURRENT_DATE) + TIME '14:08') AT TIME ZONE 'Asia/Taipei'
    ),
    (
        'SS-TODAY-06',
        (SELECT id FROM users WHERE email = 'chen@studyspace.tw'),
        (SELECT id FROM seats WHERE seat_code = 'P-01'),
        ((CURRENT_DATE) + TIME '16:00') AT TIME ZONE 'Asia/Taipei',
        ((CURRENT_DATE) + TIME '20:00') AT TIME ZONE 'Asia/Taipei',
        4.00, 'single', 2.00, 2.00, '離峰 2h × $200 + 尖峰 2h × $260', 920, 0.00,
        'confirmed', '畢業專題模擬發表（4人）', NULL
    ),
    (
        'SS-TODAY-07',
        (SELECT id FROM users WHERE email = 'lin@studyspace.tw'),
        (SELECT id FROM seats WHERE seat_code = 'Q-04'),
        ((CURRENT_DATE) + TIME '09:00') AT TIME ZONE 'Asia/Taipei',
        ((CURRENT_DATE) + TIME '11:00') AT TIME ZONE 'Asia/Taipei',
        2.00, 'single', 0.00, 2.00, '離峰 2h × $50', 100, 0.00,
        'no_show', '超過保留時間 20 分鐘未報到', NULL
    ),
    (
        'SS-TODAY-08',
        (SELECT id FROM users WHERE email = 'chen@studyspace.tw'),
        (SELECT id FROM seats WHERE seat_code = 'D-02'),
        ((CURRENT_DATE) + TIME '19:00') AT TIME ZONE 'Asia/Taipei',
        ((CURRENT_DATE) + TIME '21:00') AT TIME ZONE 'Asia/Taipei',
        2.00, 'single', 2.00, 0.00, '尖峰 2h × $160', 320, 0.00,
        'confirmed', '使用外接螢幕檢視財務報表', NULL
    ),
    (
        'SS-TODAY-09',
        (SELECT id FROM users WHERE email = 'wang@studyspace.tw'),
        (SELECT id FROM seats WHERE seat_code = 'Q-03'),
        ((CURRENT_DATE) + TIME '14:00') AT TIME ZONE 'Asia/Taipei',
        ((CURRENT_DATE) + TIME '16:00') AT TIME ZONE 'Asia/Taipei',
        2.00, 'monthly_pass', 0.00, 2.00, '月票方案扣抵', 0, 0.00,
        'cancelled', '臨時改為線上討論，提前取消', NULL
    ),

    -- ===== 昨日 (CURRENT_DATE - 1) =====
    (
        'SS-D1-01',
        (SELECT id FROM users WHERE email = 'lin@studyspace.tw'),
        (SELECT id FROM seats WHERE seat_code = 'Q-01'),
        ((CURRENT_DATE - 1) + TIME '13:00') AT TIME ZONE 'Asia/Taipei',
        ((CURRENT_DATE - 1) + TIME '17:00') AT TIME ZONE 'Asia/Taipei',
        4.00, 'single', 0.00, 4.00, '離峰 4h × $50', 200, 0.00,
        'completed', '整理文獻回顧筆記',
        ((CURRENT_DATE - 1) + TIME '13:03') AT TIME ZONE 'Asia/Taipei'
    ),
    (
        'SS-D1-02',
        (SELECT id FROM users WHERE email = 'chen@studyspace.tw'),
        (SELECT id FROM seats WHERE seat_code = 'W-01'),
        ((CURRENT_DATE - 1) + TIME '17:00') AT TIME ZONE 'Asia/Taipei',
        ((CURRENT_DATE - 1) + TIME '20:00') AT TIME ZONE 'Asia/Taipei',
        3.00, 'single', 2.00, 1.00, '離峰 1h × $65 + 尖峰 2h × $90', 245, 0.00,
        'completed', '撰寫資料庫作業',
        ((CURRENT_DATE - 1) + TIME '17:00') AT TIME ZONE 'Asia/Taipei'
    ),
    (
        'SS-D1-03',
        (SELECT id FROM users WHERE email = 'wang@studyspace.tw'),
        (SELECT id FROM seats WHERE seat_code = 'D-01'),
        ((CURRENT_DATE - 1) + TIME '18:00') AT TIME ZONE 'Asia/Taipei',
        ((CURRENT_DATE - 1) + TIME '21:00') AT TIME ZONE 'Asia/Taipei',
        3.00, 'monthly_pass', 3.00, 0.00, '月票方案扣抵', 0, 0.00,
        'completed', '期中讀書會',
        ((CURRENT_DATE - 1) + TIME '18:04') AT TIME ZONE 'Asia/Taipei'
    ),
    (
        'SS-D1-04',
        (SELECT id FROM users WHERE email = 'lin@studyspace.tw'),
        (SELECT id FROM seats WHERE seat_code = 'P-02'),
        ((CURRENT_DATE - 1) + TIME '14:00') AT TIME ZONE 'Asia/Taipei',
        ((CURRENT_DATE - 1) + TIME '17:00') AT TIME ZONE 'Asia/Taipei',
        3.00, 'single', 0.00, 3.00, '離峰 3h × $200', 600, 0.00,
        'completed', '客戶線上簡報會議',
        ((CURRENT_DATE - 1) + TIME '13:55') AT TIME ZONE 'Asia/Taipei'
    ),

    -- ===== 2 天前 (CURRENT_DATE - 2) =====
    (
        'SS-D2-01',
        (SELECT id FROM users WHERE email = 'chen@studyspace.tw'),
        (SELECT id FROM seats WHERE seat_code = 'Q-02'),
        ((CURRENT_DATE - 2) + TIME '09:00') AT TIME ZONE 'Asia/Taipei',
        ((CURRENT_DATE - 2) + TIME '12:00') AT TIME ZONE 'Asia/Taipei',
        3.00, 'hours_pack', 0.00, 3.00, '時數包扣抵 3.0h', 0, 3.00,
        'completed', '英文簡報演練',
        ((CURRENT_DATE - 2) + TIME '09:01') AT TIME ZONE 'Asia/Taipei'
    ),
    (
        'SS-D2-02',
        (SELECT id FROM users WHERE email = 'lin@studyspace.tw'),
        (SELECT id FROM seats WHERE seat_code = 'W-02'),
        ((CURRENT_DATE - 2) + TIME '18:00') AT TIME ZONE 'Asia/Taipei',
        ((CURRENT_DATE - 2) + TIME '22:00') AT TIME ZONE 'Asia/Taipei',
        4.00, 'single', 4.00, 0.00, '尖峰 4h × $90', 360, 0.00,
        'completed', '趕製網頁程式專題',
        ((CURRENT_DATE - 2) + TIME '18:02') AT TIME ZONE 'Asia/Taipei'
    ),
    (
        'SS-D2-03',
        (SELECT id FROM users WHERE email = 'lin@studyspace.tw'),
        (SELECT id FROM seats WHERE seat_code = 'D-02'),
        ((CURRENT_DATE - 2) + TIME '14:00') AT TIME ZONE 'Asia/Taipei',
        ((CURRENT_DATE - 2) + TIME '16:00') AT TIME ZONE 'Asia/Taipei',
        2.00, 'single', 0.00, 2.00, '離峰 2h × $120', 240, 0.00,
        'completed', '經濟模型討論',
        ((CURRENT_DATE - 2) + TIME '14:05') AT TIME ZONE 'Asia/Taipei'
    ),

    -- ===== 3 天前 (CURRENT_DATE - 3) =====
    (
        'SS-D3-01',
        (SELECT id FROM users WHERE email = 'chen@studyspace.tw'),
        (SELECT id FROM seats WHERE seat_code = 'Q-03'),
        ((CURRENT_DATE - 3) + TIME '13:00') AT TIME ZONE 'Asia/Taipei',
        ((CURRENT_DATE - 3) + TIME '15:00') AT TIME ZONE 'Asia/Taipei',
        2.00, 'hours_pack', 0.00, 2.00, '時數包扣抵 2.0h', 0, 2.00,
        'completed', '閱讀產業報告',
        ((CURRENT_DATE - 3) + TIME '13:01') AT TIME ZONE 'Asia/Taipei'
    ),
    (
        'SS-D3-02',
        (SELECT id FROM users WHERE email = 'lin@studyspace.tw'),
        (SELECT id FROM seats WHERE seat_code = 'P-01'),
        ((CURRENT_DATE - 3) + TIME '16:00') AT TIME ZONE 'Asia/Taipei',
        ((CURRENT_DATE - 3) + TIME '19:00') AT TIME ZONE 'Asia/Taipei',
        3.00, 'single', 1.00, 2.00, '離峰 2h × $200 + 尖峰 1h × $260', 660, 0.00,
        'completed', '團隊衝刺規劃會議',
        ((CURRENT_DATE - 3) + TIME '15:58') AT TIME ZONE 'Asia/Taipei'
    ),

    -- ===== 4 天前 (CURRENT_DATE - 4) =====
    (
        'SS-D4-01',
        (SELECT id FROM users WHERE email = 'lin@studyspace.tw'),
        (SELECT id FROM seats WHERE seat_code = 'W-01'),
        ((CURRENT_DATE - 4) + TIME '10:00') AT TIME ZONE 'Asia/Taipei',
        ((CURRENT_DATE - 4) + TIME '14:00') AT TIME ZONE 'Asia/Taipei',
        4.00, 'single', 0.00, 4.00, '離峰 4h × $65', 260, 0.00,
        'completed', '整理問卷資料分析',
        ((CURRENT_DATE - 4) + TIME '10:06') AT TIME ZONE 'Asia/Taipei'
    ),
    (
        'SS-D4-02',
        (SELECT id FROM users WHERE email = 'chen@studyspace.tw'),
        (SELECT id FROM seats WHERE seat_code = 'D-03'),
        ((CURRENT_DATE - 4) + TIME '18:00') AT TIME ZONE 'Asia/Taipei',
        ((CURRENT_DATE - 4) + TIME '21:00') AT TIME ZONE 'Asia/Taipei',
        3.00, 'single', 3.00, 0.00, '尖峰 3h × $160', 480, 0.00,
        'completed', '白板繪製系統架構圖',
        ((CURRENT_DATE - 4) + TIME '18:00') AT TIME ZONE 'Asia/Taipei'
    ),

    -- ===== 5 天前 (CURRENT_DATE - 5) =====
    (
        'SS-D5-01',
        (SELECT id FROM users WHERE email = 'wang@studyspace.tw'),
        (SELECT id FROM seats WHERE seat_code = 'W-02'),
        ((CURRENT_DATE - 5) + TIME '09:00') AT TIME ZONE 'Asia/Taipei',
        ((CURRENT_DATE - 5) + TIME '12:00') AT TIME ZONE 'Asia/Taipei',
        3.00, 'monthly_pass', 0.00, 3.00, '月票方案扣抵', 0, 0.00,
        'completed', '晨間寫作',
        ((CURRENT_DATE - 5) + TIME '09:04') AT TIME ZONE 'Asia/Taipei'
    ),
    (
        'SS-D5-02',
        (SELECT id FROM users WHERE email = 'lin@studyspace.tw'),
        (SELECT id FROM seats WHERE seat_code = 'P-02'),
        ((CURRENT_DATE - 5) + TIME '17:00') AT TIME ZONE 'Asia/Taipei',
        ((CURRENT_DATE - 5) + TIME '20:00') AT TIME ZONE 'Asia/Taipei',
        3.00, 'single', 2.00, 1.00, '離峰 1h × $200 + 尖峰 2h × $260', 720, 0.00,
        'completed', '線上面試場地租借',
        ((CURRENT_DATE - 5) + TIME '16:56') AT TIME ZONE 'Asia/Taipei'
    ),

    -- ===== 6 天前 (CURRENT_DATE - 6) =====
    (
        'SS-D6-01',
        (SELECT id FROM users WHERE email = 'lin@studyspace.tw'),
        (SELECT id FROM seats WHERE seat_code = 'Q-01'),
        ((CURRENT_DATE - 6) + TIME '14:00') AT TIME ZONE 'Asia/Taipei',
        ((CURRENT_DATE - 6) + TIME '18:00') AT TIME ZONE 'Asia/Taipei',
        4.00, 'single', 0.00, 4.00, '離峰 4h × $50', 200, 0.00,
        'completed', '統計學模擬考',
        ((CURRENT_DATE - 6) + TIME '14:02') AT TIME ZONE 'Asia/Taipei'
    ),
    (
        'SS-D6-02',
        (SELECT id FROM users WHERE email = 'chen@studyspace.tw'),
        (SELECT id FROM seats WHERE seat_code = 'P-01'),
        ((CURRENT_DATE - 6) + TIME '19:00') AT TIME ZONE 'Asia/Taipei',
        ((CURRENT_DATE - 6) + TIME '21:00') AT TIME ZONE 'Asia/Taipei',
        2.00, 'single', 2.00, 0.00, '尖峰 2h × $260', 520, 0.00,
        'completed', '專題指導會議',
        ((CURRENT_DATE - 6) + TIME '18:55') AT TIME ZONE 'Asia/Taipei'
    ),

    -- ===== 明日預約 (CURRENT_DATE + 1) =====
    (
        'SS-TMR-01',
        (SELECT id FROM users WHERE email = 'chen@studyspace.tw'),
        (SELECT id FROM seats WHERE seat_code = 'Q-01'),
        ((CURRENT_DATE + 1) + TIME '10:00') AT TIME ZONE 'Asia/Taipei',
        ((CURRENT_DATE + 1) + TIME '13:00') AT TIME ZONE 'Asia/Taipei',
        3.00, 'hours_pack', 0.00, 3.00, '時數包扣抵 3.0h', 0, 3.00,
        'confirmed', '預計複習資料結構', NULL
    ),
    (
        'SS-TMR-02',
        (SELECT id FROM users WHERE email = 'lin@studyspace.tw'),
        (SELECT id FROM seats WHERE seat_code = 'W-01'),
        ((CURRENT_DATE + 1) + TIME '18:00') AT TIME ZONE 'Asia/Taipei',
        ((CURRENT_DATE + 1) + TIME '21:00') AT TIME ZONE 'Asia/Taipei',
        3.00, 'single', 3.00, 0.00, '尖峰 3h × $90', 270, 0.00,
        'confirmed', '晚間自習', NULL
    ),
    (
        'SS-TMR-03',
        (SELECT id FROM users WHERE email = 'wang@studyspace.tw'),
        (SELECT id FROM seats WHERE seat_code = 'P-01'),
        ((CURRENT_DATE + 1) + TIME '14:00') AT TIME ZONE 'Asia/Taipei',
        ((CURRENT_DATE + 1) + TIME '16:00') AT TIME ZONE 'Asia/Taipei',
        2.00, 'single', 0.00, 2.00, '離峰 2h × $200', 400, 0.00,
        'confirmed', '小組模擬答辯', NULL
    )
ON CONFLICT (booking_code) DO NOTHING;

-- ---------------------------------------------------------------------
-- 7. 設施報修與清潔排程紀錄 (maintenance_logs)
-- ---------------------------------------------------------------------
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM maintenance_logs) THEN
        INSERT INTO maintenance_logs (
            seat_id, reported_by, equipment_type, title, description,
            severity, status, lock_seat, scheduled_date, reported_at, resolved_at
        )
        VALUES
            (
                (SELECT id FROM seats WHERE seat_code = 'W-03'),
                (SELECT id FROM users WHERE email = 'admin@studyspace.tw'),
                'outlet',
                'W-03 靠窗雙孔插座接觸不良',
                '會員回報筆電變壓器插入右側插座會偶爾斷電，已安排水電師傅檢修，期間鎖定座位不開放預約。',
                'high', 'in_progress', TRUE,
                CURRENT_DATE + 1,
                ((CURRENT_DATE - 1) + TIME '16:20') AT TIME ZONE 'Asia/Taipei',
                NULL
            ),
            (
                (SELECT id FROM seats WHERE seat_code = 'P-02'),
                (SELECT id FROM users WHERE email = 'admin@studyspace.tw'),
                'ac',
                'P-02 包廂冷氣出風口清潔',
                '例行季度保養，預計進行濾網拆洗與冷凝排水檢查。',
                'medium', 'pending', FALSE,
                CURRENT_DATE + 2,
                ((CURRENT_DATE) + TIME '09:30') AT TIME ZONE 'Asia/Taipei',
                NULL
            ),
            (
                (SELECT id FROM seats WHERE seat_code = 'D-03'),
                (SELECT id FROM users WHERE email = 'chen@studyspace.tw'),
                'whiteboard',
                'D-03 壁掛白板筆墨水耗盡與板擦更換',
                '黑色與藍色白板筆幾乎無水，建議補充一組新筆並更換板擦。',
                'low', 'pending', FALSE,
                CURRENT_DATE + 1,
                ((CURRENT_DATE) + TIME '11:10') AT TIME ZONE 'Asia/Taipei',
                NULL
            ),
            (
                (SELECT id FROM seats WHERE seat_code = 'Q-04'),
                (SELECT id FROM users WHERE email = 'admin@studyspace.tw'),
                'lamp',
                'Q-04 LED 檯燈調光旋鈕鬆動',
                '已更換固定墊片並完成亮度測試，恢復正常開放使用。',
                'medium', 'resolved', FALSE,
                CURRENT_DATE - 2,
                ((CURRENT_DATE - 3) + TIME '15:00') AT TIME ZONE 'Asia/Taipei',
                ((CURRENT_DATE - 2) + TIME '10:30') AT TIME ZONE 'Asia/Taipei'
            ),
            (
                NULL,
                (SELECT id FROM users WHERE email = 'admin@studyspace.tw'),
                'cleaning',
                '全區地毯吸塵與桌面酒精消毒（例行）',
                '每週日上午開店前完成全區深度清潔與空氣清淨機濾網巡檢。',
                'low', 'resolved', FALSE,
                CURRENT_DATE - 3,
                ((CURRENT_DATE - 3) + TIME '07:40') AT TIME ZONE 'Asia/Taipei',
                ((CURRENT_DATE - 3) + TIME '08:45') AT TIME ZONE 'Asia/Taipei'
            );
    END IF;
END $$;
