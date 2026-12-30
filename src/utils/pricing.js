/**
 * 動態定價與時段計算工具（尖峰 18:00-22:00 / 離峰其餘時段）
 * 統一以台灣時區 Asia/Taipei (+08:00) 處理營業時間。
 */
const OPEN_HOUR = 8;
const CLOSE_HOUR = 22;
const MAX_BOOKING_HOURS = 8;

const CATEGORY_LABELS = {
    quiet: '安靜個人席',
    window: '靠窗插座席',
    duo: '雙人討論桌',
    pod: '小型獨立包廂'
};

function pad2(num) {
    return String(num).padStart(2, '0');
}

function isValidDateString(str) {
    if (typeof str !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(str)) return false;
    const [y, m, d] = str.split('-').map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d));
    return (
        dt.getUTCFullYear() === y &&
        dt.getUTCMonth() === m - 1 &&
        dt.getUTCDate() === d
    );
}

function getTodayTaipei() {
    const formatter = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Asia/Taipei',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit'
    });
    return formatter.format(new Date());
}

function addDays(dateStr, days) {
    const [y, m, d] = dateStr.split('-').map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d));
    dt.setUTCDate(dt.getUTCDate() + days);
    return dt.toISOString().slice(0, 10);
}

function toTaipeiTimestamptz(dateStr, hour) {
    return `${dateStr}T${pad2(hour)}:00:00+08:00`;
}

/**
 * 逐小時計算尖峰與離峰時數、單次金額與明細字串
 */
function calculateBookingPrice({ category, startHour, endHour, rules, billingType = 'single' }) {
    const s = Number(startHour);
    const e = Number(endHour);
    if (!Number.isInteger(s) || !Number.isInteger(e) || s < OPEN_HOUR || e > CLOSE_HOUR || e <= s) {
        const err = new Error(`預約時段須介於 ${pad2(OPEN_HOUR)}:00 至 ${pad2(CLOSE_HOUR)}:00，且結束時間須晚於開始時間`);
        err.status = 400;
        throw err;
    }

    const durationHours = e - s;
    if (durationHours > MAX_BOOKING_HOURS) {
        const err = new Error(`單筆預約最長不可超過 ${MAX_BOOKING_HOURS} 小時`);
        err.status = 400;
        throw err;
    }

    const categoryRules = rules.filter((r) => r.category === category);
    const peakRule = categoryRules.find((r) => r.period_type === 'peak');
    const offPeakRule = categoryRules.find((r) => r.period_type === 'off_peak');

    const peakStart = peakRule ? Number(peakRule.start_hour) : 18;
    const peakEnd = peakRule ? Number(peakRule.end_hour) : 22;
    const peakRate = peakRule ? Number(peakRule.hourly_rate) : 0;
    const offPeakRate = offPeakRule ? Number(offPeakRule.hourly_rate) : 0;

    let peakHours = 0;
    let offPeakHours = 0;
    const hourlyBreakdown = [];

    for (let h = s; h < e; h += 1) {
        const isPeak = h >= peakStart && h < peakEnd;
        if (isPeak) {
            peakHours += 1;
            hourlyBreakdown.push({
                slot: `${pad2(h)}:00-${pad2(h + 1)}:00`,
                period: 'peak',
                rate: peakRate
            });
        } else {
            offPeakHours += 1;
            hourlyBreakdown.push({
                slot: `${pad2(h)}:00-${pad2(h + 1)}:00`,
                period: 'off_peak',
                rate: offPeakRate
            });
        }
    }

    const singleTotal = offPeakHours * offPeakRate + peakHours * peakRate;
    const summaryParts = [];
    if (offPeakHours > 0) summaryParts.push(`離峰 ${offPeakHours}h × $${offPeakRate}`);
    if (peakHours > 0) summaryParts.push(`尖峰 ${peakHours}h × $${peakRate}`);
    const singleSummary = summaryParts.join(' + ');

    let totalAmount = singleTotal;
    let hoursDeducted = 0;
    let unitSummary = singleSummary;

    if (billingType === 'hours_pack') {
        totalAmount = 0;
        hoursDeducted = durationHours;
        unitSummary = `時數包扣抵 ${durationHours.toFixed(1)}h（原價 $${singleTotal}）`;
    } else if (billingType === 'monthly_pass') {
        totalAmount = 0;
        hoursDeducted = 0;
        unitSummary = `月票方案扣抵（原價 $${singleTotal}）`;
    }

    return {
        category,
        categoryLabel: CATEGORY_LABELS[category] || category,
        durationHours,
        peakHours,
        offPeakHours,
        peakRate,
        offPeakRate,
        peakRange: `${pad2(peakStart)}:00-${pad2(peakEnd)}:00`,
        singleTotal,
        billingType,
        totalAmount,
        hoursDeducted,
        unitSummary,
        hourlyBreakdown
    };
}

function generateBookingCode() {
    const now = new Date();
    const datePart = getTodayTaipei().replace(/-/g, '').slice(2);
    const rand = Math.random().toString(36).slice(2, 6).toUpperCase();
    const sec = String(now.getSeconds()).padStart(2, '0');
    return `SS-${datePart}-${sec}${rand}`;
}

module.exports = {
    OPEN_HOUR,
    CLOSE_HOUR,
    MAX_BOOKING_HOURS,
    CATEGORY_LABELS,
    pad2,
    isValidDateString,
    getTodayTaipei,
    addDays,
    toTaipeiTimestamptz,
    calculateBookingPrice,
    generateBookingCode
};
