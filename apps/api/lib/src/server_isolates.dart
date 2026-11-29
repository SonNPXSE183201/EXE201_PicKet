import 'dart:async';
import 'dart:io';
import 'dart:isolate';

import 'package:dart_frog/dart_frog.dart';

const maxApiIsolates = 8;
const _closeCommand = 'close';
const _shutdownGrace = Duration(seconds: 10);

/// How many isolates serve HTTP requests.
///
/// `API_ISOLATES` wins (clamped to 1..[maxApiIsolates]). Without it,
/// production uses every processor and other environments use one isolate,
/// because `dart_frog dev` hot reload only reloads the main isolate.
int apiIsolateCount(Map<String, String> environment, int processors) {
  final configured = int.tryParse(environment['API_ISOLATES']?.trim() ?? '');
  final production =
      environment['APP_ENV']?.trim().toLowerCase() == 'production';
  final wanted = configured ?? (production ? processors : 1);
  return wanted.clamp(1, maxApiIsolates);
}

/// Serves [handler] on [isolates] isolates bound to the same port.
///
/// Each worker isolate gets a copy of the handler (its own caches and HTTP
/// clients); the kernel spreads connections across the shared listeners.
/// SIGINT/SIGTERM close every listener, let in-flight requests finish for up
/// to 10 seconds and then exit the process.
Future<HttpServer> serveOnIsolates(
  Handler handler,
  InternetAddress address,
  int port, {
  required int isolates,
}) async {
  final group = await ApiIsolates.start(
    handler,
    address,
    port,
    isolates: isolates,
  );
  stdout.writeln(
    '{"event":"api_listening","port":${group.server.port},'
    '"isolates":$isolates}',
  );
  var closing = false;
  Future<void> close(ProcessSignal signal) async {
    if (closing) return;
    closing = true;
    await group.close().timeout(_shutdownGrace, onTimeout: () {});
    exit(0);
  }

  ProcessSignal.sigint.watch().listen(close);
  if (!Platform.isWindows) ProcessSignal.sigterm.watch().listen(close);
  return group.server;
}

/// The main isolate's server plus the worker isolates sharing its port.
class ApiIsolates {
  ApiIsolates._(this.server);

  static Future<ApiIsolates> start(
    Handler handler,
    InternetAddress address,
    int port, {
    required int isolates,
  }) async {
    final server = await serve(handler, address, port, shared: isolates > 1);
    final group = ApiIsolates._(server);
    try {
      for (var index = 1; index < isolates; index++) {
        group._workers.add(
          await _Worker.spawn(
            _WorkerStart(handler, address, server.port, index),
          ),
        );
      }
    } on Object {
      await group.close();
      rethrow;
    }
    return group;
  }

  final HttpServer server;
  final List<_Worker> _workers = [];

  int get isolates => _workers.length + 1;

  /// Stops accepting connections everywhere, waits for in-flight requests and
  /// for the worker isolates to exit.
  Future<void> close() async {
    await Future.wait([
      ..._workers.map((worker) => worker.close()),
      server.close(),
    ]);
  }
}

class _Worker {
  _Worker._(this._exited, this._failures, this._commands);

  static Future<_Worker> spawn(_WorkerStart start) async {
    final ready = ReceivePort();
    final failures = ReceivePort();
    final exited = ReceivePort();
    final started = Completer<SendPort>();
    failures.listen((error) {
      if (!started.isCompleted) {
        started.completeError(
          StateError('API isolate ${start.index} failed to start: $error'),
        );
      } else {
        stderr.writeln('API isolate ${start.index} error: $error');
      }
    });
    ready.listen((port) {
      if (!started.isCompleted && port is SendPort) started.complete(port);
    });
    final exit = exited.first;
    await Isolate.spawn(
      _workerMain,
      start.withReply(ready.sendPort),
      debugName: 'api-${start.index}',
      onError: failures.sendPort,
      onExit: exited.sendPort,
    );
    try {
      final commands = await Future.any([
        started.future,
        exit.then<SendPort>(
          (_) => throw StateError('API isolate ${start.index} exited.'),
        ),
      ]);
      return _Worker._(exit, failures, commands);
    } on Object {
      failures.close();
      rethrow;
    } finally {
      ready.close();
    }
  }

  final Future<Object?> _exited;
  final ReceivePort _failures;
  final SendPort _commands;

  Future<void> close() async {
    _commands.send(_closeCommand);
    await _exited;
    _failures.close();
  }
}

Future<void> _workerMain(_WorkerStart start) async {
  final server = await serve(
    start.handler,
    start.address,
    start.port,
    shared: true,
  );
  final commands = ReceivePort();
  start.reply!.send(commands.sendPort);
  await commands.firstWhere((message) => message == _closeCommand);
  await server.close();
  Isolate.exit();
}

class _WorkerStart {
  const _WorkerStart(
    this.handler,
    this.address,
    this.port,
    this.index, [
    this.reply,
  ]);

  final Handler handler;
  final InternetAddress address;
  final int port;
  final int index;
  final SendPort? reply;

  _WorkerStart withReply(SendPort reply) =>
      _WorkerStart(handler, address, port, index, reply);
}
