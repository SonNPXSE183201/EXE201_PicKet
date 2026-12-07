import 'dart:io';

import 'package:http/http.dart' as http;
import 'package:picket_api/src/api_config.dart';
import 'package:picket_api/src/gemini_learning.dart';
import 'package:picket_api/src/learning_worker.dart';
import 'package:picket_api/src/learning_worker_gateway.dart';

Future<void> main(List<String> arguments) async {
  final once = arguments.contains('--once');
  final client = http.Client();
  try {
    final config = LearningWorkerConfig.fromEnvironment();
    var provider = GeminiLearningAdapter(
      apiKey: config.geminiKey,
      model: config.model,
      client: client,
    );
    final gateway = SupabaseLearningJobGateway(config, client);
    final worker = LearningWorker(
      gateway: gateway,
      explain: (scenarioId, locale) => provider.explain(scenarioId, locale),
    );
    final epoch = DateTime.fromMillisecondsSinceEpoch(0, isUtc: true);
    var nextPrune = epoch;
    var nextProviderCheck = epoch;
    String? providerKey = config.geminiKey;
    var providerModel = config.model;
    do {
      try {
        final now = DateTime.now().toUtc();
        if (!now.isBefore(nextPrune)) {
          await gateway.prune();
          nextPrune = now.add(const Duration(hours: 1));
        }
        if (!now.isBefore(nextProviderCheck)) {
          // A key rotated on the admin web takes effect within a minute.
          nextProviderCheck = now.add(const Duration(minutes: 1));
          final stored = await gateway.providerRuntime();
          final key = stored?.key ?? config.geminiKey;
          final model = stored?.model ?? config.model;
          if (key != providerKey || model != providerModel) {
            provider = GeminiLearningAdapter(
              apiKey: key,
              model: model,
              client: client,
            );
            providerKey = key;
            providerModel = model;
            stdout.writeln('Learning worker provider settings updated.');
          }
        }
        await worker.runOnce();
      } on Object {
        // Never log keys, owner IDs, job bodies or provider responses.
        stderr.writeln('Learning worker cycle unavailable.');
        if (once) exitCode = 1;
      }
      if (!once) await Future<void>.delayed(config.pollInterval);
    } while (!once);
  } on ApiConfigException catch (error) {
    stderr.writeln(error.message);
    exitCode = 64;
  } finally {
    client.close();
  }
}
