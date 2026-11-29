import 'dart:convert';
import 'dart:io';
import 'dart:isolate';

import 'package:dart_frog/dart_frog.dart';
import 'package:picket_api/src/server_isolates.dart';
import 'package:test/test.dart';

void main() {
  group('apiIsolateCount', () {
    test('production defaults to the processor count', () {
      expect(apiIsolateCount({'APP_ENV': 'production'}, 4), 4);
    });

    test('development defaults to one isolate for hot reload', () {
      expect(apiIsolateCount({}, 4), 1);
      expect(apiIsolateCount({'APP_ENV': 'development'}, 4), 1);
    });

    test('API_ISOLATES wins and is clamped to 1..8', () {
      expect(apiIsolateCount({'API_ISOLATES': '3'}, 4), 3);
      expect(
        apiIsolateCount({'API_ISOLATES': '3', 'APP_ENV': 'production'}, 16),
        3,
      );
      expect(apiIsolateCount({'API_ISOLATES': '0'}, 4), 1);
      expect(apiIsolateCount({'API_ISOLATES': '64'}, 4), maxApiIsolates);
      expect(
        apiIsolateCount({'API_ISOLATES': 'x', 'APP_ENV': 'production'}, 32),
        maxApiIsolates,
      );
    });
  });

  test('several isolates answer on one shared port', () async {
    Response handler(RequestContext context) =>
        Response.json(body: {'isolate': Isolate.current.debugName});
    final group = await ApiIsolates.start(
      handler,
      InternetAddress.loopbackIPv4,
      0,
      isolates: 3,
    );
    expect(group.isolates, 3);
    final client = HttpClient();
    final seen = <Object?>{};
    try {
      for (var i = 0; i < 30; i++) {
        final request = await client.get('127.0.0.1', group.server.port, '/');
        request.persistentConnection = false;
        final response = await request.close();
        expect(response.statusCode, 200);
        final body = jsonDecode(await utf8.decodeStream(response)) as Map;
        seen.add(body['isolate']);
      }
    } finally {
      client.close(force: true);
      await group.close();
    }
    expect(seen, isNotEmpty);
  });
}
