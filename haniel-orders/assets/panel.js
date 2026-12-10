/* Haniel Orders – پنل سبک سفارشات. بدون وابستگی؛ ساخت تصویر کاملاً در مرورگر. */
(function () {
	'use strict';

	var C = window.HNL || {};
	var STATUSES = C.statuses || {};
	var $ = function (id) { return document.getElementById(id); };

	var S = { status: 'all', page: 1, pages: 1, total: 0, search: '', orders: [], sel: new Set(), counts: {}, selMode: false, loading: false };
	var isMobile = function () { return window.matchMedia('(max-width:680px)').matches; };
	function buzz(ms) { if (navigator.vibrate) { try { navigator.vibrate(ms || 8); } catch (e) {} } }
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
	// زمان نسبی برای موبایل: «۵ دقیقه پیش»
	function rel(ts) {
		if (!ts) return '';
		var d = Math.max(0, Date.now() / 1000 - ts);
		if (d < 60) return 'همین الان';
		if (d < 3600) return fa(Math.floor(d / 60)) + ' دقیقه پیش';
		if (d < 86400) return fa(Math.floor(d / 3600)) + ' ساعت پیش';
		if (d < 7 * 86400) return fa(Math.floor(d / 86400)) + ' روز پیش';
		return dFmt.format(new Date(ts * 1000));
	}

	var toastT, toastUndo = null;
	function toast(msg, undo) {
		var t = $('toast');
		$('toastMsg').textContent = msg;
		toastUndo = undo || null;
		$('toastUndo').hidden = !undo;
		t.classList.add('on');
		clearTimeout(toastT);
		toastT = setTimeout(function () { t.classList.remove('on'); toastUndo = null; }, undo ? 6000 : 2600);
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
		box: '<svg viewBox="0 0 24 24"><path d="M21 8l-9-5-9 5 9 5 9-5zM3 8v8l9 5 9-5V8M12 13v8"/></svg>',
		check: '<svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>',
		rc: '<svg viewBox="0 0 24 24"><path d="M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6"/></svg>',
		tel: '<svg viewBox="0 0 24 24"><path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2"/></svg>',
		down: '<svg viewBox="0 0 24 24"><path d="M6 9l6 6 6-6"/></svg>'
	};

	// اقدام سریع: مرحلهٔ بعدی رایج هر وضعیت
	var NEXT = { pending: 'processing', 'on-hold': 'processing', processing: 'completed' };
	var NEXT_LABEL = { processing: 'تأیید', completed: 'تکمیل' };
	// وضعیت‌های افزونه‌ها (مثل «در انتظار تایید رسید» شتاب) از روی عنوانشان شناخته می‌شوند.
	var RE_APPROVE = /تا[یئ]ی?ید\s*رسید|approval/i, RE_UPLOAD = /آپلود\s*رسید|upload/i;
	function nextOf(s) {
		var n = NEXT[s];
		if (!n && RE_APPROVE.test(STATUSES[s] || '')) n = 'processing';
		return n && STATUSES[n] ? n : '';
	}
	var KNOWN = { pending: 1, processing: 1, 'on-hold': 1, completed: 1, cancelled: 1, refunded: 1, failed: 1, 'checkout-draft': 1 };
	function dotColor(s) {
		if (DOT[s]) return DOT[s];
		var l = STATUSES[s] || '';
		if (RE_APPROVE.test(l)) return '#f59e0b';
		if (RE_UPLOAD.test(l)) return '#fb923c';
		return '#a1a1aa';
	}
	function stwHtml(o, selAttrs) {
		var st = KNOWN[o.status] ? '' : ' style="--dot:' + dotColor(o.status) + '"';
		return '<div class="stw s-' + esc(o.status) + '"' + st + '><select ' + selAttrs + ' aria-label="وضعیت">' + statusOptions(o.status) + '</select></div>';
	}
	function qaBtn(o, cls, label) {
		var n = nextOf(o.status);
		if (!n) return '';
		return '<button type="button" class="' + cls + '" data-to="' + esc(n) + '" title="تغییر به «' + esc(slabel(n)) + '»">' +
			ICON.check + esc(label || NEXT_LABEL[n] || slabel(n)) + '</button>';
	}
	function findOrder(id) { return S.orders.find(function (o) { return o.id === id; }); }
	function rcHtml(o) {
		var n = (o.receipts || []).length;
		if (n) return '<button type="button" class="rc yes" title="مشاهدهٔ فیش">' + ICON.rc + 'فیش' + (n > 1 ? ' ' + fa(n) : '') + '</button>';
		if ((o.payinfo || []).length) return '<button type="button" class="rc yes info" title="مشاهدهٔ اطلاعات واریز">' + ICON.rc + 'اطلاعات واریز</button>';
		if (o.c2c) return '<span class="rc no">بدون فیش</span>';
		return '<span class="rc pay" title="' + esc(o.payment) + '">' + esc(o.payment || '—') + '</span>';
	}

	function rowHtml(o) {
		var sel = S.sel.has(o.id);
		return '<div class="row' + (sel ? ' sel' : '') + '" data-id="' + o.id + '">' +
			'<label class="chk"><input type="checkbox" class="pick" aria-label="انتخاب"' + (sel ? ' checked' : '') + '><span></span></label>' +
			'<div class="cell c-num"><b>#' + esc(fa(o.number)) + '</b><small>' + esc(fdate(o.date)) + '</small></div>' +
			'<div class="cell c-cus"><b>' + esc(o.name || 'بدون نام') + '</b><small>' +
				(o.phone ? '<a href="tel:' + esc(o.phone) + '" dir="ltr">' + esc(fa(o.phone)) + '</a>' : '—') +
				(o.city ? '<span class="cty"> · ' + esc(o.city) + '</span>' : '') + '</small></div>' +
			'<div class="cell c-tot"><b>' + esc(fa(o.total)) + '</b><small>' + fa(o.items) + ' کالا</small></div>' +
			'<div class="cell c-rc">' + rcHtml(o) + '</div>' +
			'<div class="cell c-st"><div class="stc">' + stwHtml(o, 'class="st"') + qaBtn(o, 'qa') + '</div></div>' +
			'<div class="cell c-act">' +
				'<button type="button" class="ic img" title="خروجی تصویر" aria-label="خروجی تصویر">' + ICON.img + '</button>' +
				'<a class="ic edit" href="' + esc(o.edit) + '" target="_blank" rel="noopener" title="مشاهده در پیشخوان" aria-label="مشاهده در پیشخوان">' + ICON.edit + '</a>' +
			'</div>' +
			mobHtml(o) +
		'</div>';
	}

	// کارت موبایل: همه‌چیز در دسترس انگشت شست
	function mobHtml(o) {
		var n = nextOf(o.status);
		var dot = KNOWN[o.status] ? '' : ' style="--dot:' + dotColor(o.status) + '"';
		return '<div class="m">' +
			'<div class="m1"><b class="m-name">' + esc(o.name || 'بدون نام') + '</b><b class="m-tot">' + esc(fa(o.total)) + '</b></div>' +
			'<div class="m2">#' + esc(fa(o.number)) + ' · ' + esc(rel(o.date)) + (o.city ? ' · ' + esc(o.city) : '') + ' · ' + fa(o.items) + ' کالا</div>' +
			'<div class="m3"><button type="button" class="spill s-' + esc(o.status) + '"' + dot + '>' + esc(slabel(o.status)) + ICON.down + '</button>' + rcHtml(o) + '</div>' +
			'<div class="m4">' +
				(n ? '<button type="button" class="qa mqa" data-to="' + esc(n) + '">' + ICON.check + (RE_APPROVE.test(STATUSES[o.status] || '') || o.status === 'on-hold' || o.status === 'pending' ? 'تأیید پرداخت' : 'تکمیل سفارش') + '</button>' : '<span class="m-sp"></span>') +
				(o.phone ? '<a class="mic" href="tel:' + esc(o.phone) + '" aria-label="تماس">' + ICON.tel + '</a>' : '') +
				'<button type="button" class="mic img" aria-label="خروجی تصویر">' + ICON.img + '</button>' +
			'</div>' +
		'</div>';
	}

	function emptyHtml() {
		return '<div class="empty">' + ICON.box + '<div>' + (S.search ? 'سفارشی با این مشخصات پیدا نشد' : 'سفارشی در این بخش نیست') + '</div></div>';
	}

	function renderMore() {
		var more = $('more');
		if (S.page < S.pages) more.innerHTML = '<button type="button" class="btn" id="moreBtn">' + (S.loading ? '<span class="spinner sm"></span>' : 'سفارش‌های بیشتر') + '</button>';
		else more.innerHTML = '';
		$('summary').textContent = S.total ? (S.orders.length < S.total ? fa(S.orders.length) + ' از ' : '') + fa(S.total) + ' سفارش' : '';
	}

	function renderList() {
		$('list').innerHTML = S.orders.length ? S.orders.map(rowHtml).join('') : emptyHtml();
		renderMore();
		syncSel();
	}

	function cacheKey() { return 'hnl:' + S.status + ':' + S.search; }

	function fetchPage(page) {
		var params = { page: page };
		if (S.status !== 'all') params.status = S.status;
		if (S.search) params.search = S.search;
		return api('orders', { params: params, signal: listCtrl.signal });
	}

	// بارگذاری از ابتدا؛ اگر نسخهٔ قبلی همین فهرست در حافظهٔ تب باشد، فوراً نمایش داده می‌شود.
	function load() {
		if (listCtrl) listCtrl.abort();
		listCtrl = new AbortController();
		S.loading = true;
		$('refresh').classList.add('spin');
		if (!S.orders.length) {
			var cached = null;
			try { cached = JSON.parse(sessionStorage.getItem(cacheKey()) || 'null'); } catch (e) {}
			if (cached && cached.orders) {
				S.orders = cached.orders; S.total = cached.total; S.pages = cached.pages; S.page = 1;
				renderList();
			} else {
				$('list').innerHTML = new Array(6).join('<div class="skel"></div>');
			}
		}
		return fetchPage(1).then(function (d) {
			S.page = 1;
			S.orders = d.orders || [];
			S.total = d.total || 0;
			S.pages = d.pages || 1;
			S.sel.clear();
			S.loading = false;
			renderList();
			try { sessionStorage.setItem(cacheKey(), JSON.stringify(d)); } catch (e) {}
		}).catch(function (e) {
			if (e.name === 'AbortError') return;
			S.loading = false;
			if (!S.orders.length) $('list').innerHTML = '<div class="empty">' + esc(e.message) + '</div>';
			else toast(e.message);
		}).finally(function () { $('refresh').classList.remove('spin'); });
	}

	// صفحهٔ بعد (اسکرول بی‌پایان)
	function loadMore() {
		if (S.loading || S.page >= S.pages) return;
		S.loading = true;
		renderMore();
		if (!listCtrl) listCtrl = new AbortController();
		fetchPage(S.page + 1).then(function (d) {
			var have = {};
			S.orders.forEach(function (o) { have[o.id] = 1; });
			var add = (d.orders || []).filter(function (o) { return !have[o.id]; });
			S.page = d.page || S.page + 1;
			S.pages = d.pages || S.pages;
			S.total = d.total || S.total;
			S.orders = S.orders.concat(add);
			$('list').insertAdjacentHTML('beforeend', add.map(rowHtml).join(''));
		}).catch(function (e) {
			if (e.name !== 'AbortError') toast(e.message);
		}).finally(function () {
			S.loading = false;
			renderMore();
			syncSel();
		});
	}

	/* ---------------- انتخاب ---------------- */

	function syncSel() {
		var n = S.sel.size;
		var all = $('all');
		all.checked = n > 0 && n === S.orders.length;
		all.indeterminate = n > 0 && n < S.orders.length;
		$('bulk').hidden = n === 0 && !S.selMode;
		document.body.classList.toggle('selmode', S.selMode || n > 0);
		$('cnt').textContent = n ? fa(n) + ' سفارش انتخاب شده' : 'سفارش‌ها را انتخاب کنید';
		['bulkApply', 'bulkImg', 'bulkSt'].forEach(function (id) { $(id).disabled = n === 0; });
	}

	function exitSelMode() {
		Array.from(S.sel).forEach(function (id) { setSel(id, false); });
		S.selMode = false;
		syncSel();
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

	function changeStatus(ids, status, noUndo) {
		var prev = {};
		ids.forEach(function (id) {
			var o = findOrder(id) || (RV.order && RV.order.id === id ? RV.order : null);
			if (o && o.status !== status) prev[id] = o.status;
		});
		return api('status', { method: 'POST', body: { ids: ids, status: status } }).then(function (d) {
			var up = d.updated || [];
			var map = {};
			up.forEach(function (o) { map[o.id] = o; });
			if (RV.order && map[RV.order.id]) { RV.order = map[RV.order.id]; renderReceiptFoot(); }
			S.orders = S.orders.map(function (o) { return map[o.id] || o; });
			if (S.status !== 'all') {
				S.orders = S.orders.filter(function (o) { return o.status === S.status; });
				S.total -= up.filter(function (o) { return o.status !== S.status; }).length;
			}
			S.sel.clear();
			S.selMode = false;
			renderList();
			loadCounts();
			buzz(12);
			var msg = up.length === 1
				? 'سفارش #' + fa(up[0].number) + ' → ' + slabel(status)
				: fa(up.length) + ' سفارش → ' + slabel(status);
			if (d.failed && d.failed.length) msg += ' (' + fa(d.failed.length) + ' ناموفق)';
			toast(msg, noUndo || !Object.keys(prev).length ? null : function () { undoStatus(prev); });
		});
	}

	// بازگردانی وضعیت‌های قبلی (گروه‌بندی بر اساس وضعیت)
	function undoStatus(prev) {
		var groups = {};
		Object.keys(prev).forEach(function (id) { (groups[prev[id]] = groups[prev[id]] || []).push(+id); });
		var chain = Promise.resolve();
		Object.keys(groups).forEach(function (st) {
			chain = chain.then(function () { return changeStatus(groups[st], st, true); });
		});
		chain.then(function () { load(); toast('بازگردانده شد.'); }).catch(function (e) { toast(e.message); });
	}

	/* ---------------- نمایش فیش واریزی ---------------- */

	var RV = { order: null };

	function openReceipt(id) {
		var o = findOrder(id);
		if (!o) return;
		RV.order = o;
		var urls = o.receipts || [], info = o.payinfo || [];
		$('rTitle').textContent = (urls.length ? 'فیش واریزی' : 'اطلاعات واریز') + ' سفارش #' + fa(o.number);
		$('rSub').textContent = [o.name, fa(o.total), o.payment].filter(Boolean).join(' · ');
		$('rBody').innerHTML = (info.length ? '<dl class="pinfo">' + info.map(function (f) {
			return '<div><dt>' + esc(f.label) + '</dt><dd dir="auto">' + esc(fa(f.value)) + '</dd></div>';
		}).join('') + '</dl>' : '') + urls.map(function (u, i) {
			return '<a class="rimg" href="' + esc(u) + '" target="_blank" rel="noopener" title="باز کردن در اندازهٔ اصلی">' +
				'<img src="' + esc(u) + '" alt="فیش ' + fa(i + 1) + '">' + (urls.length > 1 ? '<span>' + fa(i + 1) + ' از ' + fa(urls.length) + '</span>' : '') + '</a>';
		}).join('');
		renderReceiptFoot();
		$('rModal').hidden = false;
		document.body.style.overflow = 'hidden';
	}

	function renderReceiptFoot() {
		var o = RV.order;
		if (!o) return;
		var n = nextOf(o.status);
		$('rFoot').innerHTML = '<div class="rfoot">' +
			stwHtml(o, 'id="rSt"') +
			(n ? qaBtn(o, 'btn pri', n === 'processing' ? 'تأیید پرداخت' : 'تکمیل سفارش') : '') +
			'</div>';
	}

	function closeReceipt() {
		$('rModal').hidden = true;
		$('rBody').innerHTML = '';
		RV.order = null;
		document.body.style.overflow = '';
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
			ctx.fillStyle = dotColor(o.status);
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

		/* --- اقلام: تصویر محصول + نام + تعداد برجسته + مبلغ --- */
		var items = o.items || [];
		var TH = 112;                                  // اندازهٔ تصویر محصول
		var cTot = [P, 200], cQty = [P + 200, 124];
		var nameR = R - TH - 26, nameW = nameR - (cQty[0] + cQty[1]) - 24;
		var units = items.reduce(function (n, it) { return n + (+it.qty || 0); }, 0);
		hline(y);
		y += 6;
		var hy = y + 30;
		txt('کالاها  ·  ' + fa(items.length) + ' قلم، ' + fa(units) + ' عدد', R, hy, 21, 600, TX2, 'right');
		txt('تعداد', cQty[0] + cQty[1] / 2, hy, 21, 500, MU, 'center');
		txt('مبلغ', cTot[0] + cTot[1] / 2, hy, 21, 500, MU, 'center');
		y += 60;
		hline(y);

		items.forEach(function (it, i) {
			ctx.font = font(27, 600);
			var nl = wrap(ctx, it.name, nameW);
			ctx.font = font(22, 400);
			var ml = [];
			(it.meta || []).forEach(function (m) { ml = ml.concat(wrap(ctx, m, nameW)); });
			if (it.sku) ml.push('کد کالا: ' + it.sku);
			var priceLine = 'قیمت واحد  ' + fa(it.price);
			var PAD = 24;
			var textH = nl.length * 40 + ml.length * 33 + 38;
			var rh = Math.max(TH, textH) + PAD * 2;
			var top = y + PAD;
			var cy = top + TH / 2;

			// تصویر محصول
			if (draw) {
				var tx = R - TH;
				ctx.save();
				rrect(ctx, tx, top, TH, TH, 16);
				ctx.clip();
				ctx.fillStyle = '#f4f4f5';
				ctx.fillRect(tx, top, TH, TH);
				var im = !o._noimg && it._im;
				if (im && im.naturalWidth) {
					var sc = Math.max(TH / im.naturalWidth, TH / im.naturalHeight);
					var dw = im.naturalWidth * sc, dh = im.naturalHeight * sc;
					ctx.drawImage(im, tx + (TH - dw) / 2, top + (TH - dh) / 2, dw, dh);
				} else {
					// جای خالی: آیکن جعبه
					ctx.strokeStyle = '#d4d4d8'; ctx.lineWidth = 3; ctx.lineJoin = 'round';
					var cx = tx + TH / 2, cyy = top + TH / 2;
					ctx.beginPath();
					ctx.moveTo(cx, cyy - 22); ctx.lineTo(cx + 24, cyy - 10); ctx.lineTo(cx + 24, cyy + 14); ctx.lineTo(cx, cyy + 26);
					ctx.lineTo(cx - 24, cyy + 14); ctx.lineTo(cx - 24, cyy - 10); ctx.closePath();
					ctx.moveTo(cx - 24, cyy - 10); ctx.lineTo(cx, cyy + 2); ctx.lineTo(cx + 24, cyy - 10);
					ctx.moveTo(cx, cyy + 2); ctx.lineTo(cx, cyy + 26);
					ctx.stroke();
				}
				ctx.restore();
				ctx.strokeStyle = 'rgba(0,0,0,.06)'; ctx.lineWidth = 1.5;
				rrect(ctx, tx + 0.75, top + 0.75, TH - 1.5, TH - 1.5, 16); ctx.stroke();
			}

			// نام، ویژگی‌ها و قیمت واحد
			var ty = top + 20;
			nl.forEach(function (l) { txt(l, nameR, ty, 27, 600, INK); ty += 40; });
			ml.forEach(function (l) { txt(l, nameR, ty - 2, 22, 400, MU); ty += 33; });
			txt(priceLine, nameR, ty + 4, 22, 400, TX2);

			// تعداد: بیشتر از یک = پررنگ
			var qw = 88, qh = 68, qx = cQty[0] + (cQty[1] - qw) / 2;
			var many = (+it.qty || 0) > 1;
			if (draw) {
				ctx.fillStyle = many ? INK : '#f4f4f5';
				rrect(ctx, qx, cy - qh / 2, qw, qh, 16); ctx.fill();
			}
			fit(fa(it.qty), qx + qw / 2, cy - 7, 32, 800, many ? '#fff' : INK, 'center', qw - 14);
			txt('عدد', qx + qw / 2, cy + 21, 17, 500, many ? 'rgba(255,255,255,.7)' : MU, 'center');

			fit(fa(it.total), cTot[0] + cTot[1] / 2, cy, 25, 700, INK, 'center', cTot[1] - 16);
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
		if (!o._noimg) {
			// اگر تصویری از دامنهٔ دیگر بوم را «آلوده» کرد، بدون تصویر دوباره رسم کن تا خروجی گرفتن ممکن باشد.
			try { ctx.getImageData(0, 0, 1, 1); } catch (e) { o._noimg = true; return drawOrder(o); }
		}
		return c;
	}

	/* ---------------- بارگذاری تصویر محصولات ---------------- */

	function thumbUrl(id) {
		var u = C.rest + 'thumb/' + id;
		return u + (u.indexOf('?') > -1 ? '&' : '?') + '_wpnonce=' + encodeURIComponent(C.nonce);
	}

	function loadImg(urls) {
		return new Promise(function (res) {
			var list = urls.filter(Boolean);
			(function next() {
				var u = list.shift();
				if (!u) { res(null); return; }
				var im = new Image(), done = false;
				var t = setTimeout(fail, 8000);
				function fail() { if (done) return; done = true; clearTimeout(t); im.onload = im.onerror = null; next(); }
				im.crossOrigin = 'anonymous';
				im.decoding = 'async';
				im.onload = function () { if (done) return; done = true; clearTimeout(t); res(im); };
				im.onerror = fail;
				im.src = u;
			})();
		});
	}

	var imgCache = {};
	function prepImages(orders) {
		var jobs = [];
		orders.forEach(function (o) {
			(o.items || []).forEach(function (it) {
				if (!it.img) return;
				if (!imgCache[it.img]) imgCache[it.img] = loadImg([it.img, it.imgid ? thumbUrl(it.imgid) : '']);
				jobs.push(imgCache[it.img].then(function (im) { it._im = im; }));
			});
		});
		return Promise.all(jobs);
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
			return prepImages(M.orders);
		}).then(function () {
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

	// اسکرول بی‌پایان
	$('more').addEventListener('click', function (e) { if (e.target.closest('#moreBtn')) loadMore(); });
	if ('IntersectionObserver' in window) {
		new IntersectionObserver(function (en) { if (en[0].isIntersecting) loadMore(); }, { rootMargin: '600px' }).observe($('more'));
	}

	/* ---------------- برگهٔ پایین (انتخاب وضعیت) ---------------- */

	var BS = { onPick: null };
	function openSheet(title, sub, current, onPick) {
		BS.onPick = onPick;
		$('bsBody').innerHTML = '<div class="bs-title">' + esc(title) + (sub ? '<small>' + esc(sub) + '</small>' : '') + '</div>' +
			Object.keys(STATUSES).map(function (k) {
				return '<button type="button" class="bs-opt' + (k === current ? ' cur' : '') + '" data-s="' + esc(k) + '">' +
					'<i style="background:' + dotColor(k) + '"></i><span>' + esc(STATUSES[k]) + '</span>' + (k === current ? ICON.check : '') + '</button>';
			}).join('');
		$('bs').hidden = false;
		buzz(6);
	}
	function closeSheet() { $('bs').hidden = true; BS.onPick = null; }
	$('bs').addEventListener('click', function (e) {
		if (e.target === this || e.target.id === 'bsCancel') { closeSheet(); return; }
		var b = e.target.closest('.bs-opt');
		if (!b) return;
		var fn = BS.onPick, st = b.dataset.s;
		closeSheet();
		if (fn) fn(st);
	});

	function sheetForOrder(id) {
		var o = findOrder(id);
		if (!o) return;
		openSheet('وضعیت سفارش #' + fa(o.number), o.name, o.status, function (st) {
			if (st === o.status) return;
			changeStatus([id], st).catch(function (err) { toast(err.message); });
		});
	}

	/* ---------------- لمس طولانی = انتخاب (موبایل) ---------------- */

	var lp = { t: 0, x: 0, y: 0, fired: false };
	$('list').addEventListener('touchstart', function (e) {
		var row = e.target.closest('.row');
		if (!row || e.target.closest('button,a,select,label') || e.touches.length > 1) return;
		lp.fired = false;
		lp.x = e.touches[0].clientX; lp.y = e.touches[0].clientY;
		clearTimeout(lp.t);
		lp.t = setTimeout(function () {
			lp.fired = true;
			S.selMode = true;
			setSel(+row.dataset.id, !S.sel.has(+row.dataset.id));
			syncSel();
			buzz(15);
		}, 450);
	}, { passive: true });
	$('list').addEventListener('touchmove', function (e) {
		if (Math.abs(e.touches[0].clientX - lp.x) > 10 || Math.abs(e.touches[0].clientY - lp.y) > 10) clearTimeout(lp.t);
	}, { passive: true });
	$('list').addEventListener('touchend', function () { clearTimeout(lp.t); }, { passive: true });
	$('list').addEventListener('contextmenu', function (e) { if (isMobile() && e.target.closest('.row')) e.preventDefault(); });

	/* ---------------- کشیدن برای بروزرسانی ---------------- */

	(function () {
		var ptr = $('ptr'), y0 = null, d = 0;
		function blocked() { return !$('modal').hidden || !$('rModal').hidden || !$('bs').hidden; }
		document.addEventListener('touchstart', function (e) {
			y0 = (window.scrollY <= 0 && e.touches.length === 1 && !blocked()) ? e.touches[0].clientY : null;
			d = 0;
		}, { passive: true });
		document.addEventListener('touchmove', function (e) {
			if (y0 === null) return;
			d = Math.min(Math.max(0, (e.touches[0].clientY - y0) * 0.5), 96);
			if (window.scrollY > 0) d = 0;
			ptr.style.transition = 'none';
			ptr.style.opacity = Math.min(d / 64, 1);
			ptr.style.transform = 'translate(-50%,' + (d - 44) + 'px) rotate(' + (-d * 4) + 'deg)';
			ptr.classList.toggle('ready', d >= 64);
		}, { passive: true });
		document.addEventListener('touchend', function () {
			if (y0 === null) return;
			y0 = null;
			ptr.style.transition = '';
			if (d >= 64) {
				ptr.classList.add('spin');
				ptr.style.transform = 'translate(-50%,24px)';
				buzz(10);
				Promise.all([load(), loadCounts()]).finally(function () {
					ptr.classList.remove('spin', 'ready');
					ptr.style.opacity = 0; ptr.style.transform = '';
				});
			} else {
				ptr.style.opacity = 0; ptr.style.transform = '';
			}
			d = 0;
		}, { passive: true });
	})();

	/* ---------------- نصب روی گوشی ---------------- */

	var installEvt = null;
	window.addEventListener('beforeinstallprompt', function (e) {
		e.preventDefault();
		installEvt = e;
		$('install').hidden = false;
	});
	$('install').addEventListener('click', function () {
		if (!installEvt) return;
		installEvt.prompt();
		installEvt.userChoice.finally(function () { installEvt = null; $('install').hidden = true; });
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
		var row = e.target.closest('.row');
		if (!row) return;
		var id = +row.dataset.id;
		if (lp.fired) { lp.fired = false; return; }
		// در حالت انتخاب (موبایل)، لمس کارت = انتخاب/لغو
		if (S.selMode && isMobile() && !e.target.closest('button,a,select,label')) {
			setSel(id, !S.sel.has(id));
			syncSel();
			buzz(5);
			return;
		}
		if (e.target.closest('.spill')) {
			sheetForOrder(id);
		} else if (e.target.closest('.img')) {
			openImages([id]);
		} else if (e.target.closest('button.rc')) {
			openReceipt(id);
		} else {
			var q = e.target.closest('.qa');
			if (!q) return;
			q.disabled = true;
			changeStatus([id], q.dataset.to).catch(function (err) { q.disabled = false; toast(err.message); });
		}
	});

	$('rFoot').addEventListener('change', function (e) {
		if (e.target.id !== 'rSt' || !RV.order) return;
		var sel = e.target, prev = RV.order.status;
		sel.disabled = true;
		changeStatus([RV.order.id], sel.value).catch(function (err) { sel.value = prev; sel.disabled = false; toast(err.message); });
	});
	$('rFoot').addEventListener('click', function (e) {
		var q = e.target.closest('[data-to]');
		if (!q || !RV.order) return;
		q.disabled = true;
		changeStatus([RV.order.id], q.dataset.to).catch(function (err) { q.disabled = false; toast(err.message); });
	});
	$('rClose').addEventListener('click', closeReceipt);
	$('rModal').addEventListener('click', function (e) { if (e.target === this) closeReceipt(); });
	$('toastUndo').addEventListener('click', function () {
		var fn = toastUndo;
		toastUndo = null;
		$('toast').classList.remove('on');
		if (fn) fn();
	});

	$('all').addEventListener('change', function () {
		var on = this.checked;
		S.orders.forEach(function (o) { setSel(o.id, on); });
		syncSel();
	});

	$('bulkClear').addEventListener('click', exitSelMode);
	$('selMode').addEventListener('click', function () {
		if (S.selMode || S.sel.size) { exitSelMode(); return; }
		S.selMode = true;
		syncSel();
		buzz(6);
	});
	$('bulkAll').addEventListener('click', function () {
		var all = S.sel.size !== S.orders.length;
		S.orders.forEach(function (o) { setSel(o.id, all); });
		syncSel();
	});
	$('bulkSt').addEventListener('click', function () {
		var ids = Array.from(S.sel);
		if (!ids.length) return;
		openSheet('تغییر وضعیت ' + fa(ids.length) + ' سفارش', '', '', function (st) {
			changeStatus(ids, st).catch(function (err) { toast(err.message); });
		});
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
	document.addEventListener('keydown', function (e) {
		if (e.key !== 'Escape') return;
		if (!$('bs').hidden) closeSheet();
		else if (!$('rModal').hidden) closeReceipt();
		else if (!$('modal').hidden) closeModal();
	});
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
