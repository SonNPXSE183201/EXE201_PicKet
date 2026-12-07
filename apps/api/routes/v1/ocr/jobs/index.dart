import 'package:dart_frog/dart_frog.dart';
import 'package:picket_api/src/authenticated_route.dart';

/// The PaddleOCR queue is retired; app builds before automatic Gemini
/// reading still call this route and get a stable code to show.
Future<Response> onRequest(RequestContext context) => handleAuthenticated(
  context,
  methods: HttpMethod.values.toSet(),
  action: (gateway, token, request) async {
    await gateway.authenticate(token);
    return apiError(410, 'OCR_FALLBACK_RETIRED');
  },
);
