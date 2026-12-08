import copy
import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
import worker


class LogCursorTests(unittest.TestCase):
    def test_resume_rotation_partial_and_replay(self):
        row = {'ts':1793102400,'path':'/downloads/picket-1.0.9.apk','request':{'method':'GET'},'status':200,'bot':'false'}
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory)/'landing.json'
            path.write_text(json.dumps(row)+'\n'+json.dumps(row)[:20])
            state = {}
            captured=[]
            with patch.object(worker,'worker_download_counts',return_value=None), patch.object(worker.glob,'glob',side_effect=lambda pattern:[str(path)] if pattern.endswith('.json') else []), patch.object(worker,'ingest',side_effect=lambda source,rows,**kw:captured.append(copy.deepcopy(rows))):
                worker.apk_logs(state)
                self.assertEqual(captured[-1][0]['value'],1)
                worker.apk_logs(state)
                self.assertEqual(captured[-1][0]['value'],1)
                with path.open('a') as stream:
                    stream.write(json.dumps(row)[20:]+'\n')
                worker.apk_logs(state)
                self.assertEqual(captured[-1][0]['value'],2)
                rotated=Path(directory)/'landing-old.log'
                path.rename(rotated)
                path.write_text(json.dumps({**row,'status':206})+'\n')
            with patch.object(worker,'worker_download_counts',return_value=None),patch.object(worker.glob,'glob',side_effect=lambda pattern:[str(path)] if pattern.endswith('.json') else [str(rotated)]),patch.object(worker,'ingest',side_effect=lambda source,rows,**kw:captured.append(copy.deepcopy(rows))):
                worker.apk_logs(state)
                self.assertEqual(captured[-1][0]['value'],3)
                worker.apk_logs(state)
                self.assertEqual(captured[-1][0]['value'],3)

    def test_missing_logs_report_unconfigured(self):
        with patch.object(worker.glob,'glob',return_value=[]),patch.object(worker,'worker_download_counts',return_value=None),patch.object(worker,'source_failure') as failure:
            worker.apk_logs({})
            failure.assert_called_once_with('apk_access','No sanitized access logs found','not_configured')

class WorkerDownloadTests(unittest.TestCase):
    def test_worker_counts_are_added_to_caddy_counts_per_day_and_file(self):
        captured = []
        state = {'downloadCounts': {'2026-12-07|picket-1.6.0.apk': 3}}
        with patch.object(worker.glob, 'glob', return_value=[]), \
                patch.object(worker, 'worker_download_counts', return_value={'2026-12-07|picket-1.6.0.apk': 2, '2026-12-08|picket-1.6.0.apk': 5}), \
                patch.object(worker, 'ingest', side_effect=lambda source, rows, **kw: captured.append(rows)):
            worker.apk_logs(state)
        values = {(row['day'], row['dimension']): row['value'] for row in captured[-1]}
        self.assertEqual(values, {('2026-12-07', 'picket-1.6.0.apk'): 5, ('2026-12-08', 'picket-1.6.0.apk'): 5})
        self.assertEqual(state['downloadCounts'], {'2026-12-07|picket-1.6.0.apk': 3}, 'Worker counts are not cached as Caddy counts')

    def test_analytics_query_needs_both_settings_and_parses_rows(self):
        with patch.dict(worker.os.environ, {'CLOUDFLARE_ACCOUNT_ID': '', 'CLOUDFLARE_ANALYTICS_TOKEN': 't'}):
            self.assertIsNone(worker.worker_download_counts())

        class Response:
            def __enter__(self): return self
            def __exit__(self, *a): return False
            def read(self, limit): return json.dumps({'data': [{'day': '2026-12-07', 'file': 'picket-1.6.0.apk', 'n': '4'},
                                                               {'day': '2026-12-07', 'file': '../x', 'n': 9}]}).encode()
        with patch.dict(worker.os.environ, {'CLOUDFLARE_ACCOUNT_ID': 'a' * 32, 'CLOUDFLARE_ANALYTICS_TOKEN': 'tok'}), \
                patch.object(worker.urllib.request, 'urlopen', return_value=Response()) as send:
            self.assertEqual(worker.worker_download_counts(), {'2026-12-07|picket-1.6.0.apk': 4})
        request = send.call_args.args[0]
        self.assertIn('/accounts/' + 'a' * 32 + '/analytics_engine/sql', request.full_url)
        self.assertEqual(request.get_header('Authorization'), 'Bearer tok')

    def test_analytics_failure_reports_without_details(self):
        with patch.object(worker, 'worker_download_counts', side_effect=OSError('https://secret')), \
                patch.object(worker, 'source_failure') as failure:
            worker.apk_logs({})
        failure.assert_called_once_with('apk_access', 'Cloudflare download analytics unavailable')


