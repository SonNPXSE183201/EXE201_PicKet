import 'dart:convert';
import 'package:dart_frog/dart_frog.dart';
import 'package:picket_api/src/authenticated_route.dart';
import 'package:picket_api/src/landing_release_contract.dart';

/// Landing APK publishing. GET pages the releases (newest first); POST
/// `create` returns a signed upload URL for the browser, `submit` queues the
/// worker verification, `publish`/`rollback` queue a publish job. Permission
/// (release.landing.publish), MFA, state checks and audit are enforced by the
/// database functions; the APK itself is verified by the admin worker.
Future<Response> onRequest(RequestContext context) => handleAuthenticated(
  context,
  methods: {HttpMethod.get, HttpMethod.post},
  action: (gateway, token, request) async {
    if (request.method == HttpMethod.get) {
      final query = request.uri.queryParameters;
      final page = int.tryParse(query['page'] ?? '') ?? 0;
      final size = int.tryParse(query['pageSize'] ?? '') ?? 5;
      return Response.json(
        body: await gateway.paymentRpc(token, 'landing_release_list', {
          'p_page': page.clamp(0, 100000),
          'p_page_size': size.clamp(1, 50),
        }),
        headers: {'cache-control': 'no-store'},
      );
    }
    final command = parseLandingReleaseCommand(
      jsonDecode(await readLimitedBody(request, 4096)),
    );
    final result = await gateway.paymentRpc(
      token,
      command.function,
      command.arguments,
    );
    if (command.action != 'create') {
      return Response.json(
        body: result,
        headers: {'cache-control': 'no-store'},
      );
    }
    final path = landingUploadPath(result);
    return Response.json(
      body: {
        'id': result['id'],
        'uploadUrl': await gateway.signLandingUpload(token, path),
      },
      headers: {'cache-control': 'no-store'},
    );
  },
);
