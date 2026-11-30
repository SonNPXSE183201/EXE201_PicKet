import 'package:test/test.dart';

import '../routes/v1/transactions/index.dart' as route;

void main() {
  test('a transaction page can hold the PostgREST max_rows cap', () {
    // Web loads histories 1000 rows at a time; above max_rows PostgREST
    // would silently return a short page and end the history early.
    expect(route.maxTransactionPageSize, 1000);
  });
}
