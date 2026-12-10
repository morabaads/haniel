<?php
/**
 * صفحه مستقل پنل: بدون قالب سایت، بدون wp_head و بدون اسکریپت‌های افزونه‌های دیگر.
 */

defined( 'ABSPATH' ) || exit;

$hnl_s        = Haniel_Orders::settings();
$hnl_statuses = array();
foreach ( wc_get_order_statuses() as $hnl_key => $hnl_label ) {
	$hnl_statuses[ 'wc-' === substr( $hnl_key, 0, 3 ) ? substr( $hnl_key, 3 ) : $hnl_key ] = $hnl_label;
}

$hnl_tz = wp_timezone_string();

$hnl_config = array(
	'rest'     => esc_url_raw( rest_url( 'haniel-orders/v1/' ) ),
	'nonce'    => wp_create_nonce( 'wp_rest' ),
	'statuses' => $hnl_statuses,
	'tz'       => preg_match( '#^[A-Za-z_]+/[A-Za-z_/\-]+$#', $hnl_tz ) ? $hnl_tz : '',
	'store'    => array(
		'name'   => $hnl_s['store_name'],
		'phone'  => $hnl_s['store_phone'],
		'footer' => $hnl_s['footer_text'],
		'accent' => $hnl_s['accent'],
	),
	'admin'    => admin_url(),
	'user'     => wp_get_current_user()->display_name,
);

$hnl_ver  = HNL_ORDERS_VERSION;
$hnl_font = $hnl_s['font_url'] ? $hnl_s['font_url'] : HNL_ORDERS_URL . 'assets/fonts/vazirmatn.woff2?v=' . $hnl_ver;
?><!doctype html>
<html lang="fa" dir="rtl">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="robots" content="noindex,nofollow">
<meta name="theme-color" content="#ffffff">
<meta name="mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-status-bar-style" content="default">
<meta name="apple-mobile-web-app-title" content="سفارشات">
<link rel="manifest" href="<?php echo esc_url( add_query_arg( 'hnl_manifest', '1', Haniel_Orders::panel_url() ) ); ?>">
<link rel="apple-touch-icon" href="<?php echo esc_url( HNL_ORDERS_URL . 'assets/icons/icon-180.png' ); ?>">
<link rel="icon" type="image/png" sizes="192x192" href="<?php echo esc_url( HNL_ORDERS_URL . 'assets/icons/icon-192.png' ); ?>">
<title>سفارشات · <?php echo esc_html( $hnl_s['store_name'] ); ?></title>
<link rel="preload" href="<?php echo esc_url( $hnl_font ); ?>" as="font" type="font/woff2" crossorigin>
<style>@font-face{font-family:HanielFont;src:url(<?php echo esc_url( $hnl_font ); ?>) format("woff2");font-weight:100 900;font-display:swap}:root{--ac:<?php echo esc_attr( $hnl_s['accent'] ); ?>}</style>
<link rel="stylesheet" href="<?php echo esc_url( HNL_ORDERS_URL . 'assets/panel.css?v=' . $hnl_ver ); ?>">
</head>
<body>
<header class="top">
	<div class="wrap bar">
		<div class="brand">
			<span class="logo"><?php echo esc_html( mb_substr( $hnl_s['store_name'], 0, 1 ) ); ?></span>
			<div>
				<b><?php echo esc_html( $hnl_s['store_name'] ); ?></b>
				<small>سفارشات</small>
			</div>
		</div>
		<label class="search">
			<svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/></svg>
			<input id="q" type="search" placeholder="جستجوی شماره، نام یا موبایل" autocomplete="off">
		</label>
		<div class="top-act">
			<button type="button" class="ic" id="install" title="نصب روی گوشی" aria-label="نصب روی گوشی" hidden>
				<svg viewBox="0 0 24 24"><rect x="6" y="2" width="12" height="20" rx="3"/><path d="M12 7v7M9 11l3 3 3-3"/></svg>
			</button>
			<button type="button" class="ic m-only" id="selMode" title="انتخاب چند سفارش" aria-label="انتخاب چند سفارش">
				<svg viewBox="0 0 24 24"><rect x="3" y="3" width="7" height="7" rx="2"/><rect x="14" y="3" width="7" height="7" rx="2"/><rect x="3" y="14" width="7" height="7" rx="2"/><path d="M15 17.5l2 2 4-4"/></svg>
			</button>
			<button type="button" class="ic" id="refresh" title="بروزرسانی" aria-label="بروزرسانی">
				<svg viewBox="0 0 24 24"><path d="M20 11a8 8 0 1 0-2.3 5.7M20 4v7h-7"/></svg>
			</button>
			<a class="ic" href="<?php echo esc_url( admin_url() ); ?>" title="پیشخوان" aria-label="پیشخوان">
				<svg viewBox="0 0 24 24"><path d="M9 21V13h6v8M3 10l9-7 9 7v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1z"/></svg>
			</a>
		</div>
	</div>
	<nav class="wrap tabs" id="tabs"></nav>
