import 'dart:io';

import 'package:dart_frog/dart_frog.dart';
import 'package:picket_api/src/server_isolates.dart';

/// Custom Dart Frog entrypoint: serve on several isolates sharing one port so
/// the API uses more than one CPU core (`API_ISOLATES`, see
/// [apiIsolateCount]).
Future<HttpServer> run(Handler handler, InternetAddress ip, int port) =>
    serveOnIsolates(
      handler,
      ip,
      port,
      isolates: apiIsolateCount(
        Platform.environment,
        Platform.numberOfProcessors,
      ),
    );
