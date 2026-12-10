<?php
/**
 * REST API سبک و اختصاصی پنل سفارشات.
 * فقط داده‌های لازم برمی‌گردد تا پاسخ‌ها کوچک و سریع باشند.
 */

defined( 'ABSPATH' ) || exit;

class Haniel_Orders_API {

	const NS = 'haniel-orders/v1';

	public static function register() {
		$perm = array( 'Haniel_Orders', 'can_manage' );

		register_rest_route(
			self::NS,
			'/orders',
			array(
				'methods'             => 'GET',
				'callback'            => array( __CLASS__, 'list_orders' ),
				'permission_callback' => $perm,
			)
		);

		register_rest_route(
			self::NS,
			'/counts',
			array(
				'methods'             => 'GET',
				'callback'            => array( __CLASS__, 'counts' ),
				'permission_callback' => $perm,
			)
		);

		register_rest_route(
			self::NS,
			'/details',
			array(
				'methods'             => 'GET',
				'callback'            => array( __CLASS__, 'details' ),
				'permission_callback' => $perm,
			)
		);

		register_rest_route(
			self::NS,
			'/thumb/(?P<id>\d+)',
			array(
				'methods'             => 'GET',
				'callback'            => array( __CLASS__, 'thumb' ),
				'permission_callback' => $perm,
			)
		);

		register_rest_route(
			self::NS,
			'/status',
			array(
				'methods'             => 'POST',
				'callback'            => array( __CLASS__, 'set_status' ),
				'permission_callback' => $perm,
			)
		);
	}

	/* ------------------------------------------------------------------ */

	private static function statuses() {
		$out = array();
		foreach ( wc_get_order_statuses() as $key => $label ) {
			$out[ 'wc-' === substr( $key, 0, 3 ) ? substr( $key, 3 ) : $key ] = $label;
		}
		return $out;
	}

	private static function clean_status( $status ) {
		$status = sanitize_key( (string) $status );
		if ( 'wc-' === substr( $status, 0, 3 ) ) {
			$status = substr( $status, 3 );
		}
		return array_key_exists( $status, self::statuses() ) ? $status : '';
	}

	/** تبدیل ارقام فارسی/عربی به لاتین برای جستجو. */
	private static function latin_digits( $str ) {
		return strtr(
			$str,
			array(
				'۰' => '0', '۱' => '1', '۲' => '2', '۳' => '3', '۴' => '4',
				'۵' => '5', '۶' => '6', '۷' => '7', '۸' => '8', '۹' => '9',
				'٠' => '0', '١' => '1', '٢' => '2', '٣' => '3', '٤' => '4',
				'٥' => '5', '٦' => '6', '٧' => '7', '٨' => '8', '٩' => '9',
			)
		);
	}

	private static function text( $html ) {
		$text = html_entity_decode( wp_strip_all_tags( (string) $html ), ENT_QUOTES, 'UTF-8' );
		return trim( preg_replace( '/[ \t\x{00A0}]+/u', ' ', $text ) );
	}

	private static function money( $amount, WC_Order $order ) {
		return self::text( wc_price( $amount, array( 'currency' => $order->get_currency() ) ) );
	}

	private static function hpos() {
		return class_exists( '\Automattic\WooCommerce\Utilities\OrderUtil' )
			&& \Automattic\WooCommerce\Utilities\OrderUtil::custom_orders_table_usage_is_enabled();
	}

	private static function no_cache( $data ) {
		$res = rest_ensure_response( $data );
		$res->header( 'Cache-Control', 'no-store, private' );
		return $res;
	}

	/* ---------------- تشخیص فیش واریزی ---------------- */

