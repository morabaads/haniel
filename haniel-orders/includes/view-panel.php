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
	'font'     => $hnl_s['font_url'] ? 1 : 0,
	'admin'    => admin_url(),
	'user'     => wp_get_current_user()->display_name,
);

$hnl_ver = HNL_ORDERS_VERSION;
?><!doctype html>
<html lang="fa" dir="rtl">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="robots" content="noindex,nofollow">
<meta name="theme-color" content="<?php echo esc_attr( $hnl_s['accent'] ); ?>">
<title>سفارشات · <?php echo esc_html( $hnl_s['store_name'] ); ?></title>
<?php if ( $hnl_s['font_url'] ) : ?>
<style>@font-face{font-family:HanielFont;src:url(<?php echo esc_url( $hnl_s['font_url'] ); ?>);font-weight:100 900;font-display:swap}</style>
<?php endif; ?>
<style>:root{--ac:<?php echo esc_attr( $hnl_s['accent'] ); ?>}</style>
<link rel="stylesheet" href="<?php echo esc_url( HNL_ORDERS_URL . 'assets/panel.css?v=' . $hnl_ver ); ?>">
</head>
<body class="<?php echo $hnl_s['font_url'] ? 'has-font' : ''; ?>">
<header class="top">
	<div class="wrap">
		<div class="brand">
			<b><?php echo esc_html( $hnl_s['store_name'] ); ?></b>
			<span>مدیریت سفارشات</span>
		</div>
		<div class="top-act">
			<button type="button" class="ic" id="refresh" title="بروزرسانی" aria-label="بروزرسانی">
				<svg viewBox="0 0 24 24"><path d="M20 11a8 8 0 1 0-2.3 5.7M20 4v7h-7"/></svg>
			</button>
			<a class="ic" href="<?php echo esc_url( admin_url() ); ?>" title="پیشخوان" aria-label="پیشخوان">
				<svg viewBox="0 0 24 24"><path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/></svg>
			</a>
		</div>
	</div>
	<div class="wrap">
		<div class="search">
			<svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/></svg>
			<input id="q" type="search" placeholder="جستجو: شماره سفارش، نام، موبایل…" autocomplete="off">
		</div>
	</div>
	<nav class="wrap tabs" id="tabs"></nav>
</header>

<main class="wrap">
	<div class="listhead">
		<label class="chk"><input type="checkbox" id="all"><span></span></label>
		<span id="summary">…</span>
	</div>
	<div id="list" class="list"></div>
	<div class="pager" id="pager"></div>
</main>

<div class="bulk" id="bulk" hidden>
	<div class="wrap">
		<span class="cnt" id="cnt"></span>
		<select id="bulkStatus" aria-label="وضعیت جدید"></select>
		<button type="button" class="btn" id="bulkApply">اعمال</button>
		<button type="button" class="btn pri" id="bulkImg">
			<svg viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="2"/><path d="M21 17l-5-5-8 8"/></svg>
			خروجی تصویر
		</button>
		<button type="button" class="ic" id="bulkClear" title="لغو انتخاب" aria-label="لغو انتخاب">
			<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg>
		</button>
	</div>
</div>

<div class="modal" id="modal" hidden>
	<div class="sheet">
		<div class="sheet-head">
			<b id="mTitle">خروجی تصویر</b>
			<label class="sw" id="mergeWrap"><input type="checkbox" id="merge"> همه در یک تصویر</label>
			<button type="button" class="ic" id="mClose" aria-label="بستن"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg></button>
		</div>
		<div class="sheet-body" id="mBody"></div>
		<div class="sheet-foot">
			<button type="button" class="btn pri" id="mSave">دانلود</button>
			<button type="button" class="btn" id="mShare" hidden>اشتراک‌گذاری</button>
			<button type="button" class="btn" id="mCopy" hidden>کپی</button>
		</div>
	</div>
</div>

<div class="toast" id="toast" role="status" aria-live="polite"></div>

<script>window.HNL=<?php echo wp_json_encode( $hnl_config, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_HEX_TAG | JSON_HEX_AMP ); ?>;</script>
<script src="<?php echo esc_url( HNL_ORDERS_URL . 'assets/panel.js?v=' . $hnl_ver ); ?>" defer></script>
</body>
</html>
