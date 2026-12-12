"""Exercise the transaction without accessing a daemon, SSH or credentials."""
import sys
import unittest
from unittest.mock import call, patch

import production as local
import platform_release as host


OLD = {'commit': 'a' * 40, 'tag': 'backspace-voice:custom-aaaaaaa'}
NEW = {'commit': 'b' * 40, 'tag': 'backspace-voice:custom-bbbbbbb'}
CONFIG = b'''services:
  backspace:
    image: backspace-voice:custom-aaaaaaa
    environment:
      BACKSPACE_COMMIT: aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa
      EXAMPLE: ${EXAMPLE} # retain interpolation and comments
  livekit:
    image: livekit/livekit-server:v1.9.11
'''


class ReleaseTest(unittest.TestCase):
    def test_only_changes_two_fields(self):
        result = host.update_stack(CONFIG, OLD, NEW['tag'], NEW['commit'])
        self.assertEqual(host.update_stack(result, NEW, OLD['tag'], OLD['commit']), CONFIG)
        with self.assertRaises(host.Stop):
            host.update_stack(CONFIG, NEW, OLD['tag'], OLD['commit'])

    def test_schema_change_blocks_build(self):
        with patch.object(local, 'git', side_effect=['', 'packages/server/drizzle/0042.sql\0']):
            with self.assertRaisesRegex(RuntimeError, 'migration'):
                local.check_changes(OLD['commit'], NEW['commit'])

    def test_plan_and_stale_approval_cannot_apply(self):
        with (patch.object(local, 'target', return_value={**NEW, 'shwiftVersion': '0.2.2'}),
              patch.object(local, 'check_release'), patch.object(local, 'check_changes'),
              patch.object(local, 'ssh_command', return_value=[]), patch.object(local, 'build') as build,
              patch.object(local, 'remote', return_value={**OLD, 'shwiftVersion': '0.2.1'}) as remote):
            with patch.object(sys, 'argv', ['deploy']):
                local.main()
            with patch.object(sys, 'argv', ['deploy', '--apply', 'wrong']):
                with self.assertRaisesRegex(RuntimeError, 'Stale'):
                    local.main()
            self.assertEqual(remote.call_args_list, [call([], {'action': 'inspect'})] * 2)
            build.assert_not_called()

    def test_compose_targets_app_only(self):
        with patch.object(host, 'docker') as docker:
            host.compose()
            args = docker.call_args.args
            self.assertIn('--no-deps', args)
            self.assertIn('--wait', args)
            self.assertEqual(args[-1], 'backspace')
            self.assertNotIn('livekit', args)

    def test_db_override_stops_before_backup(self):
        app = {'Config': {'Env': ['DB_PATH=/app/data/other.db']}}
        with patch.object(host, 'inspect', return_value=app):
            with self.assertRaisesRegex(host.Stop, 'database path'):
                host.status()

    def test_uncertain_runner_prevents_second_compose(self):
        for idle in (True, False):
            error = host.UncertainSwitch('timeout') if idle else host.Stop('CLI lost')
            with (patch.object(host, 'docker', side_effect=error) as docker,
                  patch.object(host, 'runner_idle', return_value=idle),
                  patch.object(host, 'install_stack') as install):
                with self.assertRaises(host.UncertainSwitch):
                    host.activate(CONFIG, b'new', OLD, NEW, {})
                install.assert_called_once_with(CONFIG, b'new')
                self.assertEqual(docker.call_count, 1)

    def test_transaction_success(self):
        with (patch.object(host, 'install_stack') as install, patch.object(host, 'compose') as compose,
              patch.object(host, 'verify') as verify):
            self.assertEqual(host.activate(CONFIG, b'new', OLD, NEW, {}), ('deployed', None))
            install.assert_called_once_with(CONFIG, b'new')
            compose.assert_called_once_with()
            verify.assert_called_once_with(NEW, {})

    def test_public_failure_reapplies_and_verifies_original(self):
        with (patch.object(host, 'install_stack') as install, patch.object(host, 'compose') as compose,
              patch.object(host, 'read_stack', return_value=b'new'),
              patch.object(host, 'verify', side_effect=[host.Stop('SHA'), None]) as verify):
            self.assertEqual(host.activate(CONFIG, b'new', OLD, NEW, {}), ('rolled_back', 'SHA'))
            self.assertEqual(install.call_args_list, [call(CONFIG, b'new'), call(b'new', CONFIG)])
            self.assertEqual(compose.call_count, 2)
            verify.assert_called_with(OLD, {})

    def test_no_blind_rollback_after_concurrent_edit(self):
        with (patch.object(host, 'install_stack') as install, patch.object(host, 'compose', side_effect=host.Stop()),
              patch.object(host, 'read_stack', return_value=b'third-party')):
            with self.assertRaisesRegex(host.Stop, 'concurrently'):
                host.activate(CONFIG, b'new', OLD, NEW, {})
            install.assert_called_once_with(CONFIG, b'new')

    def test_unknown_result_leaves_publisher_paused(self):
        with (patch.object(local, 'run') as run, patch.object(local, 'output', return_value='inactive'),
              patch.object(local, 'remote', return_value={'status': 'recovery_required'})):
            with self.assertRaises(RuntimeError):
                local.switch([], {})
            self.assertNotIn('start', [c.args[2] for c in run.call_args_list])