	const IMG_RE    = '~^https?://[^\s"\'<>]+\.(?:jpe?g|png|webp|gif|bmp|heic|heif)(?:\?[^\s"\'<>]*)?$~i';
	const IMG_ANY   = '~https?://[^\s"\'<>,]+\.(?:jpe?g|png|webp|gif|bmp|heic|heif)~i';
	const ID_KEY_RE = '~receipt|reciept|fish|fiche|resid|rasid|upload|attach|file|image|photo|pic|shetab|westaweb|فیش|رسید~iu';
	const C2C_RE    = '~shetab|card|kart|c2c|bacs|فیش|رسید|کارت~iu';

	private static function receipt_keys() {
		$raw = (string) Haniel_Orders::settings()['receipt_key'];
		return array_values( array_filter( array_map( 'trim', explode( ',', $raw ) ) ) );
	}

	/**
	 * جمع‌آوری تصویرهای موجود در مقدار یک متا (رشته، آرایه، JSON یا شناسهٔ پیوست).
	 */
	private static function collect( $v, $id_ok, &$found, $depth = 0 ) {
		if ( $depth > 4 || count( $found ) >= 3 ) {
			return;
		}
		if ( is_object( $v ) ) {
			$v = get_object_vars( $v );
		}
		if ( is_array( $v ) ) {
			// فیلدهای متنی (مثل شماره پیگیری) هرگز به‌عنوان شناسهٔ تصویر خوانده نمی‌شوند.
			if ( isset( $v['type'] ) && 'text' === $v['type'] ) {
				return;
			}
			if ( isset( $v['field_id'] ) && isset( self::shetab_text_fields()[ (string) $v['field_id'] ] ) ) {
				return;
			}
			foreach ( $v as $k => $x ) {
				if ( is_string( $k ) && isset( self::shetab_text_fields()[ $k ] ) ) {
					continue;
				}
				$ok = $id_ok || ( is_string( $k ) && preg_match( self::ID_KEY_RE, $k ) );
				self::collect( $x, $ok, $found, $depth + 1 );
			}
			return;
		}
		if ( is_int( $v ) || ( is_string( $v ) && ctype_digit( $v ) && strlen( $v ) < 10 ) ) {
			if ( $id_ok && (int) $v > 0 && wp_attachment_is_image( (int) $v ) ) {
				$found[] = (int) $v;
			}
			return;
		}
		if ( ! is_string( $v ) ) {
			return;
		}
		$v = trim( $v );
		if ( '' === $v || false === strpos( $v, 'http' ) && '{' !== $v[0] && '[' !== $v[0] ) {
			return;
		}
		if ( '{' === $v[0] || '[' === $v[0] ) {
			$j = json_decode( $v, true );
			if ( null !== $j ) {
				self::collect( $j, $id_ok, $found, $depth + 1 );
				return;
			}
		}
		if ( preg_match( self::IMG_RE, $v ) ) {
			$found[] = $v;
		} elseif ( $id_ok && preg_match_all( self::IMG_ANY, $v, $mm ) ) {
			foreach ( $mm[0] as $u ) {
				$found[] = $u;
			}
		}
	}

	/**
	 * فیلدهای متنی افزونهٔ کارت‌به‌کارت «شتاب» (مثل شماره پیگیری) از تنظیمات خودش.
	 *
	 * @return array field_id => label
	 */
	private static function shetab_text_fields() {
		static $fields = null;
		if ( null !== $fields ) {
			return $fields;
		}
		$fields = array();
		$opt    = get_option( 'woocommerce_shetab_fields' );
		if ( is_array( $opt ) ) {
			foreach ( $opt as $row ) {
				if ( is_array( $row ) && ! empty( $row['field_id'] ) && ( empty( $row['field_type'] ) || 'text' === $row['field_type'] ) ) {
					$fields[ (string) $row['field_id'] ] = ! empty( $row['field_label'] ) ? (string) $row['field_label'] : (string) $row['field_id'];
				}
			}
		}
		return $fields;
	}

