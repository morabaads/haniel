<?php
/**
 * Plugin Name:       پنل سبک سفارشات (Haniel Orders)
 * Description:       صفحه‌ای مستقل، سبک و سریع فقط برای مدیریت سفارش‌های ووکامرس: تغییر وضعیت تکی/گروهی و خروجی تصویری فوری از سفارش‌ها (ساخت تصویر کاملاً در مرورگر).
 * Version:           1.0.0
 * Requires at least: 5.8
 * Requires PHP:      7.4
 * Requires Plugins:  woocommerce
 * WC requires at least: 6.0
 * Author:            Haniel
 * License:           GPL-2.0-or-later
 * Text Domain:       haniel-orders
 */

defined( 'ABSPATH' ) || exit;

define( 'HNL_ORDERS_VERSION', '1.0.0' );
define( 'HNL_ORDERS_FILE', __FILE__ );
define( 'HNL_ORDERS_DIR', plugin_dir_path( __FILE__ ) );
define( 'HNL_ORDERS_URL', plugin_dir_url( __FILE__ ) );

final class Haniel_Orders {

	const OPTION     = 'haniel_orders_settings';
	const FLUSH_FLAG = 'haniel_orders_flush';
	const QUERY_VAR  = 'haniel_orders';

	/** @var array|null */
	private static $settings = null;

	public static function boot() {
		add_action( 'before_woocommerce_init', array( __CLASS__, 'declare_compat' ) );
		add_action( 'init', array( __CLASS__, 'add_rewrite' ) );
		add_filter( 'query_vars', array( __CLASS__, 'query_vars' ) );
		// parse_request: پیش از اجرای کوئری اصلی و قالب سایت؛ هیچ چیز اضافه‌ای بارگذاری نمی‌شود.
		add_action( 'parse_request', array( __CLASS__, 'maybe_render' ), 1 );
		add_action( 'rest_api_init', array( __CLASS__, 'rest' ) );

		if ( is_admin() ) {
			require_once HNL_ORDERS_DIR . 'includes/class-admin.php';
			Haniel_Orders_Admin::boot();
		}
	}

	public static function declare_compat() {
		if ( class_exists( '\Automattic\WooCommerce\Utilities\FeaturesUtil' ) ) {
			\Automattic\WooCommerce\Utilities\FeaturesUtil::declare_compatibility( 'custom_order_tables', HNL_ORDERS_FILE, true );
		}
	}

	public static function defaults() {
		return array(
			'slug'        => 'orders-panel',
			'store_name'  => get_bloginfo( 'name' ),
			'store_phone' => '',
			'footer_text' => 'با تشکر از خرید شما',
			'font_url'    => '',
			'per_page'    => 20,
			'accent'      => '#18181b',
			'receipt_key' => '',
		);
	}

	public static function settings() {
		if ( null === self::$settings ) {
			$saved          = get_option( self::OPTION, array() );
			self::$settings = wp_parse_args( is_array( $saved ) ? $saved : array(), self::defaults() );
		}
		return self::$settings;
	}

	public static function capability() {
		return apply_filters( 'haniel_orders_capability', 'edit_shop_orders' );
	}

	public static function can_manage() {
		return current_user_can( self::capability() );
	}

	public static function add_rewrite() {
		$slug = self::settings()['slug'];
		add_rewrite_rule( '^' . preg_quote( $slug, '#' ) . '/?$', 'index.php?' . self::QUERY_VAR . '=1', 'top' );

		if ( get_option( self::FLUSH_FLAG ) ) {
			delete_option( self::FLUSH_FLAG );
			flush_rewrite_rules( false );
		}
	}

	public static function query_vars( $vars ) {
		$vars[] = self::QUERY_VAR;
		return $vars;
	}

	public static function panel_url() {
		if ( get_option( 'permalink_structure' ) ) {
			return home_url( user_trailingslashit( self::settings()['slug'] ) );
		}
		return add_query_arg( self::QUERY_VAR, '1', home_url( '/' ) );
	}

	/**
	 * @param WP $wp
	 */
	public static function maybe_render( $wp ) {
		if ( empty( $wp->query_vars[ self::QUERY_VAR ] ) ) {
			return;
		}
		// مانیفست نصب روی گوشی (بدون اطلاعات حساس؛ مرورگر آن را بدون کوکی درخواست می‌کند).
		if ( isset( $_GET['hnl_manifest'] ) ) { // phpcs:ignore WordPress.Security.NonceVerification
			self::manifest();
			exit;
		}
		if ( ! function_exists( 'WC' ) ) {
			wp_die( 'ووکامرس فعال نیست.', '', array( 'response' => 503 ) );
		}
		if ( ! is_user_logged_in() ) {
			wp_safe_redirect( wp_login_url( self::panel_url() ) );
			exit;
		}
		if ( ! self::can_manage() ) {
			wp_die( 'شما دسترسی به پنل سفارشات ندارید.', '', array( 'response' => 403 ) );
		}

		nocache_headers();
		header( 'Content-Type: text/html; charset=utf-8' );
		header( 'X-Robots-Tag: noindex, nofollow' );
		header( 'X-Frame-Options: SAMEORIGIN' );
		header( 'Referrer-Policy: same-origin' );

		require HNL_ORDERS_DIR . 'includes/view-panel.php';
		exit;
	}

	private static function manifest() {
		$s     = self::settings();
		$url   = self::panel_url();
		$path  = wp_parse_url( $url, PHP_URL_PATH );
		$icons = HNL_ORDERS_URL . 'assets/icons/';
		header( 'Content-Type: application/manifest+json; charset=utf-8' );
		header( 'Cache-Control: public, max-age=86400' );
		echo wp_json_encode(
			array(
				'name'             => 'سفارشات · ' . $s['store_name'],
				'short_name'       => 'سفارشات',
				'start_url'        => $url,
				'scope'            => $path ? $path : '/',
				'display'          => 'standalone',
				'orientation'      => 'portrait',
				'background_color' => '#fafafa',
				'theme_color'      => '#ffffff',
				'dir'              => 'rtl',
				'lang'             => 'fa',
				'icons'            => array(
					array( 'src' => $icons . 'icon-192.png', 'sizes' => '192x192', 'type' => 'image/png' ),
					array( 'src' => $icons . 'icon-512.png', 'sizes' => '512x512', 'type' => 'image/png' ),
					array( 'src' => $icons . 'icon-maskable-512.png', 'sizes' => '512x512', 'type' => 'image/png', 'purpose' => 'maskable' ),
				),
			),
			JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES
		);
	}

	public static function rest() {
		require_once HNL_ORDERS_DIR . 'includes/class-api.php';
		Haniel_Orders_API::register();
	}

	public static function activate() {
		self::add_rewrite();
		flush_rewrite_rules( false );
	}

	public static function deactivate() {
		flush_rewrite_rules( false );
	}
}

register_activation_hook( __FILE__, array( 'Haniel_Orders', 'activate' ) );
register_deactivation_hook( __FILE__, array( 'Haniel_Orders', 'deactivate' ) );

Haniel_Orders::boot();
