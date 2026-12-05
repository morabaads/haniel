<?php
defined( 'WP_UNINSTALL_PLUGIN' ) || exit;

delete_option( 'haniel_orders_settings' );
delete_option( 'haniel_orders_flush' );
