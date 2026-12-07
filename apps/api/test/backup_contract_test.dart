import 'package:picket_api/src/backup_contract.dart';
import 'package:test/test.dart';

void main() {
  final settings = {
    'action': 'settings',
    'enabled': true,
    'hour': 3,
    'keepLocal': 7,
    'offsiteEnabled': true,
    'keepOffsite': 30,
    'revision': 2,
    'reason': '  Bật sao lưu hằng đêm  ',
  };

  test('settings map to backup_settings_save with a trimmed reason', () {
    final command = parseBackupCommand(settings);
    expect(command.function, 'backup_settings_save');
    expect(command.arguments, {
      'p_enabled': true,
      'p_hour': 3,
      'p_keep_local': 7,
      'p_offsite_enabled': true,
      'p_keep_offsite': 30,
      'p_revision': 2,
      'p_reason': 'Bật sao lưu hằng đêm',
    });
  });

  test('a manual run needs only a reason', () {
    final command = parseBackupCommand({
      'action': 'run',
      'reason': 'Trước khi chạy migration',
    });
    expect(command.function, 'backup_run_request');
    expect(command.arguments, {'p_reason': 'Trước khi chạy migration'});
  });

  test('out-of-range, unknown or extra fields are rejected', () {
    for (final change in <Map<String, Object?>>[
      {'hour': 24},
      {'hour': '3'},
      {'keepLocal': 0},
      {'keepOffsite': 366},
      {'enabled': 'yes'},
      {'revision': 0},
      {'reason': 'x'},
      {'filename': '../etc/passwd'},
      {'action': 'restore'},
    ]) {
      expect(
        () => parseBackupCommand({...settings, ...change}),
        throwsFormatException,
        reason: '$change',
      );
    }
    expect(
      () => parseBackupCommand({
        'action': 'run',
        'reason': 'Sao lưu ngay',
        'bucket': 'other',
      }),
      throwsFormatException,
    );
    expect(() => parseBackupCommand(null), throwsFormatException);
  });
}
