<?php
/**
 * صفحه تنظیمات کوچک افزونه (ووکامرس ← پنل سفارشات).
 */

defined( 'ABSPATH' ) || exit;

class Haniel_Orders_Admin {

	public static function boot() {
		add_action( 'admin_menu', array( __CLASS__, 'menu' ), 99 );
		add_action( 'admin_init', array( __CLASS__, 'register' ) );
		add_filter( 'plugin_action_links_' . plugin_basename( HNL_ORDERS_FILE ), array( __CLASS__, 'links' ) );
	}

	public static function menu() {
		add_submenu_page(
			'woocommerce',
			'پنل سبک سفارشات',
			'پنل سفارشات',
			'manage_woocommerce',
			'haniel-orders',
			array( __CLASS__, 'page' )
		);
	}

	public static function links( $links ) {
		array_unshift(
			$links,
			'<a href="' . esc_url( Haniel_Orders::panel_url() ) . '" target="_blank">ورود به پنل</a>',
			'<a href="' . esc_url( admin_url( 'admin.php?page=haniel-orders' ) ) . '">تنظیمات</a>'
		);
		return $links;
	}

	public static function register() {
		register_setting(
			'haniel_orders',
			Haniel_Orders::OPTION,
			array(
				'type'              => 'array',
				'sanitize_callback' => array( __CLASS__, 'sanitize' ),
			)
		);
	}

	public static function sanitize( $input ) {
		$old = Haniel_Orders::settings();
		$d   = Haniel_Orders::defaults();
		$in  = is_array( $input ) ? $input : array();

		$slug = sanitize_title( isset( $in['slug'] ) ? $in['slug'] : '' );
		if ( '' === $slug ) {
			$slug = $d['slug'];
		}

		$accent = sanitize_hex_color( isset( $in['accent'] ) ? $in['accent'] : '' );

		$out = array(
			'slug'        => $slug,
			'store_name'  => sanitize_text_field( isset( $in['store_name'] ) ? $in['store_name'] : '' ),
			'store_phone' => sanitize_text_field( isset( $in['store_phone'] ) ? $in['store_phone'] : '' ),
			'footer_text' => sanitize_text_field( isset( $in['footer_text'] ) ? $in['footer_text'] : '' ),
			'font_url'    => esc_url_raw( isset( $in['font_url'] ) ? $in['font_url'] : '' ),
			'per_page'    => max( 5, min( 100, absint( isset( $in['per_page'] ) ? $in['per_page'] : 20 ) ) ),
			'accent'      => $accent ? $accent : $d['accent'],
			'receipt_key' => sanitize_text_field( isset( $in['receipt_key'] ) ? $in['receipt_key'] : '' ),
		);

		if ( $slug !== $old['slug'] ) {
			update_option( Haniel_Orders::FLUSH_FLAG, 1 );
		}
		return $out;
	}

	public static function page() {
		$s   = Haniel_Orders::settings();
		$opt = Haniel_Orders::OPTION;
		$url = Haniel_Orders::panel_url();
		?>
		<div class="wrap">
			<h1>پنل سبک سفارشات</h1>
			<p>
				آدرس پنل:
				<a href="<?php echo esc_url( $url ); ?>" target="_blank"><code><?php echo esc_html( $url ); ?></code></a>
			</p>
			<form method="post" action="options.php">
				<?php settings_fields( 'haniel_orders' ); ?>
				<table class="form-table" role="presentation">
					<tr>
						<th><label for="hnl-slug">نامک (لینک) پنل</label></th>
						<td>
							<code><?php echo esc_html( trailingslashit( home_url() ) ); ?></code>
							<input id="hnl-slug" name="<?php echo esc_attr( $opt ); ?>[slug]" value="<?php echo esc_attr( $s['slug'] ); ?>" class="regular-text" dir="ltr">
							<p class="description">فقط حروف انگلیسی، عدد و خط تیره.</p>
						</td>
					</tr>
					<tr>
						<th><label for="hnl-name">نام فروشگاه (روی تصویر)</label></th>
						<td><input id="hnl-name" name="<?php echo esc_attr( $opt ); ?>[store_name]" value="<?php echo esc_attr( $s['store_name'] ); ?>" class="regular-text"></td>
					</tr>
					<tr>
						<th><label for="hnl-phone">تلفن فروشگاه (روی تصویر)</label></th>
						<td><input id="hnl-phone" name="<?php echo esc_attr( $opt ); ?>[store_phone]" value="<?php echo esc_attr( $s['store_phone'] ); ?>" class="regular-text"></td>
					</tr>
					<tr>
						<th><label for="hnl-footer">متن پایین تصویر</label></th>
						<td><input id="hnl-footer" name="<?php echo esc_attr( $opt ); ?>[footer_text]" value="<?php echo esc_attr( $s['footer_text'] ); ?>" class="large-text"></td>
					</tr>
					<tr>
						<th><label for="hnl-accent">رنگ اصلی</label></th>
						<td><input id="hnl-accent" type="color" name="<?php echo esc_attr( $opt ); ?>[accent]" value="<?php echo esc_attr( $s['accent'] ); ?>"></td>
					</tr>
					<tr>
						<th><label for="hnl-per">تعداد سفارش در هر صفحه</label></th>
						<td><input id="hnl-per" type="number" min="5" max="100" name="<?php echo esc_attr( $opt ); ?>[per_page]" value="<?php echo esc_attr( $s['per_page'] ); ?>" class="small-text"></td>
					</tr>
					<tr>
						<th><label for="hnl-receipt">کلید متای فیش واریزی (اختیاری)</label></th>
						<td>
							<input id="hnl-receipt" name="<?php echo esc_attr( $opt ); ?>[receipt_key]" value="<?php echo esc_attr( $s['receipt_key'] ); ?>" class="regular-text" dir="ltr" placeholder="_payment_receipt">
							<p class="description">اگر خالی باشد، فیش به‌طور خودکار پیدا می‌شود (هر تصویری که در اطلاعات سفارش ذخیره یا به سفارش پیوست شده باشد). اگر افزونهٔ کارت‌به‌کارت شما فیش را با کلید مشخصی ذخیره می‌کند، آن را اینجا بنویسید (چند کلید را با کاما جدا کنید).</p>
						</td>
					</tr>
					<tr>
						<th><label for="hnl-font">آدرس فایل فونت (اختیاری)</label></th>
						<td>
							<input id="hnl-font" name="<?php echo esc_attr( $opt ); ?>[font_url]" value="<?php echo esc_attr( $s['font_url'] ); ?>" class="large-text" dir="ltr" placeholder="https://example.com/fonts/Vazirmatn.woff2">
							<p class="description">فونت وزیرمتن همراه افزونه است. فقط اگر فونت دیگری می‌خواهید، لینک فایل woff2 آن را از همین سایت وارد کنید.</p>
						</td>
					</tr>
				</table>
				<?php submit_button(); ?>
			</form>
		</div>
		<?php
	}
}