class BackupHealthTests(unittest.TestCase):
    NOW = worker.dt.datetime(2026, 12, 7, 12, 0, tzinfo=worker.dt.timezone.utc)

    def test_backup_health_comes_from_the_run_history(self):
        sample = worker.backup_sample
        self.assertEqual(sample({'backupEnabled': False}, self.NOW)['status'], 'unknown')
        self.assertEqual(sample({'backupEnabled': True, 'lastBackupAt': None}, self.NOW)['status'], 'degraded')
        fresh = sample({'backupEnabled': True, 'lastBackupAt': '2026-12-07T03:00:00+00:00'}, self.NOW)
        self.assertEqual((fresh['status'], fresh['message']), ('ok', 'Last encrypted database backup 9 h ago'))
        self.assertEqual(sample({'backupEnabled': True, 'lastBackupAt': '2026-12-05T23:00:00Z'}, self.NOW)['status'], 'degraded')


class PaymentReconciliationTests(unittest.TestCase):
    def test_worker_uses_internal_api_and_never_creates_a_payment(self):
        from unittest.mock import MagicMock
        response = MagicMock()
        response.__enter__.return_value.read.return_value = b'{"reconciled":1,"failed":0}'
        with patch.dict(worker.os.environ, {'PAYOS_WORKER_SECRET': 'x' * 32}), patch.object(worker.urllib.request, 'urlopen', return_value=response) as send:
            result = worker.reconcile_payos()
            request = send.call_args.args[0]
            self.assertEqual(request.full_url, 'http://api:8080/v1/billing/payos/reconcile')
            self.assertEqual(request.get_method(), 'POST')
            self.assertEqual(request.data, b'{}')
            self.assertEqual(result['reconciled'], 1)

    def test_payos_tick_only_runs_when_enabled_and_swallows_failures(self):
        with patch.dict(worker.os.environ, {'PAYOS_ENABLED': 'false'}), patch.object(worker, 'reconcile_payos') as reconcile:
            worker.payos_tick()
            reconcile.assert_not_called()
        with patch.dict(worker.os.environ, {'PAYOS_ENABLED': 'true'}), patch.object(worker, 'reconcile_payos', side_effect=OSError('down')) as reconcile:
            worker.payos_tick()
            reconcile.assert_called_once()

    def test_missing_worker_secret_never_contacts_api(self):
        with patch.dict(worker.os.environ, {'PAYOS_WORKER_SECRET': ''}), patch.object(worker.urllib.request, 'urlopen') as send:
            with self.assertRaises(ValueError):
                worker.reconcile_payos()
            send.assert_not_called()


