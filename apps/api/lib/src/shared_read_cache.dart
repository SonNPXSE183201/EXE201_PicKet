import 'package:picket_api/src/ttl_cache.dart';

/// Short-lived, per-isolate caches for data that is identical for every
/// caller (or every guest) and changes only through admin writes.
///
/// Only shared reads are cached here, never anything derived from a caller's
/// token. Admin routes that change the data call the matching `invalidate*`
/// helper, so the change is visible immediately on the isolate that handled
/// the write; other isolates and instances catch up within the TTL.
abstract final class SharedReadCache {
  /// Guest answer of `forecast_settings_public` (signed-in callers are not
  /// cached: their `allowed`/`scenario` depend on their plan).
  static final forecastGuest = TtlCache<String, Map<String, dynamic>>(
    ttl: const Duration(seconds: 30),
    maxEntries: 1,
  );

  /// `auth_verification_public`: sign-up channels chosen by admins.
  static final verificationPublic = TtlCache<String, Map<String, dynamic>>(
    ttl: const Duration(seconds: 30),
    maxEntries: 1,
  );

  /// Guest announcement feed keyed by channel, version code and locale.
  static final announcementsGuest = TtlCache<String, Map<String, dynamic>>(
    ttl: const Duration(seconds: 30),
    maxEntries: 128,
  );

  /// In-app updater policy keyed by channel (`play`/`apk`).
  static final releasePolicy = TtlCache<String, Map<String, dynamic>?>(
    ttl: const Duration(seconds: 60),
    maxEntries: 4,
  );

  /// Landing page release manifest.
  static final landingRelease = TtlCache<String, Map<String, dynamic>?>(
    ttl: const Duration(seconds: 60),
    maxEntries: 1,
  );

  static const singleKey = 'value';

  static void invalidateForecast() => forecastGuest.clear();

  static void invalidateVerification() => verificationPublic.clear();

  static void invalidateAnnouncements() => announcementsGuest.clear();

  /// Release registry or landing publishing changed.
  static void invalidateReleases() {
    releasePolicy.clear();
    landingRelease.clear();
  }

  /// Used by tests to start from an empty state.
  static void clearAll() {
    invalidateForecast();
    invalidateVerification();
    invalidateAnnouncements();
    invalidateReleases();
  }
}
