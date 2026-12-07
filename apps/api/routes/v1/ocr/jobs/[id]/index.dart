import 'package:dart_frog/dart_frog.dart';
import 'package:picket_api/src/authenticated_route.dart';

/// The PaddleOCR queue is retired; see `routes/v1/ocr/jobs/index.dart`.
Future<Response> onRequest(RequestContext context, String id) =>
    handleAuthenticated(
      context,
      methods: HttpMethod.values.toSet(),
      action: (gateway, token, request) async {
        await gateway.authenticate(token);
        return apiError(410, 'OCR_FALLBACK_RETIRED');
      },
    );