	private static function flat_text( $v, &$out, $depth = 0 ) {
		if ( $depth > 3 ) {
			return;
		}
		if ( is_array( $v ) ) {
			foreach ( $v as $x ) {
				self::flat_text( $x, $out, $depth + 1 );
			}
		} elseif ( is_scalar( $v ) && '' !== trim( (string) $v ) ) {
			$out[] = self::text( $v );
		}
	}

	/** مقدار یک فیلد شتاب در متاها: کلید هم‌نام (با یا بدون پیشوند) یا داخل آرایه‌ای از داده‌های شتاب. */
	private static function field_values( $key, $value, $fid ) {
		$k = strtolower( $key );
		$f = strtolower( $fid );
		$vendor = (bool) preg_match( '~shetab|westaweb~i', $key );
		if ( ltrim( $k, '_' ) === ltrim( $f, '_' ) || ( $vendor && substr( $k, -strlen( $f ) - 1 ) === '_' . $f ) ) {
			return $value;
		}
		if ( is_array( $value ) && $vendor ) {
			if ( array_key_exists( $fid, $value ) ) {
				return $value[ $fid ];
			}
			foreach ( $value as $row ) {
				if ( is_array( $row ) && isset( $row['field_id'] ) && (string) $row['field_id'] === (string) $fid ) {
					return isset( $row['values'] ) ? $row['values'] : ( isset( $row['value'] ) ? $row['value'] : null );
				}
			}
		}
		return null;
	}

	/** اطلاعات متنی واریز (شماره پیگیری و…) برای سفارش‌های شتاب. */
	private static function payinfo( WC_Order $o ) {
		$fields = self::shetab_text_fields();
		if ( ! $fields ) {
			return array();
		}
		$info = array();
		foreach ( $fields as $fid => $label ) {
			$vals = array();
			foreach ( $o->get_meta_data() as $m ) {
				$d = $m->get_data();
				$v = self::field_values( (string) $d['key'], $d['value'], $fid );
				if ( null !== $v ) {
					self::flat_text( $v, $vals );
				}
			}
			$vals = array_values( array_unique( array_filter( $vals ) ) );
			if ( $vals ) {
				$info[] = array(
					'label' => self::text( $label ),
					'value' => implode( ' ، ', array_slice( $vals, 0, 5 ) ),
				);
			}
		}
		return $info;
	}

	/** فیش‌های یک سفارش از روی متاها (بدون کوئری اضافه؛ متاها همراه سفارش بارگذاری شده‌اند). */
	private static function receipts( WC_Order $o ) {
		$keys  = self::receipt_keys();
		$texts = array_keys( self::shetab_text_fields() );
		$found = array();
		foreach ( $o->get_meta_data() as $m ) {
			$d   = $m->get_data();
			$key = (string) $d['key'];
			if ( $keys && ! in_array( $key, $keys, true ) ) {
				continue;
			}
			if ( ! $keys && in_array( ltrim( $key, '_' ), $texts, true ) ) {
				continue; // فیلد متنی شتاب است، نه تصویر.
			}
			$id_ok = $keys || preg_match( self::ID_KEY_RE, $key );
			self::collect( $d['value'], $id_ok, $found );
			if ( count( $found ) >= 3 ) {
				break;
			}
		}
		return self::receipt_urls( $found );
	}

	private static function receipt_urls( array $found ) {
		$urls = array();
		foreach ( array_slice( $found, 0, 3 ) as $f ) {
			$u = is_int( $f ) ? wp_get_attachment_url( $f ) : $f;
			if ( $u ) {
				$urls[] = esc_url_raw( $u );
			}
		}
		return array_values( array_unique( $urls ) );
	}

