"""Logical backups and a non-destructive rehearsal on the local SPA container."""
import argparse
import hashlib
import os
from pathlib import Path
import subprocess
from datetime import datetime

from dotenv import dotenv_values

ROOT = Path(__file__).resolve().parents[1]
TARGET = 'spa_restore_test'
CONTAINER = 'spa-mysql84'
DUMP = ['--single-transaction', '--skip-comments', '--skip-add-drop-table',
        '--skip-add-locks', '--skip-disable-keys', '--skip-triggers',
        '--set-gtid-purged=OFF', '--no-tablespaces', '--order-by-primary',
        '--hex-blob', '--default-character-set=utf8mb4']


def run(client, args, sql=b'', *, recovery=False):
    command = ['docker', 'exec', '-i']
    env = os.environ.copy()
    if recovery:
        # Use the existing container-local account. No grants or host credentials.
        command += [CONTAINER, 'sh', '-c',
                    'export MYSQL_PWD="$MYSQL_ROOT_PASSWORD"; exec "$@"',
                    'spa-restore', client, '-uroot']
    else:
        config = dotenv_values(ROOT / 'backend/.env')
        env['MYSQL_PWD'] = config['SPA_MYSQL_ADMIN_PASSWORD']
        command += ['-e', 'MYSQL_PWD', CONTAINER, client, '--protocol=TCP',
                    '--host=127.0.0.1', '--user=' + config['SPA_MYSQL_ADMIN_USER']]
    result = subprocess.run(command + args, env=env, input=sql, capture_output=True)
    if result.returncode:
        # Never echo SQL, account details or the contents of a failed row.
        raise RuntimeError(f'{client} failed (exit {result.returncode}). Check container and schema state.')
    return result.stdout


def query(statement, *, target=False):
    options = ['--binary-mode', '--default-character-set=utf8mb4', '--batch', '--skip-column-names']
    if target:
        options.append(TARGET)
    return run('mysql', options, statement, recovery=True)


def dump(source):
    if source not in ('spa_dev', TARGET):
        raise ValueError('Unexpected schema')
    data = run('mysqldump', DUMP + [source], recovery=source == TARGET)
    if b'CREATE TABLE ' not in data or b'CREATE TABLE ' + b'`' + b'core_curriculum' not in data:
        raise RuntimeError('Incomplete SPA dump')
    data.decode('utf-8')
    return data


def backup(destination):
    destination.mkdir(parents=True, exist_ok=True)
    path = destination / datetime.now().strftime('spa_dev-%Y%m%d-%H%M%S-%f.sql')
    data = dump('spa_dev')
    with path.open('xb') as output:
        output.write(data)
    with path.with_suffix('.sha256').open('x', encoding='ascii') as checksum:
        checksum.write(hashlib.sha256(data).hexdigest() + '\n')
    print(path)


def restore(path):
    # Rehearse a fresh backup only. A checksum alone cannot authenticate SQL.
    data = path.read_bytes()
    if hashlib.sha256(data).hexdigest() != path.with_suffix('.sha256').read_text().strip():
        raise ValueError('Backup checksum mismatch')
    if data != dump('spa_dev'):
        raise ValueError('Not an exact current SPA-only dump. Stop writes and back up again.')
    if query(b"SELECT COUNT(*) FROM information_schema.tables WHERE table_schema='spa_restore_test';").strip() != b'0':
        raise ValueError('Restore target is occupied. No tables will be replaced.')
    query(b'CREATE DATABASE IF NOT EXISTS spa_restore_test CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;')
    query(data, target=True)
    if dump(TARGET) != data:
        raise RuntimeError('Restored schema or data differs. Preserve target for review.')
    print('Verified SHA-256, schema and all ordered rows:', data.count(b'CREATE TABLE '), 'tables')
    print(query(b"SELECT table_name, table_rows FROM information_schema.tables WHERE table_schema=DATABASE() "
                b"AND table_name IN ('core_maker','core_checker','core_approver','core_curriculum',"
                b"'core_meeting','core_curriculumsubject');", target=True).decode())


def verify_fixture():
    """Round-trip only synthetic role and schedule rows into session-local tables."""
    tables = ['core_maker', 'core_checker', 'core_approver', 'core_curriculum']
    data = run('mysqldump', DUMP + ['--no-create-info', '--skip-extended-insert',
                                    '--complete-insert', 'spa_test', *tables])
    statements = [b'SET NAMES utf8mb4;']
    for table in tables:
        statements.append(f'CREATE TEMPORARY TABLE p6_{table} LIKE {table};'.encode())
        prefix = ('INSERT INTO ' + '`' + table + '`').encode()
        rows = [line for line in data.splitlines() if line.startswith(prefix)]
        if not rows:
            raise ValueError(f'Missing fixture for {table}')
        statements.extend(row.replace(prefix, f'INSERT INTO p6_{table}'.encode(), 1) for row in rows)
    checks = []
    for role in ('maker', 'checker', 'approver'):
        checks.append(f"""SELECT COUNT(*) FROM p6_core_curriculum c
            JOIN p6_core_{role} p ON p.id=c.{role}_id
            JOIN spa_test.core_curriculum s ON s.id=c.id
            JOIN spa_test.core_{role} original ON original.id=s.{role}_id
            WHERE p.id=original.id AND p.status <=> original.status
            AND BINARY p.full_name=BINARY original.full_name
            AND BINARY p.position=BINARY original.position
            AND BINARY c.{role}_full_name=BINARY s.{role}_full_name
            AND BINARY c.{role}_position=BINARY s.{role}_position
            AND c.{role}_full_name<>'' AND c.{role}_position<>'';""".encode())
    counts = query(b'\n'.join(statements + checks), target=True).splitlines()
    expected = sum(line.startswith(b'INSERT INTO ' + b'`' + b'core_curriculum') for line in data.splitlines())
    if counts != [str(expected).encode()] * 3:
        raise RuntimeError('Incomplete fixture recovery')
    print('Verified all three roles and six snapshot fields for', expected, 'synthetic schedules')


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    actions = parser.add_subparsers(dest='action', required=True)
    actions.add_parser('backup').add_argument('--destination', type=Path, default=ROOT / 'backups/logical')
    actions.add_parser('verify-restore').add_argument('file', type=Path)
    args = parser.parse_args()
    if args.action == 'backup':
        backup(args.destination)
    else:
        restore(args.file)
