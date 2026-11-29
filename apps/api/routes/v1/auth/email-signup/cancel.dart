import 'dart:io';

import 'package:dart_frog/dart_frog.dart';
import 'package:picket_api/src/admin_service.dart';
import 'package:picket_api/src/authenticated_route.dart';
import 'package:picket_api/src/email_signup.dart';

/// `POST /v1/auth/email-signup/cancel` with the user's own bearer token: the
/// user left the create-password step of an email sign-up, so the account that
/// Supabase created when the code was sent is deleted while it is still
/// pending. Finished accounts are left untouched (`{"deleted": false}`).
Future<Response> onRequest(RequestContext context) => handleAuthenticated(
  context,
  methods: {HttpMethod.post},
  maxContentLength: 1024,
  action: (gateway, accessToken, request) async {
    final userId = await gateway.authenticate(accessToken);
    final store = AdminService(gateway.config);
    try {
      final body = await EmailSignupService(
        store,
        Platform.environment,
      ).cancel(userId);
      return Response.json(body: body, headers: {'cache-control': 'no-store'});
    } finally {
      store.close();
    }
  },
);
