import 'dart:convert';
import 'package:dart_frog/dart_frog.dart';
import 'package:picket_api/src/authenticated_route.dart';
import 'package:picket_api/src/shared_read_cache.dart';

/// Sign-up verification channels (email OTP / SMS OTP). Permission
/// (auth.verification.manage), MFA, revision check and audit are enforced by
/// the database functions.
Future<Response> onRequest(RequestContext context) => handleAuthenticated(
  context,
  methods: {HttpMethod.get, HttpMethod.post},
  action: (gateway, token, request) async {
    if (request.method == HttpMethod.get) {
      final query = request.uri.queryParameters;
      final page = int.tryParse(query['historyPage'] ?? '') ?? 0;
      final size = int.tryParse(query['pageSize'] ?? '') ?? 5;
      return Response.json(
        body: await gateway.paymentRpc(
          token,
          'auth_verification_settings_get',
          {
            'p_history_page': page.clamp(0, 100000),
            'p_page_size': size.clamp(1, 50),
          },
        ),
        headers: {'cache-control': 'no-store'},
      );
    }
    final input = jsonDecode(await readLimitedBody(request, 1024));
    if (input is! Map ||
        input.keys.any(
          (k) => !{
            'emailEnabled',
            'smsEnabled',
            'smsDailyLimit',
            'revision',
            'reason',
          }.contains(k),
        ) ||
        input['emailEnabled'] is! bool ||
        input['smsEnabled'] is! bool ||
        input['smsDailyLimit'] is! int ||
        input['revision'] is! int ||
        input['reason'] is! String) {
      throw const FormatException('Invalid verification settings.');
    }
    final saved = await gateway.paymentRpc(
      token,
      'auth_verification_settings_save',
      {
        'p_email': input['emailEnabled'],
        'p_sms': input['smsEnabled'],
        'p_sms_daily_limit': input['smsDailyLimit'],
        'p_revision': input['revision'],
        'p_reason': input['reason'],
      },
    );
    SharedReadCache.invalidateVerification();
    return Response.json(body: saved, headers: {'cache-control': 'no-store'});
  },
);
