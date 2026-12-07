import 'package:dart_frog/dart_frog.dart';
import 'package:http/http.dart' as http;
import 'package:picket_api/src/authenticated_route.dart';
import 'package:picket_api/src/receipt_ai_ocr.dart';

/// Reads one receipt image with Gemini, synchronously. The image is not
/// stored; see lib/src/receipt_ai_ocr.dart.
Future<Response> onRequest(RequestContext context) => handleAuthenticated(
  context,
  methods: {HttpMethod.post},
  maxContentLength: receiptAiMaxBodyBytes,
  action: (gateway, token, request) async {
    final input = ReceiptAiRequest.parse(
      await readLimitedBody(request, receiptAiMaxBodyBytes),
    );
    final client = http.Client();
    try {
      final outcome = await ReceiptAiOcrService(
        store: GatewayReceiptAiScanStore(gateway, token),
        reader: GeminiReceiptReader(client: client),
      ).scan(input);
      return Response.json(statusCode: outcome.statusCode, body: outcome.body);
    } finally {
      client.close();
    }
  },
);