class ReleaseReadbackTests(unittest.TestCase):
    def test_play_tracks_map_to_registry_channels_only(self):
        rows = worker.play_track_rows([
            {'track': 'alpha', 'releases': [{'status': 'completed', 'versionCodes': ['28'], 'name': '1.0.14 (28)'}]},
            {'track': 'internal', 'releases': [{'status': 'inProgress', 'versionCodes': ['31'], 'userFraction': 0.5, 'name': '1.0.16'}]},
            {'track': 'custom-qa', 'releases': [{'status': 'completed', 'versionCodes': ['99']}]},
        ])
        self.assertEqual([r['channel'] for r in rows], ['play_alpha', 'play_internal'])
        self.assertEqual(rows[1]['userFraction'], 0.5)

    def test_version_name_is_read_from_both_play_name_formats(self):
        rows = worker.play_track_rows([
            {'track': 'production', 'releases': [{'status': 'completed', 'versionCodes': ['41'], 'name': '41 (1.4.2)'},
                                                 {'status': 'completed', 'versionCodes': ['38'], 'name': '38 (1.3.3)'}]},
            {'track': 'alpha', 'releases': [{'status': 'completed', 'versionCodes': ['41'], 'name': '1.4.2 (41)'}]},
            {'track': 'internal', 'releases': [{'status': 'completed', 'versionCodes': ['42'], 'name': '42'}]},
        ])
        self.assertEqual([r.get('versionName') for r in rows], ['1.4.2', '1.3.3', '1.4.2', None])
        self.assertEqual(worker.release_version_name('1.4.2'), '1.4.2')
        self.assertIsNone(worker.release_version_name('1.4.2.7'))
        self.assertIsNone(worker.release_version_name(None))

    def test_play_readback_is_opt_in_and_landing_is_always_checked(self):
        from unittest.mock import MagicMock
        response = MagicMock()
        response.__enter__.return_value.read.return_value = b'{"versionCode":28,"sha256":"a","bytes":1}'
        with patch.dict(worker.os.environ, {'PLAY_TRACK_READBACK': 'false'}),                 patch.object(worker.urllib.request, 'urlopen', return_value=response),                 patch.object(worker, 'call_rpc') as rpc:
            worker.release_readback()
            rpc.assert_called_once()
            self.assertEqual(rpc.call_args.args[1]['p_source'], 'landing_probe')

    def test_landing_probe_sends_full_manifest_so_a_new_build_is_recorded(self):
        from unittest.mock import MagicMock
        response = MagicMock()
        response.__enter__.return_value.read.return_value = (
            b'{"version":"1.0.18","versionCode":32,"sha256":"' + b'a' * 64 + b'","bytes":5,'
            b'"filename":"picket-1.0.18-32-x.apk","abi":"arm64-v8a","minSdk":24,"downloadUrl":"/d"}')
        with patch.dict(worker.os.environ, {'PLAY_TRACK_READBACK': 'false'}),                 patch.object(worker.urllib.request, 'urlopen', return_value=response),                 patch.object(worker, 'call_rpc') as rpc:
            worker.release_readback()
        row = rpc.call_args.args[1]['p_rows'][0]
        self.assertEqual(row['version'], '1.0.18')
        self.assertEqual(row['filename'], 'picket-1.0.18-32-x.apk')
        self.assertEqual(row['minSdk'], 24)
        self.assertNotIn('downloadUrl', row)

    def test_readback_failure_never_breaks_the_cycle_and_sends_a_user_agent(self):
        with patch.object(worker, 'release_readback', side_effect=OSError('403')):
            worker.safe_release_readback()
        from unittest.mock import MagicMock
        response = MagicMock()
        response.__enter__.return_value.read.return_value = b'{"versionCode":28,"sha256":"a","bytes":1}'
        with patch.dict(worker.os.environ, {'PLAY_TRACK_READBACK': 'false'}),                 patch.object(worker.urllib.request, 'urlopen', return_value=response) as send,                 patch.object(worker, 'call_rpc'):
            worker.release_readback()
            self.assertEqual(send.call_args.args[0].get_header('User-agent'), worker.WORKER_UA)


class ScheduleTests(unittest.TestCase):
    def test_landing_claims_every_10_seconds_without_more_ingestion(self):
        schedule = worker.Schedule(300, 60, 10, 60, now=0)
        runs = {'cycle': 0, 'payos': 0, 'landing': 0, 'backup': 0, 'telegram': 0, 'billing': 0}
        now = 0.0
        while now < 600:
            for task in schedule.take(now):
                runs[task] += 1
            now += schedule.sleep_for(now)
        self.assertEqual(runs, {'cycle': 2, 'payos': 10, 'landing': 60, 'backup': 10, 'telegram': 10, 'billing': 2})
        self.assertEqual(worker.Schedule(300, 60, 10).sleep_for(0), 1.0)


class ReportsBucketTests(unittest.TestCase):
    def test_both_play_bucket_name_formats_are_accepted_and_paths_refused(self):
        for name in ['pubsite_prod_4749304870675482296', 'pubsite_prod_rev_01234567890123456789']:
            with patch.dict(worker.os.environ, {'PLAY_REPORTS_BUCKET': name}):
                self.assertEqual(worker.reports_bucket(), name)
        for name in ['pubsite_prod_1/../x', 'gs://pubsite_prod_123456', 'other_bucket_123456', 'pubsite_prod_']:
            with patch.dict(worker.os.environ, {'PLAY_REPORTS_BUCKET': name}):
                with self.assertRaises(ValueError):
                    worker.reports_bucket()
        with patch.dict(worker.os.environ, {'PLAY_REPORTS_BUCKET': ''}):
            self.assertEqual(worker.reports_bucket(), '')


class PlayFinancialTests(unittest.TestCase):
    def test_enabled_without_sales_reports_says_none_yet(self):
        class Missing:
            status_code = 404
        class Session:
            def __init__(self, _credentials): pass
            def get(self, *_args, **_kwargs): return Missing()
        failures = []
        env = {'PLAY_FINANCIAL_ENABLED': 'true', 'PLAY_REPORTS_BUCKET': 'pubsite_prod_4749304870675482296'}
        with patch.dict(worker.os.environ, env), \
             patch('google.auth.default', return_value=(object(), None)), \
             patch('google.auth.transport.requests.AuthorizedSession', Session), \
             patch.object(worker, 'source_failure', lambda *a: failures.append(a)):
            worker.play_financial({})
        self.assertEqual(failures, [('google_play_financial', 'No monthly sales reports available yet', 'not_configured')])
