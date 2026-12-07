import 'dart:convert';
import 'package:dart_frog/dart_frog.dart';
import 'package:picket_api/src/authenticated_route.dart';
import 'package:picket_api/src/backup_contract.dart';

/// Database backups. GET returns the settings, change history and recent
/// runs; POST `settings` saves the schedule and retention, `run` queues a
/// backup now. The admin worker on the VPS performs the runs.
Future<Response> onRequest(RequestContext context) => handleAuthenticated(
  context,
  methods: {HttpMethod.get, HttpMethod.post},
  action: (gateway, token, request) async {
    if (request.method == HttpMethod.get) {
      return Response.json(
        body: await gateway.paymentRpc(token, 'backup_settings_get', {}),
        headers: {'cache-control': 'no-store'},
      );
    }
    final command = parseBackupCommand(
      jsonDecode(await readLimitedBody(request, 2048)),
    );
    return Response.json(
      body: await gateway.paymentRpc(
        token,
        command.function,
        command.arguments,
      ),
      headers: {'cache-control': 'no-store'},
    );
  },
);
