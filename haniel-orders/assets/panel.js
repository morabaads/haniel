/* Haniel Orders – پنل سبک سفارشات. بدون وابستگی؛ ساخت تصویر کاملاً در مرورگر. */
(function () {
	'use strict';

	var C = window.HNL || {};
	var STATUSES = C.statuses || {};
	var $ = function (id) { return document.getElementById(id); };

	var S = { status: 'all', page: 1, pages: 1, total: 0, search: '', orders: [], sel: new Set(), counts: {} };
	var listCtrl = null;

	/* ---------------- ابزارها ---------------- */

	var FA = '۰۱۲۳۴۵۶۷۸۹';
	function fa(v) { return String(v == null ? '' : v).replace(/[0-9]/g, function (d) { return FA[d]; }); }
	function esc(v) {
		return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) {
			return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
		});
	}
	function mkFmt(o) {
		try { return new Intl.DateTimeFormat('fa-IR', Object.assign({ timeZone: C.tz || undefined }, o)); }
		catch (e) { return new Intl.DateTimeFormat('fa-IR', o); }
	}
	var dFmt = mkFmt({ year: 'numeric', month: '2-digit', day: '2-digit' });
	var tFmt = mkFmt({ hour: '2-digit', minute: '2-digit', hour12: false });
	function fdate(ts) {
		if (!ts) return '';
		var d = new Date(ts * 1000);
		return dFmt.format(d) + ' - ' + tFmt.format(d);
	}
	// جلوگیری از جابه‌جا شدن ارقام و خط تیره در متن راست‌به‌چپ (تلفن، کد پستی)
	function ltr(v) { return v ? '\u2066' + fa(v) + '\u2069' : ''; }
	function slabel(s) { return STATUSES[s] || s; }

	var toastT;
	function toast(msg) {
		var t = $('toast');
		t.textContent = msg;
		t.classList.add('on');
		clearTimeout(toastT);
		toastT = setTimeout(function () { t.classList.remove('on'); }, 2600);
	}

	function api(path, opt) {
		opt = opt || {};
		var url = C.rest + path;
		if (opt.params) {
			var qs = new URLSearchParams(opt.params).toString();
			if (qs) url += (url.indexOf('?') > -1 ? '&' : '?') + qs;
		}
		var headers = { 'X-WP-Nonce': C.nonce };
		if (opt.body) headers['Content-Type'] = 'application/json';
		return fetch(url, {
			method: opt.method || 'GET',
			credentials: 'same-origin',
			headers: headers,
			body: opt.body ? JSON.stringify(opt.body) : undefined,
			signal: opt.signal
		}).then(function (r) {
			return r.json().catch(function () { return null; }).then(function (data) {
				if (!r.ok) {
					var msg = (data && data.message) || ('خطا ' + r.status);
					if (r.status === 401 || r.status === 403) msg = 'نشست منقضی شده؛ صفحه را تازه کنید.';
					throw new Error(msg);
				}
				return data;
			});
		});
	}

	/* ---------------- تب‌ها و شمارنده‌ها ---------------- */

	function renderTabs() {
		var html = '<button type="button" class="tab' + (S.status === 'all' ? ' on' : '') + '" data-s="all">همه' +
			(S.counts.all != null ? '<i>' + fa(S.counts.all) + '</i>' : '') + '</button>';
		Object.keys(STATUSES).forEach(function (k) {
			var n = S.counts[k];
			if (n === 0 && S.status !== k && k !== 'processing') return; // تب‌های خالی پنهان
			html += '<button type="button" class="tab' + (S.status === k ? ' on' : '') + '" data-s="' + esc(k) + '">' +
				esc(STATUSES[k]) + (n != null ? '<i>' + fa(n) + '</i>' : '') + '</button>';
		});
		$('tabs').innerHTML = html;
	}

	function loadCounts() {
		return api('counts').then(function (c) { S.counts = c || {}; renderTabs(); }).catch(function () {});
	}

	/* ---------------- لیست سفارش‌ها ---------------- */

	function statusOptions(cur) {
		return Object.keys(STATUSES).map(function (k) {
			return '<option value="' + esc(k) + '"' + (k === cur ? ' selected' : '') + '>' + esc(STATUSES[k]) + '</option>';
		}).join('');
	}

	var ICON = {
		img: '<svg viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="2"/><path d="M21 17l-5-5-8 8"/></svg>',
		edit: '<svg viewBox="0 0 24 24"><path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/></svg>',
		next: '<svg viewBox="0 0 24 24"><path d="M15 6l-6 6 6 6"/></svg>',
		prev: '<svg viewBox="0 0 24 24"><path d="M9 6l6 6-6 6"/></svg>',
		box: '<svg viewBox="0 0 24 24"><path d="M21 8l-9-5-9 5 9 5 9-5zM3 8v8l9 5 9-5V8M12 13v8"/></svg>'
	};

	function rowHtml(o) {
		var sel = S.sel.has(o.id);
		return '<div class="row' + (sel ? ' sel' : '') + '" data-id="' + o.id + '">' +
			'<label class="chk"><input type="checkbox" class="pick" aria-label="انتخاب"' + (sel ? ' checked' : '') + '><span></span></label>' +
			'<div class="cell c-num"><b>#' + esc(fa(o.number)) + '</b><small>' + esc(fdate(o.date)) + '</small></div>' +
			'<div class="cell c-cus"><b>' + esc(o.name || 'بدون نام') + '</b><small>' +
				(o.phone ? '<a href="tel:' + esc(o.phone) + '" dir="ltr">' + esc(fa(o.phone)) + '</a>' : '—') +
				(o.city ? '<span class="cty"> · ' + esc(o.city) + '</span>' : '') + '</small></div>' +
			'<div class="cell c-city">' + esc(o.city || '—') + '</div>' +
			'<div class="cell c-tot"><b>' + esc(fa(o.total)) + '</b><small>' + fa(o.items) + ' کالا</small></div>' +
			'<div class="cell c-st"><div class="stw s-' + esc(o.status) + '"><select class="st" aria-label="وضعیت">' + statusOptions(o.status) + '</select></div></div>' +
			'<div class="cell c-act">' +
				'<button type="button" class="ic img" title="خروجی تصویر" aria-label="خروجی تصویر">' + ICON.img + '</button>' +
				'<a class="ic edit" href="' + esc(o.edit) + '" target="_blank" rel="noopener" title="مشاهده در پیشخوان" aria-label="مشاهده در پیشخوان">' + ICON.edit + '</a>' +
			'</div>' +
		'</div>';
	}

	function renderList() {
		var list = $('list');
		if (!S.orders.length) {
			list.innerHTML = '<div class="empty">' + ICON.box + '<div>' + (S.search ? 'سفارشی با این مشخصات پیدا نشد' : 'سفارشی در این بخش نیست') + '</div></div>';
		} else {
			list.innerHTML = S.orders.map(rowHtml).join('');
		}
		$('summary').textContent = S.total ? fa(S.total) + ' سفارش' : '';
		var p = '';
		if (S.pages > 1) {
			p = '<button type="button" class="btn" data-p="' + (S.page - 1) + '"' + (S.page <= 1 ? ' disabled' : '') + ' aria-label="قبلی">' + ICON.prev + '</button>' +
				'<span class="pg">صفحه ' + fa(S.page) + ' از ' + fa(S.pages) + '</span>' +
				'<button type="button" class="btn" data-p="' + (S.page + 1) + '"' + (S.page >= S.pages ? ' disabled' : '') + ' aria-label="بعدی">' + ICON.next + '</button>';
		}
		$('pager').innerHTML = p;
		syncSel();
	}

	function load() {
		if (listCtrl) listCtrl.abort();
		listCtrl = new AbortController();
		$('refresh').classList.add('spin');
		if (!S.orders.length) $('list').innerHTML = new Array(6).join('<div class="skel"></div>');
		var params = { page: S.page };
		if (S.status !== 'all') params.status = S.status;
		if (S.search) params.search = S.search;
		return api('orders', { params: params, signal: listCtrl.signal }).then(function (d) {
			S.orders = d.orders || [];
			S.total = d.total || 0;
			S.pages = d.pages || 1;
			S.sel.clear();
			renderList();
			window.scrollTo({ top: 0 });
		}).catch(function (e) {
			if (e.name === 'AbortError') return;
			$('list').innerHTML = '<div class="empty">' + esc(e.message) + '</div>';
		}).finally(function () { $('refresh').classList.remove('spin'); });
	}

	/* ---------------- انتخاب ---------------- */

	function syncSel() {
		var n = S.sel.size;
		var all = $('all');
		all.checked = n > 0 && n === S.orders.length;
		all.indeterminate = n > 0 && n < S.orders.length;
		$('bulk').hidden = n === 0;
		$('cnt').textContent = fa(n) + ' سفارش انتخاب شده';
	}

	function setSel(id, on) {
		if (on) S.sel.add(id); else S.sel.delete(id);
		var row = document.querySelector('.row[data-id="' + id + '"]');
		if (row) {
			row.classList.toggle('sel', on);
			row.querySelector('.pick').checked = on;
		}
	}

	/* ---------------- تغییر وضعیت ---------------- */

	function changeStatus(ids, status) {
		return api('status', { method: 'POST', body: { ids: ids, status: status } }).then(function (d) {
			var up = d.updated || [];
			var map = {};
			up.forEach(function (o) { map[o.id] = o; });
			S.orders = S.orders.map(function (o) { return map[o.id] || o; });
			if (S.status !== 'all') {
				S.orders = S.orders.filter(function (o) { return o.status === S.status; });
				S.total -= up.filter(function (o) { return o.status !== S.status; }).length;
			}
			S.sel.clear();
			renderList();
			loadCounts();
			var msg = up.length === 1
				? 'سفارش #' + fa(up[0].number) + ' → ' + slabel(status)
				: fa(up.length) + ' سفارش → ' + slabel(status);
			if (d.failed && d.failed.length) msg += ' (' + fa(d.failed.length) + ' ناموفق)';
			toast(msg);
		});
	}

	/* ================= ساخت تصویر (Canvas) ================= */

	var W = 1080, P = 72;
	var FAMILY = 'HanielFont,Vazirmatn,Vazir,Tahoma,sans-serif';
	var ACC = (C.store && C.store.accent) || '#18181b';
	var INK = '#18181b', TX2 = '#52525b', MU = '#a1a1aa', LN = '#e4e4e7', LN2 = '#f0f0f2';
	var DOT = { pending: '#f59e0b', processing: '#3b82f6', 'on-hold': '#eab308', completed: '#10b981', cancelled: '#a1a1aa', refunded: '#8b5cf6', failed: '#ef4444' };

	function font(size, weight) { return (weight || 400) + ' ' + size + 'px ' + FAMILY; }

	function rrect(ctx, x, y, w, h, r) {
		ctx.beginPath();
		ctx.moveTo(x + r, y);
		ctx.arcTo(x + w, y, x + w, y + h, r);
		ctx.arcTo(x + w, y + h, x, y + h, r);
		ctx.arcTo(x, y + h, x, y, r);
		ctx.arcTo(x, y, x + w, y, r);
		ctx.closePath();
	}

	function wrap(ctx, str, maxW) {
		var out = [];
		String(str || '').split(/\n+/).forEach(function (para) {
			var words = para.split(/\s+/).filter(Boolean);
			var line = '';
			words.forEach(function (w) {
				var test = line ? line + ' ' + w : w;
				if (ctx.measureText(test).width <= maxW || !line) {
					line = test;
				} else {
					out.push(line);
					line = w;
				}
				// کلمهٔ خیلی بلند: شکستن کاراکتری
				while (ctx.measureText(line).width > maxW && line.length > 1) {
					var cut = line.length - 1;
					while (cut > 1 && ctx.measureText(line.slice(0, cut)).width > maxW) cut--;
					out.push(line.slice(0, cut));
					line = line.slice(cut);
				}
			});
			if (line) out.push(line);
		});
		return out.length ? out : [''];
	}

	/**
	 * چیدمان فاکتورگونهٔ یک سفارش. با draw=false فقط ارتفاع محاسبه می‌شود.
	 */
	function layout(ctx, o, draw) {
		var R = W - P, IW = W - 2 * P;
		var y = 0;
		ctx.direction = 'rtl';
		ctx.textBaseline = 'middle';

		function txt(s, x, yy, size, weight, color, align) {
			if (!draw || !s) return;
			ctx.font = font(size, weight);
			ctx.fillStyle = color || INK;
			ctx.textAlign = align || 'right';
			ctx.fillText(s, x, yy);
		}
		function fit(s, x, yy, size, weight, color, align, maxW) {
			ctx.font = font(size, weight);
			while (size > 14 && ctx.measureText(s).width > maxW) { size--; ctx.font = font(size, weight); }
			txt(s, x, yy, size, weight, color, align);
		}
		function hline(yy, color, x, w) {
			if (!draw) return;
			ctx.fillStyle = color || LN;
			ctx.fillRect(x == null ? P : x, yy, w == null ? IW : w, 1.5);
		}
		// پاراگراف چندخطی؛ y پایان را برمی‌گرداند
		function para(s, x, yy, maxW, size, weight, color, lh, align) {
			if (!s) return yy;
			ctx.font = font(size, weight);
			wrap(ctx, s, maxW).forEach(function (l) {
				txt(l, x, yy + lh / 2, size, weight, color, align);
				yy += lh;
			});
			return yy;
		}
		function label(s, x, yy) { txt(s, x, yy + 14, 21, 500, MU); return yy + 44; }

		/* --- سربرگ --- */
		if (draw) { ctx.fillStyle = ACC; ctx.fillRect(0, 0, W, 8); }
		y = 76;
		var store = (C.store && C.store.name) || '';
		ctx.font = font(40, 800);
		var numStr = '#' + fa(o.number);
		var numW = ctx.measureText(numStr).width;
		fit(store, R, y + 22, 40, 800, INK, 'right', IW - numW - 80);
		txt(numStr, P, y + 22, 40, 800, INK, 'left');
		txt(fdate(o.date), R, y + 82, 24, 400, TX2, 'right');
		// وضعیت: نقطهٔ رنگی + عنوان
		var sl = slabel(o.status);
		ctx.font = font(24, 500);
		var sw = ctx.measureText(sl).width;
		txt(sl, P, y + 82, 24, 500, TX2, 'left');
		if (draw) {
			ctx.fillStyle = DOT[o.status] || MU;
			ctx.beginPath(); ctx.arc(P + sw + 18, y + 82, 7, 0, Math.PI * 2); ctx.fill();
		}
		y += 136;
		hline(y);
		y += 44;

		/* --- مشتری | ارسال به (دو ستون) --- */
		var CW = (IW - 72) / 2, xr = R, xl = P + CW;
		var yr = label('مشتری', xr, y);
		yr = para(o.name || '—', xr, yr, CW, 30, 700, INK, 46);
		yr = para(ltr(o.phone), xr, yr, CW, 26, 400, TX2, 42);
		if (o.receiver || o.rphone) {
			yr += 18;
			yr = label('گیرنده', xr, yr);
			yr = para(o.receiver, xr, yr, CW, 28, 600, INK, 44);
			yr = para(ltr(o.rphone), xr, yr, CW, 26, 400, TX2, 42);
		}
		var a = o.address || {};
		var yl = label('ارسال به', xl, y);
		yl = para([a.state, a.city].filter(Boolean).join('، ') || '—', xl, yl, CW, 28, 700, INK, 46);
		yl = para(a.line, xl, yl, CW, 25, 400, TX2, 40);
		if (a.postcode) yl = para('کد پستی  ' + ltr(a.postcode), xl, yl + 4, CW, 24, 400, TX2, 40);
		if (o.shipping) yl = para('روش ارسال  ' + o.shipping, xl, yl, CW, 24, 400, TX2, 40);
		if (draw) { ctx.fillStyle = LN2; ctx.fillRect(P + CW + 35, y + 4, 1.5, Math.max(yr, yl) - y - 8); }
		y = Math.max(yr, yl) + 44;

		/* --- اقلام --- */
		var cTot = [P, 190], cPrice = [P + 190, 190], cQty = [P + 380, 100];
		var nameR = R - 56, nameW = nameR - (P + 480) - 20;
		hline(y);
		y += 6;
		var hy = y + 30;
		txt('#', R - 14, hy, 21, 500, MU, 'center');
		txt('شرح کالا', nameR, hy, 21, 500, MU, 'right');
		txt('تعداد', cQty[0] + cQty[1] / 2, hy, 21, 500, MU, 'center');
		txt('قیمت واحد', cPrice[0] + cPrice[1] / 2, hy, 21, 500, MU, 'center');
		txt('مبلغ', cTot[0] + cTot[1] / 2, hy, 21, 500, MU, 'center');
		y += 60;
		hline(y);

		var items = o.items || [];
		items.forEach(function (it, i) {
			ctx.font = font(27, 600);
			var nl = wrap(ctx, it.name, nameW);
			ctx.font = font(22, 400);
			var ml = [];
			(it.meta || []).forEach(function (m) { ml = ml.concat(wrap(ctx, m, nameW)); });
			if (it.sku) ml.push('کد کالا: ' + it.sku);
			var rh = Math.max(92, 52 + nl.length * 40 + ml.length * 33);
			var ty = y + 26 + 20;
			nl.forEach(function (l) { txt(l, nameR, ty, 27, 600, INK); ty += 40; });
			ml.forEach(function (l) { txt(l, nameR, ty - 2, 22, 400, MU); ty += 33; });
			var cy = y + 26 + 20;
			txt(fa(i + 1), R - 14, cy, 22, 500, MU, 'center');
			fit(fa(it.qty), cQty[0] + cQty[1] / 2, cy, 28, 700, INK, 'center', cQty[1] - 10);
			fit(fa(it.price), cPrice[0] + cPrice[1] / 2, cy, 23, 400, TX2, 'center', cPrice[1] - 16);
			fit(fa(it.total), cTot[0] + cTot[1] / 2, cy, 24, 700, INK, 'center', cTot[1] - 16);
			y += rh;
			hline(y, i === items.length - 1 ? LN : LN2);
		});

		/* --- جمع‌ها --- */
		y += 22;
		var grand = null;
		(o.totals || []).forEach(function (t) {
			if (t.key === 'order_total') { grand = t; return; }
			ctx.font = font(25, 600);
			var vl = wrap(ctx, fa(t.value), IW - 300);
			txt(t.label, R, y + 22, 24, 400, TX2, 'right');
			vl.forEach(function (l, k) { txt(l, P, y + 22 + k * 40, 25, 600, INK, 'left'); });
			y += Math.max(1, vl.length) * 40 + 8;
		});
		if (grand) {
			y += 14;
			var gh = 104;
			if (draw) { ctx.fillStyle = '#f4f4f5'; rrect(ctx, P, y, IW, gh, 18); ctx.fill(); }
			txt(grand.label || 'مبلغ کل', R - 32, y + gh / 2, 28, 700, INK, 'right');
			fit(fa(grand.value), P + 32, y + gh / 2, 38, 800, INK, 'left', IW - 320);
			y += gh;
		}

		/* --- یادداشت مشتری --- */
		if (o.note) {
			y += 28;
			ctx.font = font(26, 400);
			var nl2 = wrap(ctx, o.note, IW - 64);
			var nh = 32 + 44 + nl2.length * 42 + 22;
			if (draw) {
				ctx.strokeStyle = LN; ctx.lineWidth = 1.5;
				rrect(ctx, P + 0.75, y + 0.75, IW - 1.5, nh - 1.5, 18); ctx.stroke();
			}
			label('یادداشت مشتری', R - 32, y + 26);
			var ny = y + 32 + 44;
			nl2.forEach(function (l) { txt(l, R - 32, ny + 21, 26, 400, INK); ny += 42; });
			y += nh;
		}

		/* --- پاورقی --- */
		var st = C.store || {};
		y += 52;
		hline(y, LN2);
		y += 34;
		if (st.footer) { y = para(st.footer, W / 2, y, IW, 23, 500, TX2, 38, 'center'); }
		if (st.phone) { y = para('تلفن پشتیبانی  ' + ltr(st.phone), W / 2, y, IW, 22, 400, MU, 36, 'center'); }
		y += 48;
		return Math.ceil(y);
	}

	var measureCtx = document.createElement('canvas').getContext('2d');

	function drawOrder(o) {
		var h = layout(measureCtx, o, false);
		var c = document.createElement('canvas');
		c.width = W;
		c.height = h;
		var ctx = c.getContext('2d');
		ctx.fillStyle = '#fff';
		ctx.fillRect(0, 0, W, h);
		layout(ctx, o, true);
		return c;
	}

	// ادغام چند تصویر؛ برای محدودیت بوم در موبایل، در صورت نیاز به چند تصویر شکسته می‌شود.
	var MAX_H = 14000, GAP = 24;
	function mergeCanvases(list) {
		var groups = [], cur = [], hh = 0;
		list.forEach(function (c) {
			if (cur.length && hh + GAP + c.height > MAX_H) { groups.push(cur); cur = []; hh = 0; }
			hh += (cur.length ? GAP : 0) + c.height;
			cur.push(c);
		});
		if (cur.length) groups.push(cur);
		return groups.map(function (g) {
			var total = g.reduce(function (s, c, i) { return s + c.height + (i ? GAP : 0); }, 0);
			var m = document.createElement('canvas');
			m.width = W; m.height = total;
			var ctx = m.getContext('2d');
			ctx.fillStyle = '#e4e4e7';
			ctx.fillRect(0, 0, W, total);
			var yy = 0;
			g.forEach(function (c) { ctx.drawImage(c, 0, yy); yy += c.height + GAP; });
			return m;
		});
	}

	function toBlob(c) {
		return new Promise(function (res) { c.toBlob(res, 'image/png'); });
	}

	/* ---------------- مودال تصویر ---------------- */

	var M = { canvases: [], orders: [], files: [], urls: [] };

	function fontsReady() {
		if (!document.fonts || !document.fonts.load) return Promise.resolve();
		return Promise.all([
			document.fonts.load(font(30, 400)),
			document.fonts.load(font(30, 700)),
			document.fonts.load(font(30, 800))
		]).catch(function () {});
	}

	function clearPreviews() {
		M.urls.forEach(function (u) { URL.revokeObjectURL(u); });
		M.urls = []; M.files = [];
	}

	function stamp() {
		var d = new Date();
		return d.getFullYear() + '' + ('0' + (d.getMonth() + 1)).slice(-2) + ('0' + d.getDate()).slice(-2) + '-' + ('0' + d.getHours()).slice(-2) + ('0' + d.getMinutes()).slice(-2);
	}

	function buildPreviews() {
		clearPreviews();
		var merge = $('merge').checked && M.canvases.length > 1;
		var canv = merge ? mergeCanvases(M.canvases) : M.canvases;
		var body = $('mBody');
		body.innerHTML = '<div class="empty"><div class="spinner"></div>در حال آماده‌سازی…</div>';
		return Promise.all(canv.map(toBlob)).then(function (blobs) {
			body.innerHTML = '';
			blobs.forEach(function (b, i) {
				var name = merge
					? 'orders-' + stamp() + (blobs.length > 1 ? '-' + (i + 1) : '') + '.png'
					: 'order-' + String(M.orders[i].number).replace(/[^\w-]/g, '') + '.png';
				var file = new File([b], name, { type: 'image/png' });
				var url = URL.createObjectURL(b);
				M.files.push(file); M.urls.push(url);
				var img = new Image();
				img.src = url;
				img.alt = name;
				body.appendChild(img);
			});
			var canShare = !!(navigator.canShare && navigator.canShare({ files: M.files }));
			$('mShare').hidden = !canShare;
			$('mCopy').hidden = !(M.files.length === 1 && window.ClipboardItem && navigator.clipboard && navigator.clipboard.write);
			$('mSave').querySelector('span').textContent = M.files.length > 1 ? 'دانلود ' + fa(M.files.length) + ' تصویر' : 'دانلود';
		});
	}

	function openImages(ids) {
		if (!ids.length) return;
		var modal = $('modal');
		modal.hidden = false;
		document.body.style.overflow = 'hidden';
		$('mTitle').textContent = ids.length > 1 ? 'خروجی ' + fa(ids.length) + ' سفارش' : 'خروجی تصویر';
		$('mergeWrap').hidden = ids.length < 2;
		$('mShare').hidden = true; $('mCopy').hidden = true;
		$('mBody').innerHTML = '<div class="empty"><div class="spinner"></div>در حال ساخت تصویر…</div>';

		var chunks = [];
		for (var i = 0; i < ids.length; i += 50) chunks.push(ids.slice(i, i + 50));

		Promise.all([fontsReady()].concat(chunks.map(function (ch) {
			return api('details', { params: { ids: ch.join(',') } });
		}))).then(function (res) {
			var byId = {};
			res.slice(1).forEach(function (r) { (r.orders || []).forEach(function (o) { byId[o.id] = o; }); });
			M.orders = ids.map(function (id) { return byId[id]; }).filter(Boolean);
			M.canvases = M.orders.map(drawOrder);
			return buildPreviews();
		}).catch(function (e) {
			$('mBody').innerHTML = '<div class="empty">' + esc(e.message) + '</div>';
		});
	}

	function closeModal() {
		$('modal').hidden = true;
		document.body.style.overflow = '';
		clearPreviews();
		M.canvases = []; M.orders = [];
		$('mBody').innerHTML = '';
	}

	function download() {
		M.files.forEach(function (f, i) {
			setTimeout(function () {
				var a = document.createElement('a');
				a.href = M.urls[i];
				a.download = f.name;
				document.body.appendChild(a);
				a.click();
				a.remove();
			}, i * 300);
		});
	}

	/* ---------------- رویدادها ---------------- */

	$('tabs').addEventListener('click', function (e) {
		var b = e.target.closest('.tab');
		if (!b || b.dataset.s === S.status) return;
		S.status = b.dataset.s; S.page = 1; S.orders = [];
		renderTabs();
		load();
	});

	var qT;
	$('q').addEventListener('input', function () {
		clearTimeout(qT);
		var v = this.value.trim();
		qT = setTimeout(function () {
			if (v === S.search) return;
			S.search = v; S.page = 1; S.orders = [];
			load();
		}, 400);
	});

	$('refresh').addEventListener('click', function () { load(); loadCounts(); });

	$('pager').addEventListener('click', function (e) {
		var b = e.target.closest('[data-p]');
		if (!b || b.disabled) return;
		S.page = +b.dataset.p;
		load();
	});

	$('list').addEventListener('change', function (e) {
		var row = e.target.closest('.row');
		if (!row) return;
		var id = +row.dataset.id;
		if (e.target.classList.contains('pick')) {
			setSel(id, e.target.checked);
			syncSel();
		} else if (e.target.classList.contains('st')) {
			var sel = e.target;
			var prev = (S.orders.find(function (o) { return o.id === id; }) || {}).status;
			sel.disabled = true;
			changeStatus([id], sel.value).catch(function (err) {
				sel.value = prev;
				sel.disabled = false;
				toast(err.message);
			});
		}
	});

	$('list').addEventListener('click', function (e) {
		var b = e.target.closest('.img');
		if (b) openImages([+b.closest('.row').dataset.id]);
	});

	$('all').addEventListener('change', function () {
		var on = this.checked;
		S.orders.forEach(function (o) { setSel(o.id, on); });
		syncSel();
	});

	$('bulkClear').addEventListener('click', function () {
		Array.from(S.sel).forEach(function (id) { setSel(id, false); });
		syncSel();
	});

	$('bulkStatus').innerHTML = '<option value="">تغییر وضعیت به…</option>' + statusOptions('');
	$('bulkApply').addEventListener('click', function () {
		var st = $('bulkStatus').value;
		if (!st) { toast('ابتدا وضعیت جدید را انتخاب کنید.'); return; }
		var ids = Array.from(S.sel);
		var btn = this;
		btn.disabled = true;
		changeStatus(ids, st).catch(function (err) { toast(err.message); })
			.finally(function () { btn.disabled = false; $('bulkStatus').value = ''; });
	});

	$('bulkImg').addEventListener('click', function () {
		// به ترتیب نمایش در لیست
		var ids = S.orders.map(function (o) { return o.id; }).filter(function (id) { return S.sel.has(id); });
		openImages(ids);
	});

	$('merge').addEventListener('change', buildPreviews);
	$('mClose').addEventListener('click', closeModal);
	$('modal').addEventListener('click', function (e) { if (e.target === this) closeModal(); });
	document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !$('modal').hidden) closeModal(); });
	$('mSave').addEventListener('click', download);
	$('mShare').addEventListener('click', function () {
		navigator.share({ files: M.files }).catch(function () {});
	});
	$('mCopy').addEventListener('click', function () {
		navigator.clipboard.write([new ClipboardItem({ 'image/png': M.files[0] })])
			.then(function () { toast('تصویر کپی شد.'); })
			.catch(function () { toast('کپی پشتیبانی نمی‌شود؛ از دانلود استفاده کنید.'); });
	});

	/* ---------------- شروع ---------------- */
	renderTabs();
	load();
	loadCounts();
})();