</header>

<main class="wrap">
	<section class="table">
		<div class="thead">
			<label class="chk"><input type="checkbox" id="all" aria-label="انتخاب همه"><span></span></label>
			<span class="c-num">سفارش</span>
			<span class="c-cus">مشتری</span>
			<span class="c-tot">مبلغ</span>
			<span class="c-rc">فیش واریزی</span>
			<span class="c-st">وضعیت</span>
			<span class="c-act"></span>
		</div>
		<div id="list" class="list"></div>
	</section>
	<div class="more" id="more"></div>
	<footer class="pager"><span id="summary"></span></footer>
</main>

<div class="bulk" id="bulk" hidden>
	<span class="cnt" id="cnt"></span>
	<span class="sep"></span>
	<button type="button" class="btn ghost m-only" id="bulkAll">همه</button>
	<div class="stw d-only"><select id="bulkStatus" aria-label="وضعیت جدید"></select></div>
	<button type="button" class="btn ghost d-only" id="bulkApply">اعمال</button>
	<button type="button" class="btn ghost m-only" id="bulkSt">تغییر وضعیت</button>
	<button type="button" class="btn light" id="bulkImg">
		<svg viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="2"/><path d="M21 17l-5-5-8 8"/></svg>
		تصویر
	</button>
	<button type="button" class="ic" id="bulkClear" title="لغو انتخاب" aria-label="لغو انتخاب">
		<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg>
	</button>
</div>

<div class="modal" id="modal" hidden>
	<div class="sheet" role="dialog" aria-modal="true" aria-labelledby="mTitle">
		<div class="sheet-head">
			<b id="mTitle">خروجی تصویر</b>
			<label class="sw" id="mergeWrap"><input type="checkbox" id="merge"><span></span>یک تصویر واحد</label>
			<button type="button" class="ic" id="mClose" aria-label="بستن"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg></button>
		</div>
		<div class="sheet-body" id="mBody"></div>
		<div class="sheet-foot">
			<button type="button" class="btn pri" id="mSave">
				<svg viewBox="0 0 24 24"><path d="M12 4v11M7 10l5 5 5-5M5 20h14"/></svg>
				<span>دانلود</span>
			</button>
			<button type="button" class="btn" id="mShare" hidden>
				<svg viewBox="0 0 24 24"><circle cx="18" cy="5" r="2.5"/><circle cx="6" cy="12" r="2.5"/><circle cx="18" cy="19" r="2.5"/><path d="M8.2 10.8l7.6-4.4M8.2 13.2l7.6 4.4"/></svg>
				اشتراک‌گذاری
			</button>
			<button type="button" class="btn" id="mCopy" hidden>
				<svg viewBox="0 0 24 24"><rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3"/></svg>
				کپی
			</button>
		</div>
	</div>
</div>

<div class="modal" id="rModal" hidden>
	<div class="sheet" role="dialog" aria-modal="true" aria-labelledby="rTitle">
		<div class="sheet-head">
			<div class="rh"><b id="rTitle">فیش واریزی</b><small id="rSub"></small></div>
			<button type="button" class="ic" id="rClose" aria-label="بستن"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg></button>
		</div>
		<div class="sheet-body" id="rBody"></div>
		<div class="sheet-foot" id="rFoot"></div>
	</div>
</div>

<div class="ptr" id="ptr" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M20 11a8 8 0 1 0-2.3 5.7M20 4v7h-7"/></svg></div>

<div class="bs" id="bs" hidden>
	<div class="bs-panel" role="dialog" aria-modal="true">
		<div class="bs-grab"></div>
		<div id="bsBody"></div>
		<button type="button" class="bs-cancel" id="bsCancel">انصراف</button>
	</div>
</div>

<div class="toast" id="toast" role="status" aria-live="polite"><span id="toastMsg"></span><button type="button" id="toastUndo" hidden>بازگردانی</button></div>

<script>window.HNL=<?php echo wp_json_encode( $hnl_config, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_HEX_TAG | JSON_HEX_AMP ); ?>;</script>
<script src="<?php echo esc_url( HNL_ORDERS_URL . 'assets/panel.js?v=' . $hnl_ver ); ?>" defer></script>
</body>
</html>
