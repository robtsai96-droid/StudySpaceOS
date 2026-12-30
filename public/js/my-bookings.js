/**
 * 我的預約紀錄、取消退款與方案加購邏輯
 */
document.addEventListener('DOMContentLoaded', async () => {
    const user = await StudySpace.refreshUser();
    StudySpace.renderTopbar('my-bookings');

    if (!user) {
        document.getElementById('guest-notice').style.display = 'block';
        return;
    }

    document.getElementById('member-content').style.display = 'block';

    function renderProfileSummary(u, bookings) {
        document.getElementById('my-hours').textContent = `${Number(u.remaining_hours).toFixed(1)}h`;
        const today = StudySpace.getTodayTaipei();
        document.getElementById('my-pass').textContent =
            u.monthly_pass_until && u.monthly_pass_until >= today
                ? `有效至 ${u.monthly_pass_until}`
                : '未開通';
        const activeCount = bookings.filter((b) => ['confirmed', 'checked_in'].includes(b.status)).length;
        document.getElementById('my-active-count').textContent = String(activeCount);
    }

    async function loadBookings() {
        const tbody = document.getElementById('my-bookings-tbody');
        try {
            const data = await StudySpace.api('/api/bookings/my');
            const bookings = data.bookings || [];
            const currentUser = StudySpace.getUser();
            renderProfileSummary(currentUser, bookings);

            if (bookings.length === 0) {
                tbody.innerHTML = `<tr><td colspan="7" class="empty-state">您目前尚未有任何預約紀錄，立即前往預約吧！</td></tr>`;
                return;
            }

            tbody.innerHTML = bookings
                .map((b) => {
                    const st = StudySpace.STATUS_MAP[b.status] || { label: b.status, cls: 'badge-neutral' };
                    const canCancel = ['confirmed'].includes(b.status);
                    const costDisplay =
                        b.billing_type === 'hours_pack'
                            ? `扣 ${Number(b.hours_deducted).toFixed(1)}h`
                            : b.billing_type === 'monthly_pass'
                            ? '月票 NT$ 0'
                            : StudySpace.formatCurrency(b.total_amount);

                    return `
                        <tr>
                            <td class="mono xs">${StudySpace.escapeHtml(b.booking_code)}</td>
                            <td>
                                <strong>${StudySpace.escapeHtml(b.seat_code)}</strong>
                                <span class="small muted">${StudySpace.escapeHtml(b.seat_name)}</span>
                            </td>
                            <td class="mono small">
                                ${b.date_str}<br>
                                <span class="muted">${StudySpace.pad2(b.start_hour)}:00–${StudySpace.pad2(b.end_hour)}:00 (${b.duration_hours}h)</span>
                            </td>
                            <td class="small">
                                ${StudySpace.BILLING_MAP[b.billing_type] || b.billing_type}
                                <div class="xs muted">${StudySpace.escapeHtml(b.unit_summary)}</div>
                            </td>
                            <td class="mono">${costDisplay}</td>
                            <td><span class="badge ${st.cls}">${st.label}</span></td>
                            <td>
                                ${canCancel
                                    ? `<button class="btn btn-warn btn-sm" data-cancel-id="${b.id}" data-code="${StudySpace.escapeHtml(b.booking_code)}">取消預約</button>`
                                    : '<span class="xs muted">—</span>'}
                            </td>
                        </tr>
                    `;
                })
                .join('');

            tbody.querySelectorAll('[data-cancel-id]').forEach((btn) => {
                btn.addEventListener('click', async () => {
                    const id = btn.getAttribute('data-cancel-id');
                    const code = btn.getAttribute('data-code');
                    if (!confirm(`確定要取消預約 ${code} 嗎？若為時數包扣抵，時數將自動退還。`)) return;
                    try {
                        const res = await StudySpace.api(`/api/bookings/${id}/cancel`, { method: 'PATCH' });
                        StudySpace.toast(res.message, 'success');
                        await StudySpace.refreshUser();
                        StudySpace.renderTopbar('my-bookings');
                        await loadBookings();
                    } catch (err) {
                        StudySpace.toast(err.message, 'error');
                    }
                });
            });
        } catch (err) {
            tbody.innerHTML = `<tr><td colspan="7" class="empty-state">${StudySpace.escapeHtml(err.message)}</td></tr>`;
        }
    }

    async function loadPackages() {
        const grid = document.getElementById('package-grid');
        try {
            const data = await StudySpace.api('/api/pricing');
            const activePackages = (data.packages || []).filter((p) => p.is_active);
            grid.innerHTML = activePackages
                .map((p) => {
                    const badge = p.package_type === 'monthly'
                        ? `<span class="badge badge-wood">暢讀月票・${p.duration_days} 天</span>`
                        : `<span class="badge badge-sage">時數包・${p.hours_included} 小時</span>`;
                    return `
                        <div class="package-card">
                            <div>
                                ${badge}
                                <h3 style="margin: 12px 0 6px; font-size: 17px;">${StudySpace.escapeHtml(p.name)}</h3>
                                <p class="xs muted" style="margin: 0;">${StudySpace.escapeHtml(p.description)}</p>
                            </div>
                            <div>
                                <div class="package-price" style="margin-bottom: 12px;">${StudySpace.formatCurrency(p.price)}</div>
                                <button class="btn btn-outline btn-block" data-buy-id="${p.id}" data-buy-name="${StudySpace.escapeHtml(p.name)}">模擬購買開通</button>
                            </div>
                        </div>
                    `;
                })
                .join('');

            grid.querySelectorAll('[data-buy-id]').forEach((btn) => {
                btn.addEventListener('click', async () => {
                    const id = btn.getAttribute('data-buy-id');
                    const name = btn.getAttribute('data-buy-name');
                    if (!confirm(`確認模擬購買「${name}」？（專題展示用途，不會實際扣款）`)) return;
                    try {
                        const res = await StudySpace.api(`/api/pricing/packages/${id}/purchase`, { method: 'POST' });
                        StudySpace.toast(res.message, 'success');
                        await StudySpace.refreshUser();
                        StudySpace.renderTopbar('my-bookings');
                        await loadBookings();
                    } catch (err) {
                        StudySpace.toast(err.message, 'error');
                    }
                });
            });
        } catch (err) {
            grid.innerHTML = `<div class="empty-state">${StudySpace.escapeHtml(err.message)}</div>`;
        }
    }

    await Promise.all([loadBookings(), loadPackages()]);
});
