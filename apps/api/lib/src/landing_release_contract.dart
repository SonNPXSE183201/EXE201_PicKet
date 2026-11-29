/// Request contract for `/v1/admin/landing-releases` (landing APK publishing).
///
/// The browser only declares the file size and the release notes; version,
/// versionCode, size and SHA-256 are recomputed by the admin worker.
library;

/// Largest APK accepted (matches the storage bucket limit).
const landingApkMaxBytes = 150 * 1024 * 1024;

/// Private bucket that receives admin uploads.
const landingApkBucket = 'landing-apk-uploads';

/// Size of one uploaded part (45 MiB): the Supabase Free plan caps every
/// stored object at 50 MB, so the browser uploads the APK in parts that the
/// admin worker joins before verifying.
const landingApkPartBytes = 45 * 1024 * 1024;

/// Number of parts for a declared size (1–4 for at most 150 MiB).
int landingPartCount(int bytes) =>
    (bytes + landingApkPartBytes - 1) ~/ landingApkPartBytes;

/// Deterministic, zero-padded part object name: `<path>.part000`.
String landingPartPath(String path, int index) =>
    '$path.part${index.toString().padLeft(3, '0')}';

/// Part count returned by `landing_release_create`, checked against the
/// declared size so the API never signs more parts than the database allows.
int landingCreatedPartCount(Map<String, dynamic> created, int bytes) {
  final count = created['partCount'];
  if (count is! int ||
      count != landingPartCount(bytes) ||
      created['partBytes'] != landingApkPartBytes) {
    throw const FormatException('Invalid upload part count.');
  }
  return count;
}

final _uuid = RegExp(
  r'^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$',
);
final _storagePath = RegExp(r'^uploads/[0-9a-f-]{36}\.apk$');

/// One database call derived from a validated POST body.
class LandingReleaseCommand {
  const LandingReleaseCommand(this.action, this.function, this.arguments);

  /// `create`, `submit`, `publish` or `rollback`.
  final String action;
  final String function;
  final Map<String, dynamic> arguments;
}

LandingReleaseCommand parseLandingReleaseCommand(Object? input) {
  if (input is! Map || input['action'] is! String) {
    throw const FormatException('Invalid landing release request.');
  }
  final action = input['action'] as String;
  switch (action) {
    case 'create':
      final bytes = input['bytes'];
      final notes = input['notes'] ?? '';
      if (input.keys.any((k) => !{'action', 'bytes', 'notes'}.contains(k)) ||
          bytes is! int ||
          bytes < 1 ||
          bytes > landingApkMaxBytes ||
          notes is! String ||
          notes.length > 2000) {
        throw const FormatException('Invalid landing release upload.');
      }
      return LandingReleaseCommand(action, 'landing_release_create', {
        'p_bytes': bytes,
        'p_notes': notes,
      });
    case 'submit':
    case 'publish':
    case 'rollback':
      final id = input['id'];
      if (input.keys.any((k) => !{'action', 'id'}.contains(k)) ||
          id is! String ||
          !_uuid.hasMatch(id)) {
        throw const FormatException('Invalid landing release id.');
      }
      return LandingReleaseCommand(action, 'landing_release_$action', {
        'p_id': id,
      });
    default:
      throw const FormatException('Invalid landing release action.');
  }
}

/// Storage path returned by `landing_release_create`, re-checked before
/// signing.
String landingUploadPath(Map<String, dynamic> created) {
  final path = created['storagePath'];
  if (path is! String || !_storagePath.hasMatch(path)) {
    throw const FormatException('Invalid upload path.');
  }
  return path;
}

/// Turns Storage's relative signed URL into an absolute one, refusing anything
/// that does not point at the expected object.
String landingSignedUploadUrl(Uri supabaseUrl, String path, Object? body) {
  final relative = body is Map ? body['url'] : null;
  final prefix = '/object/upload/sign/$landingApkBucket/$path?token=';
  if (relative is! String || !relative.startsWith(prefix)) {
    throw const FormatException('Invalid signed upload URL.');
  }
  final base = supabaseUrl.toString().replaceAll(RegExp(r'/+$'), '');
  return '$base/storage/v1$relative';
}
