import 'dart:async';

import 'package:picket_api/src/ttl_cache.dart';
import 'package:test/test.dart';

void main() {
  late Duration now;
  TtlCache<String, int> cache({
    Duration ttl = const Duration(seconds: 30),
    int maxEntries = 8,
  }) => TtlCache(ttl: ttl, maxEntries: maxEntries, clock: () => now);

  setUp(() => now = Duration.zero);

  test('serves the cached value until the TTL expires', () async {
    final c = cache();
    var loads = 0;
    Future<int> load() async => ++loads;
    expect(await c.get('k', load), 1);
    now = const Duration(seconds: 29);
    expect(await c.get('k', load), 1);
    now = const Duration(seconds: 30);
    expect(await c.get('k', load), 2);
    expect(loads, 2);
  });

  test('concurrent misses share one load', () async {
    final c = cache();
    final gate = Completer<int>();
    var loads = 0;
    Future<int> load() {
      loads++;
      return gate.future;
    }

    final results = Future.wait([
      c.get('k', load),
      c.get('k', load),
      c.get('k', load),
    ]);
    gate.complete(7);
    expect(await results, [7, 7, 7]);
    expect(loads, 1);
    expect(await c.get('k', load), 7);
    expect(loads, 1);
  });

  test('errors reach every waiter and are not cached', () async {
    final c = cache();
    final gate = Completer<int>();
    var loads = 0;
    final first = c.get('k', () {
      loads++;
      return gate.future;
    });
    final second = c.get('k', () async => -1);
    gate.completeError(StateError('upstream down'));
    await expectLater(first, throwsStateError);
    await expectLater(second, throwsStateError);
    expect(c.length, 0);
    expect(await c.get('k', () async => ++loads), 2);
    expect(loads, 2);
  });

  test('a synchronous throw from the loader is not cached', () async {
    final c = cache();
    await expectLater(
      c.get('k', () => throw const FormatException('bad')),
      throwsFormatException,
    );
    expect(await c.get('k', () async => 3), 3);
  });

  test('invalidate and clear force a fresh load', () async {
    final c = cache();
    var loads = 0;
    Future<int> load() async => ++loads;
    await c.get('a', load);
    await c.get('b', load);
    c.invalidate('a');
    expect(await c.get('a', load), 3);
    expect(await c.get('b', load), 2);
    c.clear();
    expect(await c.get('b', load), 4);
  });

  test('a load in flight during invalidation is not stored', () async {
    final c = cache();
    final gate = Completer<int>();
    final stale = c.get('k', () => gate.future);
    c.invalidate('k');
    gate.complete(1);
    expect(await stale, 1);
    expect(await c.get('k', () async => 2), 2);
  });

  test('keeps at most maxEntries, dropping expired then oldest', () async {
    final c = cache(maxEntries: 2);
    await c.get('a', () async => 1);
    now = const Duration(seconds: 10);
    await c.get('b', () async => 2);
    await c.get('c', () async => 3);
    expect(c.length, 2);
    expect(await c.get('a', () async => 10), 10);
    expect(await c.get('c', () async => 30), 3);

    // Both remaining entries expired at 40 s: they are dropped first.
    now = const Duration(seconds: 45);
    await c.get('d', () async => 4);
    expect(c.length, 1);
  });

  test('a zero TTL disables caching', () async {
    final c = cache(ttl: Duration.zero);
    var loads = 0;
    await c.get('k', () async => ++loads);
    await c.get('k', () async => ++loads);
    expect(loads, 2);
    expect(c.length, 0);
  });
}
