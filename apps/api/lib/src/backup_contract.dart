/// Request contract for `/v1/admin/backups` (database backup settings and
/// manual runs). Ranges, permission (backup.manage), MFA, the revision check
/// and audit are enforced again by the database functions.
library;

/// One database call derived from a validated POST body.
class BackupCommand {
  const BackupCommand(this.function, this.arguments);

  final String function;
  final Map<String, dynamic> arguments;
}

bool _intIn(Object? value, int min, int max) =>
    value is int && value >= min && value <= max;

/// `{"action":"settings", enabled, hour, keepLocal, offsiteEnabled,
/// keepOffsite, revision, reason}` or `{"action":"run", reason}`.
BackupCommand parseBackupCommand(Object? input) {
  if (input is! Map || input['reason'] is! String) {
    throw const FormatException('Invalid backup request.');
  }
  final reason = (input['reason'] as String).trim();
  if (reason.length < 5 || reason.length > 500) {
    throw const FormatException('Invalid backup request.');
  }
  switch (input['action']) {
    case 'settings':
      const keys = {
        'action',
        'enabled',
        'hour',
        'keepLocal',
        'offsiteEnabled',
        'keepOffsite',
        'revision',
        'reason',
      };
      if (input.keys.any((k) => !keys.contains(k)) ||
          input['enabled'] is! bool ||
          !_intIn(input['hour'], 0, 23) ||
          !_intIn(input['keepLocal'], 1, 30) ||
          input['offsiteEnabled'] is! bool ||
          !_intIn(input['keepOffsite'], 1, 365) ||
          !_intIn(input['revision'], 1, 1 << 30)) {
        throw const FormatException('Invalid backup settings.');
      }
      return BackupCommand('backup_settings_save', {
        'p_enabled': input['enabled'],
        'p_hour': input['hour'],
        'p_keep_local': input['keepLocal'],
        'p_offsite_enabled': input['offsiteEnabled'],
        'p_keep_offsite': input['keepOffsite'],
        'p_revision': input['revision'],
        'p_reason': reason,
      });
    case 'run':
      if (input.keys.any((k) => k != 'action' && k != 'reason')) {
        throw const FormatException('Invalid backup request.');
      }
      return BackupCommand('backup_run_request', {'p_reason': reason});
    default:
      throw const FormatException('Invalid backup request.');
  }
}
