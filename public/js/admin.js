/**
 * 後台經營管理儀表板邏輯 (KPI、SVG 圖表、簽到管理、報修鎖定、費率設定)
 */
document.addEventListener('DOMContentLoaded', async () => {
    const user = await StudySpace.refreshUser();
    StudySpace.renderTopbar('admin');

    if (!user || user.role !== 'admin') {
        document.getElementById('admin-guard').style.display = 'block';
        return;
    }

    document.getElementById('admin-app').style.display = 'block';

    // Tab 切換
    document.querySelectorAll('.tab-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
            const target = btn.getAttribute('data-tab');
            document.querySelectorAll('.tab-btn').forEach((b) => b.classList.remove('active'));
            document.querySelectorAll('.tab-panel').forEach((p) => p.classList.remove('active'));
            btn.classList.add('active');
            document.getElementById(`panel-${target}`).classList.add('active');
        });
    });

    async function loadDashboard() {
        try {
            const data = await StudySpace.api('/api/admin/dashboard');
            const k = data.kpis;

            document.getElementById('kpi-total-bookings').textContent = String(k.todayTotalBookings);
            document.getElementById('kpi-bookings-sub').textContent = `已報到 ${k.checkedInCount} / 待報到 ${k.confirmedCount} / 未到 ${k.noShowCount}`;

            document.getElementById('kpi-occupancy-rate').textContent = `${k.currentOccupancyRate}%`;
            document.getElementById('kpi-occupancy-sub').textContent = `目前佔用 ${k.occupiedNow}/${k.openSeats} 席・全日飽和 ${k.todaySlotUtilization}%`;

            document.getElementById('kpi-revenue').textContent = StudySpace.formatCurrency(k.todayEstimatedRevenue);
            document.getElementById('kpi-revenue-sub').textContent = `預約 ${StudySpace.formatCurrency(k.todayBookingRevenue)} + 方案 ${StudySpace.formatCurrency(k.todayPackageRevenue)}`;

            document.getElementById('kpi-maintenance').textContent = String(k.pendingMaintenanceCount);
            document.getElementById('kpi-maintenance-sub').textContent = `鎖定維護座位 ${k.maintenanceSeats} / ${k.totalSeats} 席`;

            renderWeeklyChart(data.weeklyTrend || []);
            renderCategoryBars(data.categoryStats || []);
        } catch (err) {
            StudySpace.toast(`載入儀表板失敗：${err.message}`, 'error');
        }
    }

    function renderWeeklyChart(trend) {
        const box = document.getElementById('weekly-chart');
        if (!trend.length) {
            box.innerHTML = '<div class="empty-state">尚無資料</div>';
            return;
        }
        const width = 620;
        const height = 220;
        const padLeft = 48;
        const padRight = 18;
        const padTop = 22;
        const padBottom = 38;
        const innerW = width - padLeft - padRight;
        const innerH = height - padTop - padBottom;
        const maxRev = Math.max(500, ...trend.map((d) => d.revenue));
        const barW = Math.min(44, innerW / trend.length - 16);

        const bars = trend
            .map((d, i) => {
                const slotW = innerW / trend.length;
                const cx = padLeft + slotW * i + slotW / 2;
                const h = Math.round((d.revenue / maxRev) * innerH);
                const x = cx - barW / 2;
                const y = padTop + (innerH - h);
                return `
                    <g>
                        <rect x="${x}" y="${y}" width="${barW}" height="${Math.max(h, 2)}" rx="4" fill="#8C6A4A" opacity="${d.revenue > 0 ? 0.92 : 0.2}" />
                        <text x="${cx}" y="${y - 6}" text-anchor="middle" font-size="11" fill="#705339" font-family="JetBrains Mono, monospace">$${d.revenue}</text>
                        <text x="${cx}" y="${height - 16}" text-anchor="middle" font-size="11" fill="#78736E">${d.label}</text>
                        <text x="${cx}" y="${height - 3}" text-anchor="middle" font-size="10" fill="#9D9790">${d.bookings}筆</text>
                    </g>
                `;
            })
            .join('');

        const gridLines = [0, 0.5, 1]
            .map((ratio) => {
                const y = padTop + innerH * (1 - ratio);
                const val = Math.round(maxRev * ratio);
                return `
                    <line x1="${padLeft}" y1="${y}" x2="${width - padRight}" y2="${y}" stroke="#E5E0D8" stroke-dasharray="3,3" />
                    <text x="${padLeft - 8}" y="${y + 4}" text-anchor="end" font-size="10" fill="#9D9790" font-family="JetBrains Mono, monospace">${val}</text>
                `;
            })
            .join('');

        box.innerHTML = `
            <svg viewBox="0 0 ${width} ${height}" width="100%" style="display:block; max-height:240px;">
                ${gridLines}
                ${bars}
            </svg>
        `;
    }

    function renderCategoryBars(stats) {
        const box = document.getElementById('category-bars');
        const maxHours = Math.max(1, ...stats.map((s) => s.hours));
        box.innerHTML = stats
            .map((s) => {
                const pct = Math.round((s.hours / maxHours) * 100);
                return `
                    <div class="h-bar-row">
                        <span>${StudySpace.CATEGORY_MAP[s.category] || s.category}</span>
                        <div class="h-bar-track"><div class="h-bar-fill" style="width:${pct}%"></div></div>
                        <span class="mono small muted" style="text-align:right;">${s.hours.toFixed(1)}h</span>
                    </div>
                `;
            })
            .join('');
    }

    async function loadSeatsStripAndSelect() {
        const strip = document.getElementById('admin-seat-strip');
        const select = document.getElementById('maint-seat');
        try {
            const data = await StudySpace.api('/api/seats');
            const seats = data.seats || [];

            select.innerHTML = `<option value="">全區公共設施（不鎖定特定座位）</option>` +
                seats.map((s) => `<option value="${s.id}">${StudySpace.escapeHtml(s.seat_code)} — ${StudySpace.escapeHtml(s.name)}</option>`).join('');

            strip.innerHTML = seats
                .map((s) => {
                    const isMaint = s.status === 'maintenance';
                    return `
                        <div class="seat-card ${isMaint ? 'maintenance' : ''}" style="cursor:default;">
                            <div class="seat-card-top">
                                <span class="seat-code">${StudySpace.escapeHtml(s.seat_code)}</span>
                                <span class="badge ${isMaint ? 'badge-warn' : 'badge-sage'}">${isMaint ? '維護中' : '開放中'}</span>
                            </div>
                            <div class="seat-name">${StudySpace.escapeHtml(s.name)}</div>
                            <div class="xs muted">${StudySpace.escapeHtml(s.category_label)}・未結報修 ${s.open_issue_count || 0}</div>
                            <button
                                class="btn ${isMaint ? 'btn-sage' : 'btn-warn'} btn-sm"
                                data-toggle-seat="${s.id}"
                                data-next-status="${isMaint ? 'available' : 'maintenance'}"
                                type="button"
                            >${isMaint ? '恢復開放預約' : '鎖定為維護中'}</button>
                        </div>
                    `;
                })
                .join('');

            strip.querySelectorAll('[data-toggle-seat]').forEach((btn) => {
                btn.addEventListener('click', async () => {
                    const id = btn.getAttribute('data-toggle-seat');
                    const nextStatus = btn.getAttribute('data-next-status');
                    try {
                        const res = await StudySpace.api(`/api/seats/${id}/status`, {
                            method: 'PATCH',
                            body: JSON.stringify({ status: nextStatus })
                        });
                        StudySpace.toast(res.message, 'success');
                        await Promise.all([loadSeatsStripAndSelect(), loadDashboard()]);
                    } catch (err) {
                        StudySpace.toast(err.message, 'error');
                    }
                });
            });
        } catch (err) {
            strip.innerHTML = `<div class="empty-state">${StudySpace.escapeHtml(err.message)}</div>`;
        }
    }

    async function loadAdminBookings() {
        const tbody = document.getElementById('admin-bookings-tbody');
        const search = document.getElementById('admin-bkg-search').value.trim();
        const date = document.getElementById('admin-bkg-date').value;
        const status = document.getElementById('admin-bkg-status').value;

        const params = new URLSearchParams();
        if (search) params.set('search', search);
        if (date) params.set('date', date);
        if (status) params.set('status', status);

        try {
            const data = await StudySpace.api(`/api/bookings?${params.toString()}`);
            const bookings = data.bookings || [];
            if (!bookings.length) {
                tbody.innerHTML = `<tr><td colspan="7" class="empty-state">查無符合條件的預約紀錄。</td></tr>`;
                return;
            }

            tbody.innerHTML = bookings
                .map((b) => {
                    const st = StudySpace.STATUS_MAP[b.status] || { label: b.status, cls: 'badge-neutral' };
                    const amountText = b.billing_type === 'hours_pack'
                        ? `時數包 ${Number(b.hours_deducted).toFixed(1)}h`
                        : b.billing_type === 'monthly_pass'
                        ? '月票 NT$ 0'
                        : StudySpace.formatCurrency(b.total_amount);

                    let actions = '';
                    if (b.status === 'confirmed') {
                        actions = `
                            <button class="btn btn-sage btn-sm" data-bkg-id="${b.id}" data-bkg-status="checked_in">報到</button>
                            <button class="btn btn-warn btn-sm" data-bkg-id="${b.id}" data-bkg-status="no_show">逾期</button>
                            <button class="btn btn-outline btn-sm" data-bkg-id="${b.id}" data-bkg-status="cancelled">取消</button>
                        `;
                    } else if (b.status === 'checked_in') {
                        actions = `<button class="btn btn-outline btn-sm" data-bkg-id="${b.id}" data-bkg-status="completed">完成離座</button>`;
                    } else {
                        actions = `<span class="xs muted">—</span>`;
                    }

                    return `
                        <tr>
                            <td class="mono xs">${StudySpace.escapeHtml(b.booking_code)}</td>
                            <td>
                                <strong>${StudySpace.escapeHtml(b.member_name)}</strong>
                                <div class="xs muted">${StudySpace.escapeHtml(b.member_email)}</div>
                            </td>
                            <td>
                                <span class="mono" style="font-weight:600;">${StudySpace.escapeHtml(b.seat_code)}</span>
                                <div class="xs muted">${StudySpace.escapeHtml(b.seat_name)}</div>
                            </td>
                            <td class="mono small">
                                ${b.date_str}<br>
                                <span class="muted">${StudySpace.pad2(b.start_hour)}:00–${StudySpace.pad2(b.end_hour)}:00</span>
                            </td>
                            <td class="mono small">${amountText}</td>
                            <td><span class="badge ${st.cls}">${st.label}</span></td>
                            <td style="white-space: nowrap;">${actions}</td>
                        </tr>
                    `;
                })
                .join('');

            tbody.querySelectorAll('[data-bkg-id]').forEach((btn) => {
                btn.addEventListener('click', async () => {
                    const id = btn.getAttribute('data-bkg-id');
                    const nextStatus = btn.getAttribute('data-bkg-status');
                    try {
                        const res = await StudySpace.api(`/api/bookings/${id}/status`, {
                            method: 'PATCH',
                            body: JSON.stringify({ status: nextStatus })
                        });
                        StudySpace.toast(res.message, 'success');
                        await Promise.all([loadAdminBookings(), loadDashboard()]);
                    } catch (err) {
                        StudySpace.toast(err.message, 'error');
                    }
                });
            });
        } catch (err) {
            tbody.innerHTML = `<tr><td colspan="7" class="empty-state">${StudySpace.escapeHtml(err.message)}</td></tr>`;
        }
    }

    async function loadMaintenance() {
        const tbody = document.getElementById('maint-tbody');
        const filterStatus = document.getElementById('maint-filter').value;
        try {
            const data = await StudySpace.api(`/api/maintenance?status=${encodeURIComponent(filterStatus)}`);
            const logs = data.logs || [];
            if (!logs.length) {
                tbody.innerHTML = `<tr><td colspan="5" class="empty-state">目前沒有報修或清潔紀錄。</td></tr>`;
                return;
            }

            tbody.innerHTML = logs
                .map((m) => {
                    const st = StudySpace.MAINT_STATUS_MAP[m.status] || { label: m.status, cls: 'badge-neutral' };
                    const sev = StudySpace.SEVERITY_MAP[m.severity] || { label: m.severity, cls: 'badge-neutral' };
                    const seatLabel = m.seat_code ? `${m.seat_code} ${m.seat_name}` : '全區公共設施';

                    let actions = '';
                    if (m.status === 'pending') {
                        actions = `
                            <button class="btn btn-outline btn-sm" data-m-id="${m.id}" data-m-status="in_progress">處理中</button>
                            <button class="btn btn-sage btn-sm" data-m-id="${m.id}" data-m-status="resolved">結案</button>
                        `;
                    } else if (m.status === 'in_progress') {
                        actions = `<button class="btn btn-sage btn-sm" data-m-id="${m.id}" data-m-status="resolved">結案並解鎖</button>`;
                    } else {
                        actions = `<span class="xs muted">已完成</span>`;
                    }

                    return `
                        <tr>
                            <td>
                                <strong>${StudySpace.escapeHtml(seatLabel)}</strong>
                                <div class="xs muted">${StudySpace.escapeHtml(m.equipment_label)}${m.lock_seat ? '・已鎖定座位' : ''}</div>
                            </td>
                            <td>
                                <strong>${StudySpace.escapeHtml(m.title)}</strong>
                                <div class="xs muted">${StudySpace.escapeHtml(m.description || '')}</div>
                                ${m.scheduled_date_str ? `<div class="xs muted mono">排程：${m.scheduled_date_str}</div>` : ''}
                            </td>
                            <td><span class="badge ${sev.cls}">${sev.label}</span></td>
                            <td><span class="badge ${st.cls}">${st.label}</span></td>
                            <td style="white-space: nowrap;">${actions}</td>
                        </tr>
                    `;
                })
                .join('');

            tbody.querySelectorAll('[data-m-id]').forEach((btn) => {
                btn.addEventListener('click', async () => {
                    const id = btn.getAttribute('data-m-id');
                    const status = btn.getAttribute('data-m-status');
                    try {
                        const res = await StudySpace.api(`/api/maintenance/${id}`, {
                            method: 'PATCH',
                            body: JSON.stringify({ status })
                        });
                        StudySpace.toast(res.message, 'success');
                        await Promise.all([loadMaintenance(), loadSeatsStripAndSelect(), loadDashboard()]);
                    } catch (err) {
                        StudySpace.toast(err.message, 'error');
                    }
                });
            });
        } catch (err) {
            tbody.innerHTML = `<tr><td colspan="5" class="empty-state">${StudySpace.escapeHtml(err.message)}</td></tr>`;
        }
    }

    async function loadPricingEditor() {
        const rulesTbody = document.getElementById('rules-tbody');
        const pkgTbody = document.getElementById('packages-tbody');
        try {
            const data = await StudySpace.api('/api/pricing');
            rulesTbody.innerHTML = (data.rules || [])
                .map((r) => `
                    <tr>
                        <td><strong>${StudySpace.escapeHtml(r.category_label)}</strong></td>
                        <td><span class="badge ${r.period_type === 'peak' ? 'badge-warn' : 'badge-sage'}">${r.period_type === 'peak' ? '尖峰' : '離峰'}</span></td>
                        <td class="mono small">${StudySpace.pad2(r.start_hour)}:00 – ${StudySpace.pad2(r.end_hour)}:00</td>
                        <td>
                            <input class="input mono" type="number" min="0" max="10000" style="width: 120px;" data-rule-rate="${r.id}" value="${r.hourly_rate}">
                        </td>
                        <td>
                            <button class="btn btn-primary btn-sm" data-save-rule="${r.id}" type="button">儲存單價</button>
                        </td>
                    </tr>
                `)
                .join('');

            rulesTbody.querySelectorAll('[data-save-rule]').forEach((btn) => {
                btn.addEventListener('click', async () => {
                    const id = btn.getAttribute('data-save-rule');
                    const input = rulesTbody.querySelector(`[data-rule-rate="${id}"]`);
                    try {
                        const res = await StudySpace.api(`/api/pricing/rules/${id}`, {
                            method: 'PUT',
                            body: JSON.stringify({ hourly_rate: Number(input.value) })
                        });
                        StudySpace.toast(res.message, 'success');
                    } catch (err) {
                        StudySpace.toast(err.message, 'error');
                    }
                });
            });

            pkgTbody.innerHTML = (data.packages || [])
                .map((p) => `
                    <tr>
                        <td>
                            <input class="input" type="text" data-pkg-name="${p.id}" value="${StudySpace.escapeHtml(p.name)}" style="min-width: 150px;">
                        </td>
                        <td><span class="tag">${p.package_type === 'monthly' ? '月票' : '時數包'}</span></td>
                        <td class="mono small">
                            ${p.package_type === 'monthly'
                                ? `<input class="input mono" type="number" data-pkg-days="${p.id}" value="${p.duration_days || 30}" style="width: 90px;"> 天`
                                : `<input class="input mono" type="number" step="0.5" data-pkg-hours="${p.id}" value="${p.hours_included}" style="width: 90px;"> 小時`
                            }
                        </td>
                        <td>
                            <input class="input mono" type="number" min="0" data-pkg-price="${p.id}" value="${p.price}" style="width: 110px;">
                        </td>
                        <td>
                            <label class="small" style="display:flex; align-items:center; gap:6px; cursor:pointer;">
                                <input type="checkbox" data-pkg-active="${p.id}" ${p.is_active ? 'checked' : ''}> 上架中
                            </label>
                        </td>
                        <td>
                            <button class="btn btn-primary btn-sm" data-save-pkg="${p.id}" data-pkg-type="${p.package_type}" data-pkg-desc="${StudySpace.escapeHtml(p.description)}" type="button">儲存</button>
                        </td>
                    </tr>
                `)
                .join('');

            pkgTbody.querySelectorAll('[data-save-pkg]').forEach((btn) => {
                btn.addEventListener('click', async () => {
                    const id = btn.getAttribute('data-save-pkg');
                    const pkgType = btn.getAttribute('data-pkg-type');
                    const body = {
                        name: pkgTbody.querySelector(`[data-pkg-name="${id}"]`).value.trim(),
                        price: Number(pkgTbody.querySelector(`[data-pkg-price="${id}"]`).value),
                        hours_included: pkgType === 'hours' ? Number(pkgTbody.querySelector(`[data-pkg-hours="${id}"]`).value) : 0,
                        duration_days: pkgType === 'monthly' ? Number(pkgTbody.querySelector(`[data-pkg-days="${id}"]`).value) : null,
                        description: btn.getAttribute('data-pkg-desc') || '',
                        is_active: pkgTbody.querySelector(`[data-pkg-active="${id}"]`).checked
                    };
                    try {
                        const res = await StudySpace.api(`/api/pricing/packages/${id}`, {
                            method: 'PUT',
                            body: JSON.stringify(body)
                        });
                        StudySpace.toast(res.message, 'success');
                    } catch (err) {
                        StudySpace.toast(err.message, 'error');
                    }
                });
            });
        } catch (err) {
            rulesTbody.innerHTML = `<tr><td colspan="5" class="empty-state">${StudySpace.escapeHtml(err.message)}</td></tr>`;
        }
    }

    // 表單與篩選事件
    document.getElementById('maint-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        try {
            const payload = {
                seat_id: document.getElementById('maint-seat').value || null,
                equipment_type: document.getElementById('maint-equip').value,
                severity: document.getElementById('maint-severity').value,
                title: document.getElementById('maint-title').value.trim(),
                scheduled_date: document.getElementById('maint-date').value || null,
                description: document.getElementById('maint-desc').value.trim(),
                lock_seat: document.getElementById('maint-lock').checked
            };
            const res = await StudySpace.api('/api/maintenance', {
                method: 'POST',
                body: JSON.stringify(payload)
            });
            StudySpace.toast(res.message, 'success');
            e.target.reset();
            await Promise.all([loadMaintenance(), loadSeatsStripAndSelect(), loadDashboard()]);
        } catch (err) {
            StudySpace.toast(err.message, 'error');
        }
    });

    document.getElementById('maint-filter').addEventListener('change', loadMaintenance);
    document.getElementById('admin-bkg-query').addEventListener('click', loadAdminBookings);
    document.getElementById('admin-bkg-status').addEventListener('change', loadAdminBookings);
    document.getElementById('admin-bkg-clear').addEventListener('click', () => {
        document.getElementById('admin-bkg-search').value = '';
        document.getElementById('admin-bkg-date').value = '';
        document.getElementById('admin-bkg-status').value = 'all';
        loadAdminBookings();
    });
    document.getElementById('admin-refresh-btn').addEventListener('click', () => {
        Promise.all([loadDashboard(), loadSeatsStripAndSelect(), loadAdminBookings(), loadMaintenance(), loadPricingEditor()])
            .then(() => StudySpace.toast('已更新最新營運數據。', 'info'));
    });

    // 初始載入
    await Promise.all([
        loadDashboard(),
        loadSeatsStripAndSelect(),
        loadAdminBookings(),
        loadMaintenance(),
        loadPricingEditor()
    ]);
});
