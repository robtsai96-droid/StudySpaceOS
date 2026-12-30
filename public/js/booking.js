/**
 * 前台座位圖、日/週曆時段網格、動態定價試算與預約送出邏輯
 */
document.addEventListener('DOMContentLoaded', async () => {
    const state = {
        date: StudySpace.getTodayTaipei(),
        category: 'all',
        view: 'day',
        hours: [],
        seats: [],
        rules: [],
        selectedSeatId: null,
        startHour: 14,
        endHour: 16,
        billingType: 'single',
        anchorHour: null
    };

    const dateInput = document.getElementById('booking-date');
    const startSelect = document.getElementById('start-hour');
    const endSelect = document.getElementById('end-hour');
    const confirmBtn = document.getElementById('confirm-booking-btn');

    dateInput.value = state.date;

    await StudySpace.refreshUser();
    StudySpace.renderTopbar('booking');
    updateMemberHints();

    function updateMemberHints() {
        const user = StudySpace.getUser();
        const hoursHint = document.getElementById('member-hours-hint');
        const passHint = document.getElementById('member-pass-hint');
        if (!user) {
            hoursHint.textContent = '請先登入以檢視剩餘時數包';
            passHint.textContent = '請先登入以檢視月票效期';
            return;
        }
        hoursHint.textContent = `目前剩餘：${Number(user.remaining_hours).toFixed(1)} 小時`;
        if (user.monthly_pass_until && user.monthly_pass_until >= state.date) {
            passHint.textContent = `有效期限至 ${user.monthly_pass_until}（含當日）`;
        } else {
            passHint.textContent = user.monthly_pass_until
                ? `已於 ${user.monthly_pass_until} 到期`
                : '尚未開通月票方案';
        }
    }

    function populateHourSelects() {
        startSelect.innerHTML = '';
        endSelect.innerHTML = '';
        for (let h = 8; h < 22; h += 1) {
            const opt = document.createElement('option');
            opt.value = String(h);
            opt.textContent = `${StudySpace.pad2(h)}:00${h >= 18 ? ' (尖峰)' : ''}`;
            startSelect.appendChild(opt);
        }
        for (let h = 9; h <= 22; h += 1) {
            const opt = document.createElement('option');
            opt.value = String(h);
            opt.textContent = `${StudySpace.pad2(h)}:00`;
            endSelect.appendChild(opt);
        }
        startSelect.value = String(state.startHour);
        endSelect.value = String(state.endHour);
    }

    function getSelectedSeat() {
        return state.seats.find((s) => s.id === state.selectedSeatId) || null;
    }

    async function loadPricing() {
        try {
            const data = await StudySpace.api('/api/pricing');
            state.rules = data.rules || [];
        } catch (err) {
            StudySpace.toast(`無法讀取費率：${err.message}`, 'error');
        }
    }

    async function loadAvailability() {
        try {
            const data = await StudySpace.api(
                `/api/seats/availability?date=${encodeURIComponent(state.date)}&category=${encodeURIComponent(state.category)}`
            );
            state.hours = data.hours || [];
            state.seats = data.seats || [];
            document.getElementById('grid-date-label').textContent = `${state.date} (${StudySpace.weekdayZh(state.date)})`;
            document.getElementById('seat-count-label').textContent = `共顯示 ${state.seats.length} 個空間座位`;

            // 若尚未選取座位或已被篩選掉，自動選取第一個開放座位
            const exists = state.seats.some((s) => s.id === state.selectedSeatId);
            if (!exists) {
                const firstOpen = state.seats.find((s) => s.status === 'available');
                state.selectedSeatId = firstOpen ? firstOpen.id : (state.seats[0]?.id || null);
            }

            renderSlotGrid();
            renderSeatCards();
            updateSelectedSeatBanner();
            await refreshEstimate();
            updateMemberHints();
        } catch (err) {
            StudySpace.toast(`讀取座位狀態失敗：${err.message}`, 'error');
        }
    }

    async function loadWeekSummary() {
        const weekGrid = document.getElementById('week-grid');
        try {
            const data = await StudySpace.api(
                `/api/seats/week-summary?startDate=${encodeURIComponent(StudySpace.getTodayTaipei())}&category=${encodeURIComponent(state.category)}`
            );
            weekGrid.innerHTML = data.days
                .map((d) => {
                    const isActive = d.date === state.date;
                    const busyCls = d.utilization >= 65 ? 'busy' : '';
                    return `
                        <button type="button" class="week-day-card ${isActive ? 'active' : ''}" data-date="${d.date}">
                            <div style="display:flex; justify-content:space-between; align-items:center;">
                                <strong class="mono">${d.date.slice(5)}</strong>
                                <span class="xs muted">${StudySpace.weekdayZh(d.date)}</span>
                            </div>
                            <div class="week-bar"><span class="${busyCls}" style="width:${d.utilization}%"></span></div>
                            <div class="xs muted">預約 ${d.bookingCount} 筆・飽和 ${d.utilization}%</div>
                        </button>
                    `;
                })
                .join('');

            weekGrid.querySelectorAll('.week-day-card').forEach((card) => {
                card.addEventListener('click', () => {
                    state.date = card.getAttribute('data-date');
                    dateInput.value = state.date;
                    loadAvailability();
                    loadWeekSummary();
                });
            });
        } catch (err) {
            weekGrid.innerHTML = `<div class="empty-state">${StudySpace.escapeHtml(err.message)}</div>`;
        }
    }

    function renderSlotGrid() {
        const thead = document.getElementById('slot-thead');
        const tbody = document.getElementById('slot-tbody');

        thead.innerHTML = `
            <tr>
                <th class="slot-seat-col">座位 / 時段</th>
                ${state.hours
                    .map((h) => {
                        const isPeak = h >= 18 && h < 22;
                        return `<th class="${isPeak ? 'peak-head' : ''}">
                            <span class="mono">${StudySpace.pad2(h)}</span>
                            ${isPeak ? '<span class="peak-dot">尖峰</span>' : ''}
                        </th>`;
                    })
                    .join('')}
            </tr>
        `;

        if (state.seats.length === 0) {
            tbody.innerHTML = `<tr><td colspan="${state.hours.length + 1}" class="empty-state">目前分類沒有符合的座位</td></tr>`;
            return;
        }

        tbody.innerHTML = state.seats
            .map((seat) => {
                const isSelectedSeat = seat.id === state.selectedSeatId;
                const cells = seat.slots
                    .map((slot) => {
                        const isChosen =
                            isSelectedSeat &&
                            slot.status === 'available' &&
                            slot.hour >= state.startHour &&
                            slot.hour < state.endHour;
                        const label =
                            slot.status === 'maintenance'
                                ? '維護'
                                : slot.status === 'booked'
                                ? '已約'
                                : isChosen
                                ? '已選'
                                : '';
                        return `<td
                            class="slot-cell ${slot.status} ${isChosen ? 'selected' : ''}"
                            data-seat-id="${seat.id}"
                            data-hour="${slot.hour}"
                            data-status="${slot.status}"
                            title="${StudySpace.escapeHtml(seat.seat_code)} ${StudySpace.pad2(slot.hour)}:00-${StudySpace.pad2(slot.hour + 1)}:00 ${slot.status === 'booked' ? '（已被預約）' : slot.status === 'maintenance' ? '（維護中）' : '（點擊選取）'}"
                        >${label}</td>`;
                    })
                    .join('');

                return `
                    <tr class="slot-row ${isSelectedSeat ? 'selected-seat' : ''}">
                        <td class="slot-seat-col">
                            <div style="display:flex; align-items:center; gap:6px;">
                                <span class="mono" style="font-weight:700; color:var(--wood-primary);">${StudySpace.escapeHtml(seat.seat_code)}</span>
                                <span class="small" style="font-weight:600;">${StudySpace.escapeHtml(seat.name)}</span>
                            </div>
                            <div class="xs muted">${StudySpace.escapeHtml(seat.category_label)}${seat.status === 'maintenance' ? '・維護中' : ''}</div>
                        </td>
                        ${cells}
                    </tr>
                `;
            })
            .join('');

        tbody.querySelectorAll('.slot-cell').forEach((cell) => {
            cell.addEventListener('click', () => {
                const seatId = Number(cell.getAttribute('data-seat-id'));
                const hour = Number(cell.getAttribute('data-hour'));
                const status = cell.getAttribute('data-status');

                if (status === 'maintenance') {
                    StudySpace.toast('此座位目前維護中，暫不開放預約。', 'error');
                    return;
                }
                if (status === 'booked') {
                    StudySpace.toast('此時段已被預約，請選擇其他鼠尾草綠可預約時段。', 'error');
                    return;
                }

                // 若切換座位或第一次點擊，從該小時開始選 1 小時
                if (state.selectedSeatId !== seatId || state.anchorHour === null) {
                    state.selectedSeatId = seatId;
                    state.anchorHour = hour;
                    state.startHour = hour;
                    state.endHour = hour + 1;
                } else {
                    const s = Math.min(state.anchorHour, hour);
                    const e = Math.max(state.anchorHour, hour) + 1;
                    // 檢查區間中是否包含已被預約的時段
                    const seat = state.seats.find((x) => x.id === seatId);
                    const hasBlocked = seat.slots.some(
                        (sl) => sl.hour >= s && sl.hour < e && sl.status !== 'available'
                    );
                    if (hasBlocked) {
                        state.anchorHour = hour;
                        state.startHour = hour;
                        state.endHour = hour + 1;
                        StudySpace.toast('跨越到已預約時段，已為您重設起點。', 'info');
                    } else if (e - s > 8) {
                        StudySpace.toast('單筆預約最長為 8 小時。', 'error');
                        return;
                    } else {
                        state.startHour = s;
                        state.endHour = e;
                        state.anchorHour = null;
                    }
                }

                startSelect.value = String(state.startHour);
                endSelect.value = String(state.endHour);
                renderSlotGrid();
                renderSeatCards();
                updateSelectedSeatBanner();
                refreshEstimate();
            });
        });
    }

    function renderSeatCards() {
        const container = document.getElementById('seat-grid');
        container.innerHTML = state.seats
            .map((seat) => {
                const isSelected = seat.id === state.selectedSeatId;
                const isMaint = seat.status === 'maintenance';
                const offRule = state.rules.find((r) => r.category === seat.category && r.period_type === 'off_peak');
                const peakRule = state.rules.find((r) => r.category === seat.category && r.period_type === 'peak');
                const rateText = offRule && peakRule
                    ? `離 $${offRule.hourly_rate} / 尖 $${peakRule.hourly_rate}`
                    : '';

                return `
                    <button type="button" class="seat-card ${isSelected ? 'selected' : ''} ${isMaint ? 'maintenance' : ''}" data-seat-id="${seat.id}">
                        <div class="seat-card-top">
                            <span class="seat-code">${StudySpace.escapeHtml(seat.seat_code)}</span>
                            <span class="badge ${isMaint ? 'badge-warn' : 'badge-sage'}">${isMaint ? '維護中' : '開放預約'}</span>
                        </div>
                        <div class="seat-name">${StudySpace.escapeHtml(seat.name)}</div>
                        <div class="seat-meta">${StudySpace.escapeHtml(seat.zone_label)}・${seat.capacity} 人・<span class="mono">${rateText}</span></div>
                        <div class="seat-tags">
                            ${(seat.equipment_tags || []).map((t) => `<span class="tag">${StudySpace.escapeHtml(t)}</span>`).join('')}
                        </div>
                    </button>
                `;
            })
            .join('');

        container.querySelectorAll('.seat-card').forEach((card) => {
            card.addEventListener('click', () => {
                state.selectedSeatId = Number(card.getAttribute('data-seat-id'));
                state.anchorHour = null;
                renderSlotGrid();
                renderSeatCards();
                updateSelectedSeatBanner();
                refreshEstimate();
            });
        });
    }

    function updateSelectedSeatBanner() {
        const banner = document.getElementById('selected-seat-banner');
        const seat = getSelectedSeat();
        if (!seat) {
            banner.className = 'alert alert-info small';
            banner.textContent = '請選擇欲預約的座位。';
            confirmBtn.disabled = true;
            return;
        }
        if (seat.status === 'maintenance') {
            banner.className = 'alert alert-warn small';
            banner.innerHTML = `<strong>${StudySpace.escapeHtml(seat.seat_code)} ${StudySpace.escapeHtml(seat.name)}</strong> 目前維護中，前台已自動鎖定不可預約。`;
            confirmBtn.disabled = true;
            return;
        }
        banner.className = 'alert alert-info small';
        banner.innerHTML = `已選取：<strong>${StudySpace.escapeHtml(seat.seat_code)} ${StudySpace.escapeHtml(seat.name)}</strong>（${StudySpace.escapeHtml(seat.category_label)}）<br><span class="xs muted">${StudySpace.escapeHtml(seat.description || seat.zone_label)}</span>`;
        confirmBtn.disabled = false;
    }

    async function refreshEstimate() {
        const seat = getSelectedSeat();
        const durEl = document.getElementById('est-duration');
        const sumEl = document.getElementById('est-summary');
        const chipsEl = document.getElementById('est-chips');
        const totalEl = document.getElementById('est-total');

        if (!seat || state.endHour <= state.startHour) {
            durEl.textContent = '—';
            sumEl.textContent = '結束時間須晚於開始時間';
            chipsEl.innerHTML = '';
            totalEl.textContent = 'NT$ 0';
            return;
        }

        try {
            const data = await StudySpace.api('/api/bookings/estimate', {
                method: 'POST',
                body: JSON.stringify({
                    seatId: seat.id,
                    startHour: state.startHour,
                    endHour: state.endHour,
                    billingType: state.billingType
                })
            });
            const est = data.estimate;
            durEl.textContent = `${est.durationHours} 小時（${StudySpace.pad2(state.startHour)}:00–${StudySpace.pad2(state.endHour)}:00）`;
            sumEl.textContent = est.unitSummary;
            chipsEl.innerHTML = est.hourlyBreakdown
                .map(
                    (b) => `<span class="breakdown-chip ${b.period}">${b.slot.slice(0, 5)} ${b.period === 'peak' ? '尖' : '離'} $${b.rate}</span>`
                )
                .join('');

            if (state.billingType === 'hours_pack') {
                totalEl.textContent = `扣 ${est.hoursDeducted.toFixed(1)}h`;
            } else if (state.billingType === 'monthly_pass') {
                totalEl.textContent = seat.category === 'pod' ? '不適用包廂' : '月票 NT$ 0';
            } else {
                totalEl.textContent = StudySpace.formatCurrency(est.totalAmount);
            }
        } catch (err) {
            sumEl.textContent = err.message;
            chipsEl.innerHTML = '';
            totalEl.textContent = '—';
        }
    }

    // 事件綁定
    dateInput.addEventListener('change', () => {
        if (dateInput.value) {
            state.date = dateInput.value;
            state.anchorHour = null;
            loadAvailability();
            if (state.view === 'week') loadWeekSummary();
        }
    });

    document.querySelectorAll('#category-filters .pill').forEach((btn) => {
        btn.addEventListener('click', () => {
            document.querySelectorAll('#category-filters .pill').forEach((p) => p.classList.remove('active'));
            btn.classList.add('active');
            state.category = btn.getAttribute('data-cat');
            state.anchorHour = null;
            loadAvailability();
            if (state.view === 'week') loadWeekSummary();
        });
    });

    document.getElementById('view-day-btn').addEventListener('click', () => {
        state.view = 'day';
        document.getElementById('view-day-btn').classList.add('active');
        document.getElementById('view-week-btn').classList.remove('active');
        document.getElementById('week-section').style.display = 'none';
    });

    document.getElementById('view-week-btn').addEventListener('click', () => {
        state.view = 'week';
        document.getElementById('view-week-btn').classList.add('active');
        document.getElementById('view-day-btn').classList.remove('active');
        document.getElementById('week-section').style.display = 'block';
        loadWeekSummary();
    });

    startSelect.addEventListener('change', () => {
        state.startHour = Number(startSelect.value);
        if (state.endHour <= state.startHour) {
            state.endHour = Math.min(22, state.startHour + 1);
            endSelect.value = String(state.endHour);
        }
        state.anchorHour = null;
        renderSlotGrid();
        refreshEstimate();
    });

    endSelect.addEventListener('change', () => {
        state.endHour = Number(endSelect.value);
        state.anchorHour = null;
        renderSlotGrid();
        refreshEstimate();
    });

    document.querySelectorAll('.billing-option').forEach((label) => {
        label.addEventListener('click', () => {
            const radio = label.querySelector('input[type="radio"]');
            radio.checked = true;
            state.billingType = radio.value;
            document.querySelectorAll('.billing-option').forEach((el) => el.classList.remove('active'));
            label.classList.add('active');
            refreshEstimate();
        });
    });

    confirmBtn.addEventListener('click', async () => {
        const user = StudySpace.getUser();
        if (!user) {
            StudySpace.toast('請先登入會員後再送出預約。', 'info');
            setTimeout(() => {
                window.location.href = '/login.html';
            }, 500);
            return;
        }
        const seat = getSelectedSeat();
        if (!seat) return;

        confirmBtn.disabled = true;
        confirmBtn.textContent = '送出預約中...';

        try {
            const note = document.getElementById('booking-note').value.trim();
            const res = await StudySpace.api('/api/bookings', {
                method: 'POST',
                body: JSON.stringify({
                    seatId: seat.id,
                    date: state.date,
                    startHour: state.startHour,
                    endHour: state.endHour,
                    billingType: state.billingType,
                    note
                })
            });

            // 同步更新本地時數包餘額顯示
            const updatedUser = {
                ...user,
                remaining_hours: res.remaining_hours,
                monthly_pass_until: res.monthly_pass_until
            };
            StudySpace.setSession(StudySpace.getToken(), updatedUser);
            StudySpace.renderTopbar('booking');

            StudySpace.toast(res.message, 'success');
            document.getElementById('booking-note').value = '';
            state.anchorHour = null;
            await loadAvailability();
            if (state.view === 'week') loadWeekSummary();
        } catch (err) {
            StudySpace.toast(err.message, 'error');
            // 若遇到 409 撞期衝突，立即重新整理網格顯示最新狀態
            if (err.status === 409) {
                await loadAvailability();
            }
        } finally {
            confirmBtn.disabled = false;
            confirmBtn.textContent = '確認預約';
        }
    });

    // 初始化
    populateHourSelects();
    await loadPricing();
    await loadAvailability();
});