	/**
	 * تصویرهایی که مستقیماً به سفارش پیوست شده‌اند؛ برای کل صفحه فقط یک کوئری.
	 */
	private static function attached_receipts( array $order_ids ) {
		global $wpdb;
		$order_ids = array_filter( array_map( 'absint', $order_ids ) );
		if ( ! $order_ids ) {
			return array();
		}
		$in   = implode( ',', $order_ids );
		$rows = $wpdb->get_results( "SELECT ID, post_parent FROM {$wpdb->posts} WHERE post_type = 'attachment' AND post_mime_type LIKE 'image/%' AND post_parent IN ($in) ORDER BY ID DESC LIMIT 200" ); // phpcs:ignore WordPress.DB.PreparedSQL
		$map  = array();
		foreach ( (array) $rows as $r ) {
			$map[ (int) $r->post_parent ][] = (int) $r->ID;
		}
		if ( $map ) {
			update_meta_cache( 'post', wp_list_pluck( $rows, 'ID' ) );
		}
		foreach ( $map as $oid => $ids ) {
			$map[ $oid ] = self::receipt_urls( $ids );
		}
		return $map;
	}

	private static function brief( WC_Order $o ) {
		$name = trim( $o->get_formatted_billing_full_name() );
		if ( '' === $name ) {
			$name = trim( $o->get_formatted_shipping_full_name() );
		}
		$phone = $o->get_billing_phone();
		if ( '' === $phone && method_exists( $o, 'get_shipping_phone' ) ) {
			$phone = $o->get_shipping_phone();
		}
		$city    = $o->get_shipping_city() ? $o->get_shipping_city() : $o->get_billing_city();
		$created = $o->get_date_created();

		return array(
			'id'     => $o->get_id(),
			'number' => (string) $o->get_order_number(),
			'status' => $o->get_status(),
			'date'   => $created ? $created->getTimestamp() : 0,
			'name'   => $name,
			'phone'  => $phone,
			'city'   => $city,
			'total'  => self::money( $o->get_total(), $o ),
			'items'    => $o->get_item_count(),
			'edit'     => $o->get_edit_order_url(),
			'payment'  => self::text( $o->get_payment_method_title() ),
			'c2c'      => (bool) preg_match( self::C2C_RE, $o->get_payment_method() . ' ' . $o->get_payment_method_title() ),
			'receipts' => self::receipts( $o ),
			'payinfo'  => self::payinfo( $o ),
		);
	}

	/* ------------------------------------------------------------------ */

	public static function list_orders( WP_REST_Request $req ) {
		$per_page = max( 5, min( 100, (int) Haniel_Orders::settings()['per_page'] ) );
		$page     = max( 1, (int) $req->get_param( 'page' ) );
		$status   = self::clean_status( $req->get_param( 'status' ) );
		$search   = trim( self::latin_digits( sanitize_text_field( (string) $req->get_param( 'search' ) ) ) );

		$args = array(
			'type'     => 'shop_order',
			'limit'    => $per_page,
			'page'     => $page,
			'paginate' => true,
			'orderby'  => 'date',
			'order'    => 'DESC',
		);
		if ( $status ) {
			$args['status'] = array( 'wc-' . $status );
		}

		if ( '' !== $search ) {
			$search = ltrim( $search, '#' );
			if ( self::hpos() ) {
				$args['s'] = $search;
			} else {
				$ids              = function_exists( 'wc_order_search' ) ? wc_order_search( $search ) : array();
				$args['post__in'] = $ids ? array_map( 'absint', $ids ) : array( 0 );
			}
		}

		$result = wc_get_orders( $args );
		$orders = array();
		foreach ( $result->orders as $order ) {
			if ( $order instanceof WC_Order ) {
				$orders[] = self::brief( $order );
			}
		}

		// حالت خودکار: اگر فیشی در متاها نبود، تصویرهای پیوست‌شده به سفارش (یک کوئری برای کل صفحه).
		if ( ! self::receipt_keys() ) {
			$missing = array();
			foreach ( $orders as $o ) {
				if ( ! $o['receipts'] ) {
					$missing[] = $o['id'];
				}
			}
			$att = self::attached_receipts( $missing );
			foreach ( $orders as $i => $o ) {
				if ( ! empty( $att[ $o['id'] ] ) ) {
					$orders[ $i ]['receipts'] = $att[ $o['id'] ];
				}
			}
		}

		return self::no_cache(
			array(
				'orders' => $orders,
				'total'  => (int) $result->total,
				'pages'  => max( 1, (int) $result->max_num_pages ),
				'page'   => $page,
			)
		);
	}

