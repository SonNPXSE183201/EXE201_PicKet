import 'dart:async';
import 'dart:collection';

/// Monotonic clock used by [TtlCache]; tests inject a fake one.
typedef CacheClock = Duration Function();

final Stopwatch _processClock = Stopwatch()..start();

Duration _monotonicNow() => _processClock.elapsed;

/// Small in-process cache for shared, read-mostly data.
///
/// - Entries live for [ttl]; a [ttl] of zero disables caching.
/// - Concurrent misses for one key share a single load (single-flight).
/// - A failed load is never stored: every waiter sees the error and the next
///   call loads again.
/// - At most [maxEntries] values are kept; expired entries go first, then the
///   oldest ones.
/// - [invalidate]/[clear] also discard loads that are still in flight, so a
///   value read before an admin write is not stored after it.
///
/// The cache lives in one isolate. Other isolates or API instances keep their
/// own copy and may serve the previous value for at most [ttl].
class TtlCache<K, V> {
  TtlCache({required this.ttl, this.maxEntries = 64, CacheClock? clock})
    : assert(maxEntries > 0, 'maxEntries must be positive'),
      _now = clock ?? _monotonicNow;

  final Duration ttl;
  final int maxEntries;
  final CacheClock _now;
  final LinkedHashMap<K, _Entry<V>> _entries = LinkedHashMap<K, _Entry<V>>();
  final Map<K, _Load<V>> _loading = {};

  /// Number of stored values, including expired ones not yet evicted.
  int get length => _entries.length;

  /// Returns the cached value for [key] or loads it with [load].
  Future<V> get(K key, Future<V> Function() load) {
    if (ttl <= Duration.zero) return load();
    final entry = _entries[key];
    if (entry != null) {
      if (entry.expiresAt > _now()) return Future<V>.value(entry.value);
      _entries.remove(key);
    }
    final pending = _loading[key];
    if (pending != null) return pending.future;
    final current = _Load<V>(Future.sync(load));
    _loading[key] = current;
    return current.future.then(
      (value) {
        if (identical(_loading[key], current)) {
          _loading.remove(key);
          _store(key, value);
        }
        return value;
      },
      onError: (Object error, StackTrace stackTrace) {
        if (identical(_loading[key], current)) _loading.remove(key);
        Error.throwWithStackTrace(error, stackTrace);
      },
    );
  }

  /// Drops [key] so the next read loads fresh data.
  void invalidate(K key) {
    _entries.remove(key);
    _loading.remove(key);
  }

  /// Drops every key.
  void clear() {
    _entries.clear();
    _loading.clear();
  }

  void _store(K key, V value) {
    final now = _now();
    _entries.remove(key);
    if (_entries.length >= maxEntries) {
      _entries.removeWhere((_, entry) => entry.expiresAt <= now);
    }
    while (_entries.length >= maxEntries) {
      _entries.remove(_entries.keys.first);
    }
    _entries[key] = _Entry(value, now + ttl);
  }
}

class _Entry<V> {
  const _Entry(this.value, this.expiresAt);
  final V value;
  final Duration expiresAt;
}

class _Load<V> {
  _Load(this.future);
  final Future<V> future;
}
