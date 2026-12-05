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

	function rowHtml(o) {
		var sel = S.sel.has(o.id);
		return '<div class="row' + (sel ? ' sel' : '') + '" data-id="' + o.id + '">' +
			'<label class="chk"><input type="checkbox" class="pick"' + (sel ? ' checked' : '') + '><span></span></label>' +
			'<div class="main">' +
				'<div class="l1"><span class="num">#' + esc(fa(o.number)) + '</span>' +
				'<span class="nm">' + esc(o.name || 'بدون نام') + '</span>' +
				'<span class="badge s-' + esc(o.status) + '">' + esc(slabel(o.status)) + '</span></div>' +
				'<div class="l2">' +
					(o.phone ? '<a href="tel:' + esc(o.phone) + '">' + esc(fa(o.phone)) + '</a>' : '') +
					(o.city ? '<span>' + esc(o.city) + '</span>' : '') +
					'<span>' + esc(fdate(o.date)) + '</span>' +
					'<span>' + fa(o.items) + ' کالا</span>' +
					'<span class="tot">' + esc(fa(o.total)) + '</span>' +
				'</div>' +
			'</div>' +
			'<div class="act">' +
				'<select class="st" aria-label="تغییر وضعیت">' + statusOptions(o.status) + '</select>' +
				'<button type="button" class="ic img" title="خروجی تصویر" aria-label="خروجی تصویر">' +
					'<svg viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="2"/><path d="M21 17l-5-5-8 8"/></svg></button>' +
				'<a class="ic" href="' + esc(o.edit) + '" target="_blank" rel="noopener" title="ویرایش در پیشخوان" aria-label="ویرایش">' +
					'<svg viewBox="0 0 24 24"><path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/></svg></a>' +
			'</div>' +
		'</div>';
	}

	function renderList() {
		var list = $('list');
		if (!S.orders.length) {
			list.innerHTML = '<div class="empty">' + (S.search ? 'سفارشی با این مشخصات پیدا نشد.' : 'سفارشی وجود ندارد.') + '</div>';
		} else {
			list.innerHTML = S.orders.map(rowHtml).join('');
		}
		$('summary').textContent = fa(S.total) + ' سفارش' + (S.pages > 1 ? ' · صفحه ' + fa(S.page) + ' از ' + fa(S.pages) : '');
		var p = '';
		if (S.pages > 1) {
			p = '<button type="button" class="btn" data-p="' + (S.page - 1) + '"' + (S.page <= 1 ? ' disabled' : '') + '>قبلی</button>' +
				'<span>' + fa(S.page) + ' / ' + fa(S.pages) + '</span>' +
				'<button type="button" class="btn" data-p="' + (S.page + 1) + '"' + (S.page >= S.pages ? ' disabled' : '') + '>بعدی</button>';
		}
		$('pager').innerHTML = p;
		syncSel();
	}

	function load() {
		if (listCtrl) listCtrl.abort();
		listCtrl = new AbortController();
		$('refresh').classList.add('spin');
		if (!S.orders.length) $('list').innerHTML = '<div class="skel"></div><div class="skel"></div><div class="skel"></div>';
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

	var W = 1080, P = 56;
	var FAMILY = (C.font ? 'HanielFont,' : '') + 'Vazirmatn,Vazir,IRANSans,Tahoma,"Segoe UI",sans-serif';
	var ACC = (C.store && C.store.accent) || '#4f46e5';

	function font(size, weight) { return (weight || 400) + ' ' + size + 'px ' + FAMILY; }

	function hexA(hex, a) {
		var h = hex.replace('#', '');
		if (h.length === 3) h = h.replace(/./g, '$&$&');
		var n = parseInt(h, 16);
		return 'rgba(' + (n >> 16 & 255) + ',' + (n >> 8 & 255) + ',' + (n & 255) + ',' + a + ')';
	}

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
	 * کل چیدمان یک سفارش. با draw=false فقط ارتفاع محاسبه می‌شود.
	 */
	function layout(ctx, o, draw) {
		var R = W - P, IW = W - 2 * P;
		var y = 0;
		ctx.direction = 'rtl';
		ctx.textBaseline = 'middle';

		function txt(s, x, yy, size, weight, color, align) {
			if (!draw) return;
			ctx.font = font(size, weight);
			ctx.fillStyle = color || '#1f2330';
			ctx.textAlign = align || 'right';
			ctx.fillText(s, x, yy);
		}
		function fit(s, x, yy, size, weight, color, align, maxW) {
			ctx.font = font(size, weight);
			while (size > 14 && ctx.measureText(s).width > maxW) { size--; ctx.font = font(size, weight); }
			txt(s, x, yy, size, weight, color, align);
		}
		function box(h, fill, x, w, r) {
			if (!draw) return;
			ctx.fillStyle = fill;
			rrect(ctx, x == null ? P : x, y, w == null ? IW : w, h, r == null ? 18 : r);
			ctx.fill();
		}
		// بلوکی با پس‌زمینه: یک بار اندازه‌گیری، سپس رسم
		function block(fill, fn) {
			var y0 = y, d = draw;
			draw = false; fn(); var h = y - y0;
			y = y0; draw = d;
			box(h, fill);
			fn();
		}
		function title(t) {
			if (draw) { ctx.fillStyle = ACC; rrect(ctx, R - 24 - 6, y + 22, 6, 30, 3); ctx.fill(); }
			txt(t, R - 42, y + 37, 30, 700, '#1f2330');
			y += 70;
		}
		function kv(label, value, opts) {
			if (!value) return;
			opts = opts || {};
			var LW = 200, x = R - 24, vx = x - LW, vw = IW - 48 - LW;
			ctx.font = font(30, 600);
			var lines = wrap(ctx, value, vw);
			txt(label, x, y + 24, 26, 400, '#6b7280');
			lines.forEach(function (l, i) {
				txt(l, vx, y + 24 + i * 46, 30, opts.weight || 600, '#1f2330');
			});
			y += Math.max(1, lines.length) * 46 + 10;
		}

		/* --- سربرگ --- */
		var HH = 190;
		if (draw) {
			ctx.fillStyle = ACC;
			ctx.fillRect(0, 0, W, HH);
			ctx.fillStyle = 'rgba(255,255,255,.08)';
			ctx.beginPath(); ctx.arc(120, -40, 220, 0, Math.PI * 2); ctx.fill();
		}
		var store = (C.store && C.store.name) || '';
		fit(store, R, 68, 44, 800, '#fff', 'right', IW - 360);
		txt('سفارش #' + fa(o.number), P, 68, 36, 800, '#fff', 'left');
		txt(fdate(o.date), R, 134, 26, 400, 'rgba(255,255,255,.88)', 'right');
		if (draw) {
			var sl = slabel(o.status);
			ctx.font = font(24, 700);
			var sw = ctx.measureText(sl).width + 40;
			ctx.fillStyle = 'rgba(255,255,255,.2)';
			rrect(ctx, P, 112, sw, 44, 22); ctx.fill();
			txt(sl, P + sw / 2, 134, 24, 700, '#fff', 'center');
		}
		y = HH + 36;

		/* --- مشخصات و آدرس --- */
		block('#f5f6fa', function () {
			y += 14;
			title('مشخصات مشتری');
			kv('نام', o.name || '—', { weight: 700 });
			kv('موبایل', ltr(o.phone));
			kv('گیرنده', o.receiver, { weight: 700 });
			kv('تلفن گیرنده', ltr(o.rphone));
			y += 8;
			title('آدرس');
			var a = o.address || {};
			kv('استان / شهر', [a.state, a.city].filter(Boolean).join('، '));
			kv('نشانی', a.line);
			kv('کد پستی', ltr(a.postcode));
			kv('روش ارسال', o.shipping);
			y += 14;
		});
		y += 30;

		/* --- اقلام --- */
		title('اقلام سفارش (' + fa((o.items || []).length) + ')');
		var cTot = [P, 210], cPrice = [P + 210, 200], cQty = [P + 410, 100];
		var nameR = R - 72, nameW = nameR - (P + 510) - 12;
		var hh = 58;
		box(hh, hexA(ACC, 0.1), null, null, 14);
		txt('#', R - 36, y + hh / 2, 24, 700, ACC, 'center');
		txt('محصول', nameR, y + hh / 2, 24, 700, ACC, 'right');
		txt('تعداد', cQty[0] + cQty[1] / 2, y + hh / 2, 24, 700, ACC, 'center');
		txt('قیمت واحد', cPrice[0] + cPrice[1] / 2, y + hh / 2, 24, 700, ACC, 'center');
		txt('جمع', cTot[0] + cTot[1] / 2, y + hh / 2, 24, 700, ACC, 'center');
		y += hh + 4;

		(o.items || []).forEach(function (it, i) {
			ctx.font = font(28, 700);
			var nl = wrap(ctx, it.name, nameW);
			ctx.font = font(23, 400);
			var ml = [];
			(it.meta || []).forEach(function (m) { ml = ml.concat(wrap(ctx, m, nameW)); });
			if (it.sku) ml.push('کد: ' + it.sku);
			var rh = Math.max(76, 22 + nl.length * 42 + ml.length * 34 + 10);
			if (i % 2) box(rh, '#f7f8fb', null, null, 12);
			var ty = y + 22 + 20;
			nl.forEach(function (l) { txt(l, nameR, ty, 28, 700, '#1f2330'); ty += 42; });
			ty -= 4;
			ml.forEach(function (l) { txt(l, nameR, ty, 23, 400, '#6b7280'); ty += 34; });
			var cy = y + rh / 2;
			txt(fa(i + 1), R - 36, cy, 26, 600, '#9ca3af', 'center');
			fit(fa(it.qty), cQty[0] + cQty[1] / 2, cy, 34, 800, '#1f2330', 'center', cQty[1] - 10);
			fit(fa(it.price), cPrice[0] + cPrice[1] / 2, cy, 24, 400, '#374151', 'center', cPrice[1] - 14);
			fit(fa(it.total), cTot[0] + cTot[1] / 2, cy, 25, 700, '#1f2330', 'center', cTot[1] - 14);
			if (draw) { ctx.fillStyle = '#eceef3'; ctx.fillRect(P, y + rh, IW, 1); }
			y += rh + 1;
		});
		y += 26;

		/* --- جمع‌ها --- */
		block('#f5f6fa', function () {
			y += 16;
			(o.totals || []).forEach(function (t) {
				var big = t.key === 'order_total';
				if (big && draw) { ctx.fillStyle = '#e3e6ee'; ctx.fillRect(P + 24, y, IW - 48, 2); }
				if (big) y += 10;
				var size = big ? 34 : 27;
				ctx.font = font(size, big ? 800 : 600);
				var vl = wrap(ctx, fa(t.value), IW - 48 - 300);
				txt(t.label, R - 24, y + 26, big ? 30 : 26, big ? 800 : 400, big ? '#1f2330' : '#6b7280', 'right');
				vl.forEach(function (l, k) {
					txt(l, P + 24, y + 26 + k * 44, size, big ? 800 : 600, big ? ACC : '#1f2330', 'left');
				});
				y += Math.max(1, vl.length) * 44 + 12;
			});
			y += 10;
		});

		/* --- یادداشت مشتری --- */
		if (o.note) {
			y += 26;
			block('#fff7e6', function () {
				y += 16;
				txt('یادداشت مشتری', R - 24, y + 22, 26, 700, '#b45309');
				y += 50;
				ctx.font = font(28, 400);
				wrap(ctx, o.note, IW - 48).forEach(function (l) {
					txt(l, R - 24, y + 20, 28, 400, '#4b3410');
					y += 44;
				});
				y += 14;
			});
		}

		/* --- پاورقی --- */
		var st = C.store || {};
		var foot = [st.footer, st.phone ? 'تلفن: ' + ltr(st.phone) : ''].filter(Boolean).join('  •  ');
		y += 30;
		if (foot) {
			if (draw) { ctx.fillStyle = '#e6e8ee'; ctx.fillRect(P, y, IW, 1); }
			y += 20;
			ctx.font = font(24, 400);
			wrap(ctx, foot, IW).forEach(function (l) {
				txt(l, W / 2, y + 18, 24, 400, '#6b7280', 'center');
				y += 38;
			});
		}
		y += 30;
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
			ctx.fillStyle = '#d9dce4';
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
		body.innerHTML = '<div class="load">در حال آماده‌سازی…</div>';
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
			$('mSave').textContent = M.files.length > 1 ? 'دانلود ' + fa(M.files.length) + ' تصویر' : 'دانلود';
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
		$('mBody').innerHTML = '<div class="load">در حال ساخت تصویر…</div>';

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
