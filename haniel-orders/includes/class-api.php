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
			'items'  => $o->get_item_count(),
			'edit'   => $o->get_edit_order_url(),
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
				$product = is_callable( array( $item, 'get_product' ) ) ? $item->get_product() : null;
				if ( $product ) {
					$sku = (string) $product->get_sku();
				}
				$items[] = array(
					'name'  => self::text( $item->get_name() ),
					'meta'  => $meta,
					'sku'   => $sku,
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