	public static function counts() {
		$counts = array();
		$all    = 0;
		foreach ( array_keys( self::statuses() ) as $status ) {
			$counts[ $status ] = (int) wc_orders_count( $status );
			$all              += $counts[ $status ];
		}
		$counts['all'] = $all;
		return self::no_cache( $counts );
	}

	public static function details( WP_REST_Request $req ) {
		$ids = array_filter( array_map( 'absint', explode( ',', (string) $req->get_param( 'ids' ) ) ) );
		$ids = array_slice( array_unique( $ids ), 0, 50 );

		$inc_tax = 'incl' === get_option( 'woocommerce_tax_display_cart' );
		$out     = array();

		foreach ( $ids as $id ) {
			$o = wc_get_order( $id );
			if ( ! $o instanceof WC_Order || $o instanceof WC_Order_Refund ) {
				continue;
			}

			$ship    = $o->has_shipping_address();
			$country = $ship ? $o->get_shipping_country() : $o->get_billing_country();
			$state   = $ship ? $o->get_shipping_state() : $o->get_billing_state();
			$states  = $country ? WC()->countries->get_states( $country ) : array();
			if ( is_array( $states ) && isset( $states[ $state ] ) ) {
				$state = $states[ $state ];
			}

			$billing_name  = trim( $o->get_formatted_billing_full_name() );
			$shipping_name = $ship ? trim( $o->get_formatted_shipping_full_name() ) : '';
			$billing_phone = $o->get_billing_phone();
			$ship_phone    = method_exists( $o, 'get_shipping_phone' ) ? $o->get_shipping_phone() : '';

			$items = array();
			foreach ( $o->get_items() as $item ) {
				/** @var WC_Order_Item_Product $item */
				$meta = array();
				foreach ( $item->get_formatted_meta_data() as $m ) {
					$meta[] = self::text( $m->display_key ) . ': ' . self::text( $m->display_value );
				}
				$sku     = '';
				$img_id  = 0;
				$product = is_callable( array( $item, 'get_product' ) ) ? $item->get_product() : null;
				if ( $product ) {
					$sku    = (string) $product->get_sku();
					$img_id = (int) $product->get_image_id(); // متغیرها در صورت نبود تصویر، تصویر والد را برمی‌گردانند.
				}
				$img = $img_id ? wp_get_attachment_image_url( $img_id, 'thumbnail' ) : '';
				$items[] = array(
					'name'  => self::text( $item->get_name() ),
					'meta'  => $meta,
					'sku'   => $sku,
					'img'   => $img ? $img : '',
					'imgid' => $img ? $img_id : 0,
					'qty'   => (float) $item->get_quantity(),
					'price' => self::money( $o->get_item_subtotal( $item, $inc_tax ), $o ),
					'total' => self::money( $o->get_line_subtotal( $item, $inc_tax ), $o ),
				);
			}

			$totals = array();
			foreach ( $o->get_order_item_totals() as $key => $row ) {
				$totals[] = array(
					'key'   => (string) $key,
					'label' => preg_replace( '/[\s:：]+$/u', '', self::text( $row['label'] ) ),
					'value' => self::text( $row['value'] ),
				);
			}

			$created = $o->get_date_created();
			$out[]   = array(
				'id'        => $o->get_id(),
				'number'    => (string) $o->get_order_number(),
				'status'    => $o->get_status(),
				'date'      => $created ? $created->getTimestamp() : 0,
				'name'      => '' !== $billing_name ? $billing_name : $shipping_name,
				'phone'     => '' !== $billing_phone ? $billing_phone : $ship_phone,
				'email'     => $o->get_billing_email(),
				'receiver'  => ( $shipping_name && $shipping_name !== $billing_name ) ? $shipping_name : '',
				'rphone'    => ( $ship_phone && $ship_phone !== $billing_phone ) ? $ship_phone : '',
				'address'   => array(
					'state'    => self::text( $state ),
					'city'     => $ship ? $o->get_shipping_city() : $o->get_billing_city(),
					'line'     => trim(
						( $ship ? $o->get_shipping_address_1() : $o->get_billing_address_1() ) . ' ' .
						( $ship ? $o->get_shipping_address_2() : $o->get_billing_address_2() )
					),
					'postcode' => $ship ? $o->get_shipping_postcode() : $o->get_billing_postcode(),
				),
				'items'     => $items,
				'totals'    => $totals,
				'shipping'  => self::text( $o->get_shipping_method() ),
				'note'      => self::text( $o->get_customer_note() ),
			);
		}

		return self::no_cache( array( 'orders' => $out ) );
	}

	/**
	 * پشتیبان برای تصویر محصول وقتی آدرس اصلی (مثلاً CDN) اجازهٔ استفاده در بوم را نمی‌دهد.
	 * فایل کوچک بندانگشتی مستقیم از دیسک خوانده می‌شود؛ بدون پردازش تصویر.
	 */
	public static function thumb( WP_REST_Request $req ) {
		$id = absint( $req['id'] );
		if ( ! $id || 'attachment' !== get_post_type( $id ) || ! wp_attachment_is_image( $id ) ) {
			return new WP_Error( 'haniel_no_image', 'تصویر یافت نشد.', array( 'status' => 404 ) );
		}
		$file = get_attached_file( $id );
		$meta = wp_get_attachment_metadata( $id );
		if ( $file && ! empty( $meta['sizes']['thumbnail']['file'] ) ) {
			$small = path_join( dirname( $file ), $meta['sizes']['thumbnail']['file'] );
			if ( is_readable( $small ) ) {
				$file = $small;
			}
		}
		if ( ! $file || ! is_readable( $file ) ) {
			return new WP_Error( 'haniel_no_image', 'تصویر یافت نشد.', array( 'status' => 404 ) );
		}
		$type = wp_check_filetype( $file );
		if ( empty( $type['type'] ) || 0 !== strpos( $type['type'], 'image/' ) ) {
			return new WP_Error( 'haniel_no_image', 'تصویر یافت نشد.', array( 'status' => 404 ) );
		}
		header( 'Content-Type: ' . $type['type'] );
		header( 'Content-Length: ' . filesize( $file ) );
		header( 'Cache-Control: private, max-age=86400' );
		readfile( $file ); // phpcs:ignore WordPress.WP.AlternativeFunctions
		exit;
	}

	public static function set_status( WP_REST_Request $req ) {
		$status = self::clean_status( $req->get_param( 'status' ) );
		if ( ! $status ) {
			return new WP_Error( 'haniel_bad_status', 'وضعیت نامعتبر است.', array( 'status' => 400 ) );
		}

		$ids = array_filter( array_map( 'absint', (array) $req->get_param( 'ids' ) ) );
		$ids = array_slice( array_unique( $ids ), 0, 100 );

		$updated = array();
		$failed  = array();

		foreach ( $ids as $id ) {
			$o = wc_get_order( $id );
			if ( ! $o instanceof WC_Order || $o instanceof WC_Order_Refund ) {
				$failed[] = $id;
				continue;
			}
			try {
				if ( $o->get_status() !== $status ) {
					$o->update_status( $status, 'تغییر وضعیت از پنل سفارشات.', true );
				}
				$updated[] = self::brief( $o );
			} catch ( Exception $e ) {
				$failed[] = $id;
			}
		}

		return self::no_cache(
			array(
				'updated' => $updated,
				'failed'  => $failed,
			)
		);
	}
}
