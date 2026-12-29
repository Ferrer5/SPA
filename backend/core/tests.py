from django.contrib import admin
from django.contrib.auth import get_user_model
from django.urls import reverse
from django.core.cache import cache
from django.test import override_settings, skipUnlessDBFeature, TestCase
from django.core.files.uploadedfile import SimpleUploadedFile
from rest_framework.test import APIClient
from io import BytesIO
from openpyxl import Workbook, load_workbook
from concurrent.futures import ThreadPoolExecutor
from django.db import close_old_connections, IntegrityError, transaction
from unittest.mock import patch
from threading import Barrier
from django.test import TransactionTestCase

from .models import (
    ClassType,
    Curriculum,
    CurriculumSubject,
    Meeting,
    Maker, Checker, Approver,
    Room,
    SchoolSettings,
    SchoolYear,
    Semester,
    Signatory,
    SharedTeachingSession,
    SharedTeachingSessionParticipant,
    Subject,
    Teacher,
)


class P1FoundationTests(TestCase):
    def setUp(self):
        self.client = APIClient()
        self.director = get_user_model().objects.create_user(
            username='director',
            password='test-director-password',
            is_staff=True,
            is_superuser=True,
        )

    def test_public_read_only_and_invalid_filter(self):
        self.assertEqual(self.client.get('/api/public/curricula/?semester=invalid').status_code, 400)
        self.assertEqual(self.client.post('/api/public/curricula/', {}).status_code, 405)
        self.assertEqual(self.client.get('/api/management/signatory-defaults/').status_code, 403)

    def test_import_errors_do_not_disclose_internal_details(self):
        self.client.force_authenticate(self.director)
        with patch('core.views._parse_subjectcodes', side_effect=RuntimeError('internal-path')):
            for action in ('preview', 'analyze', 'confirm'):
                response = self.client.post(f'/api/management/import/subjectcodes/{action}/', {
                    'file': SimpleUploadedFile('invalid.csv', b'bad'),
                })
                self.assertNotContains(response, 'internal-path', status_code=400)

    def test_login_logout_and_management_status(self):
        response = self.client.post('/api/management/auth/login/', {
            'username': 'director',
            'password': 'test-director-password',
        })
        self.assertEqual(response.status_code, 200)
        response = self.client.get('/api/management/status/')
        self.assertEqual(response.status_code, 200)
        response = self.client.post('/api/management/auth/logout/')
        self.assertEqual(response.status_code, 200)

    def test_login_requires_csrf_token(self):
        csrf_client = APIClient(enforce_csrf_checks=True)
        response = csrf_client.post('/api/management/auth/login/', {
            'username': 'director',
            'password': 'test-director-password',
        }, format='json')
        self.assertEqual(response.status_code, 403)

    def test_management_route_requires_login(self):
        response = self.client.get('/api/management/status/')
        self.assertEqual(response.status_code, 403)

    def test_school_year_creates_two_semesters(self):
        self.client.force_authenticate(self.director)
        response = self.client.post('/api/management/school-years/', {'name': '2026-2027'})
        self.assertEqual(response.status_code, 201)
        school_year = SchoolYear.objects.get(name='2026-2027')
        self.assertEqual(Semester.objects.filter(school_year=school_year).count(), 2)

    def test_school_year_format_and_consecutive_years(self):
        self.client.force_authenticate(self.director)
        bad_format = self.client.post('/api/management/school-years/', {'name': '2026/2027'})
        self.assertEqual(bad_format.status_code, 400)
        bad_sequence = self.client.post('/api/management/school-years/', {'name': '2026-2029'})
        self.assertEqual(bad_sequence.status_code, 400)

    def test_duplicate_school_year_is_rejected(self):
        self.client.force_authenticate(self.director)
        first = self.client.post('/api/management/school-years/', {'name': '2026-2027'})
        second = self.client.post('/api/management/school-years/', {'name': '2026-2027'})
        self.assertEqual(first.status_code, 201)
        self.assertEqual(second.status_code, 400)

    @override_settings(CACHES={'default': {
        'BACKEND': 'django.core.cache.backends.locmem.LocMemCache', 'LOCATION': 'spa-login-rate-test',
    }})
    def test_login_rate_limit(self):
        # Rate counters live outside the database and survive test transaction rollback.
        self.addCleanup(cache.clear)
        for _attempt in range(5):
            response = self.client.post('/api/management/auth/login/', {
                'username': 'director',
                'password': 'wrong-password',
            })
        self.assertEqual(response.status_code, 400)
        blocked = self.client.post('/api/management/auth/login/', {
            'username': 'director',
            'password': 'wrong-password',
        })
        self.assertEqual(blocked.status_code, 429)

    def test_non_director_management_user_is_denied(self):
        regular = get_user_model().objects.create_user(
            username='regular',
            password='regular-password',
            is_staff=False,
            is_superuser=False,
        )
        self.client.force_authenticate(regular)
        response = self.client.get('/api/management/status/')
        self.assertEqual(response.status_code, 403)

    def test_public_routes_expose_only_published_curricula(self):
        year = SchoolYear.objects.create(name='2026-2027')
        semester = Semester.objects.create(school_year=year, term='1')
        day = ClassType.objects.create(name='Day', starts_at='07:00', ends_at='19:00')
        adviser = Teacher.objects.create(first_name='Test', last_name='Adviser')
        published = Curriculum.objects.create(
            semester=semester,
            class_type=day,
            adviser=adviser,
            name='Published Curriculum',
            student_count=30,
            status='Published',
        )
        Curriculum.objects.create(
            semester=semester,
            class_type=day,
            adviser=adviser,
            name='Draft Curriculum',
            student_count=30,
            status='Draft',
        )
        response = APIClient().get('/api/public/curricula/')
        self.assertEqual(response.status_code, 200)
        self.assertEqual([item['id'] for item in response.data], [published.id])
        self.assertEqual(response.data[0]['class_type_name'], published.class_type.name)


class P2MasterDataTests(TestCase):
    def setUp(self):
        self.client = APIClient()
        self.director = get_user_model().objects.create_user(
            username='director',
            password='test-director-password',
            is_staff=True,
            is_superuser=True,
        )
        self.client.force_authenticate(self.director)

    def test_teacher_add_edit_and_deactivate(self):
        created = self.client.post('/api/management/teachers/', {
            'first_name': 'Ana',
            'middle_initial': 'Q',
            'last_name': 'Reyes',
        })
        self.assertEqual(created.status_code, 201)
        teacher_id = created.data['id']
        edited = self.client.patch(f'/api/management/teachers/{teacher_id}/', {'last_name': 'Santos'})
        self.assertEqual(edited.status_code, 200)
        deleted = self.client.delete(f'/api/management/teachers/{teacher_id}/')
        self.assertEqual(deleted.status_code, 200)
        self.assertFalse(Teacher.objects.get(pk=teacher_id).is_active)

    def test_room_duplicate_and_deactivation(self):
        first = self.client.post('/api/management/rooms/', {'name': 'NB1'})
        second = self.client.post('/api/management/rooms/', {'name': 'NB1'})
        self.assertEqual(first.status_code, 201)
        self.assertEqual(second.status_code, 400)
        room_id = first.data['id']
        deleted = self.client.delete(f'/api/management/rooms/{room_id}/')
        self.assertEqual(deleted.status_code, 200)
        self.assertFalse(Room.objects.get(pk=room_id).is_active)

    def test_subject_calculation_duplicate_and_deactivation(self):
        created = self.client.post('/api/management/subjects/', {
            'code': 'TEST 101',
            'title': 'Test Subject',
            'lec_units': 1,
            'lab_units': 1,
        })
        self.assertEqual(created.status_code, 201)
        self.assertEqual(created.data['total_units'], 2)
        self.assertEqual(created.data['hours_per_week'], 4)
        duplicate = self.client.post('/api/management/subjects/', {
            'code': 'TEST 101',
            'title': 'Duplicate',
            'lec_units': 1,
            'lab_units': 0,
        })
        self.assertEqual(duplicate.status_code, 400)
        subject_id = created.data['id']
        deleted = self.client.delete(f'/api/management/subjects/{subject_id}/')
        self.assertEqual(deleted.status_code, 200)
        self.assertFalse(Subject.objects.get(pk=subject_id).is_active)

    def make_workbook(self, pe1=False):
        workbook = Workbook()
        sheet = workbook.active
        sheet.title = 'Subjectcodes'
        headers = [
            'SUBCODE', 'SUBJECT CODE', 'DESCRIPTIVE TITLE', 'TOTAL UNITS',
            'SUBJECT LAB', 'LAB UNITS', 'SUBJECT LEC', 'LEC UNITS',
            'LEC hours', 'LAB hours',
        ]
        sheet.append(headers)
        count = 98
        for index in range(1, count + 1):
            code = 'PE 1' if pe1 and index == 1 else f'TEST {index:03d}'
            sheet.append([code, code, f'Test Subject {index}', 2, f'{code}LAB', 1, f'{code}LEC', 1, 1, 3])
        output = BytesIO()
        workbook.save(output)
        output.seek(0)
        return SimpleUploadedFile('Subjectcodes.xlsx', output.read(), content_type='application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')

    def test_subjectcodes_preview_and_confirm(self):
        preview = self.client.post(
            '/api/management/import/subjectcodes/preview/',
            {'file': self.make_workbook()},
            format='multipart',
        )
        self.assertEqual(preview.status_code, 200)
        self.assertEqual(preview.data['row_count'], 98)
        self.assertTrue(preview.data['can_confirm'])
        confirm = self.client.post(
            '/api/management/import/subjectcodes/confirm/',
            {'file': self.make_workbook()},
            format='multipart',
        )
        self.assertEqual(confirm.status_code, 200)
        self.assertTrue(confirm.data['confirmed'])
        self.assertEqual(confirm.data['imported_count'], 98)
        self.assertEqual(Subject.objects.count(), 98)

    def test_real_subjectcodes_workbook_preserves_original_records(self):
        from pathlib import Path
        fixture = Path(__file__).resolve().parents[2] / 'docs' / 'references' / 'Subject_Codes.xlsx'
        if not fixture.is_file():
            self.skipTest('Private school workbook is not present; synthetic import coverage remains enabled.')
        with fixture.open('rb') as source:
            upload = SimpleUploadedFile(
                'Subject_Codes.xlsx',
                source.read(),
                content_type='application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
            )
        preview = self.client.post(
            '/api/management/import/subjectcodes/preview/',
            {'file': upload},
            format='multipart',
        )
        self.assertEqual(preview.status_code, 200)
        self.assertEqual(preview.data['row_count'], 98)
        self.assertTrue(preview.data['can_confirm'])
        with fixture.open('rb') as source:
            confirm_upload = SimpleUploadedFile(
                'Subject_Codes.xlsx',
                source.read(),
                content_type='application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
            )
        confirm = self.client.post(
            '/api/management/import/subjectcodes/confirm/',
            {'file': confirm_upload},
            format='multipart',
        )
        self.assertEqual(confirm.status_code, 200)
        self.assertEqual(confirm.data['imported_count'], 98)
        self.assertTrue(Subject.objects.filter(code='PE 1').exists())
        self.assertFalse(Subject.objects.filter(code__startswith='PATHFIT').exists())

    def test_csv_reordered_mapping_preview_and_confirm(self):
        csv_text = (
            'Ignored,Lab Hours,Title,Code,Lec Hours\n'
            'x,3,Flexible CSV,CSV 101,1\n'
            'y,0,Path Fit Distinct,PATHFIT 1,2\n'
        )
        upload = SimpleUploadedFile('subjects.csv', csv_text.encode('utf-8'), content_type='text/csv')
        preview = self.client.post(
            '/api/management/import/subjectcodes/preview/',
            {
                'file': upload,
                'mapping': '{"code":"Code","title":"Title","lec_units":"Lec Hours","lab_units":"Lab Hours"}',
            },
            format='multipart',
        )
        self.assertEqual(preview.status_code, 200)
        self.assertTrue(preview.data['can_confirm'])
        self.assertEqual(preview.data['row_count'], 2)
        self.assertEqual(preview.data['rows'][0]['calculated_hours'], 10)
        confirm_upload = SimpleUploadedFile('subjects.csv', csv_text.encode('utf-8'), content_type='text/csv')
        confirm = self.client.post(
            '/api/management/import/subjectcodes/confirm/',
            {
                'file': confirm_upload,
                'mapping': '{"code":"Code","title":"Title","lec_units":"Lec Hours","lab_units":"Lab Hours"}',
            },
            format='multipart',
        )
        self.assertEqual(confirm.status_code, 200)
        self.assertEqual(confirm.data['imported_count'], 2)
        self.assertTrue(Subject.objects.filter(code='CSV 101').exists())
        self.assertTrue(Subject.objects.filter(code='PATHFIT 1').exists())

    def test_xlsx_worksheet_and_manual_mapping(self):
        workbook = Workbook()
        ignored = workbook.active
        ignored.title = 'Ignored'
        ignored.append(['Wrong', 'Columns'])
        sheet = workbook.create_sheet('Subjects')
        sheet.append(['NAME', 'LECTURE', 'LABORATORY', 'CODE'])
        sheet.append(['Flexible XLSX', 2, 1, 'XLSX 101'])
        output = BytesIO()
        workbook.save(output)
        output.seek(0)
        upload = SimpleUploadedFile(
            'subjects.xlsx',
            output.read(),
            content_type='application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        )
        preview = self.client.post(
            '/api/management/import/subjectcodes/preview/',
            {
                'file': upload,
                'worksheet': 'Subjects',
                'mapping': '{"code":"CODE","title":"NAME","lec_units":"LECTURE","lab_units":"LABORATORY"}',
            },
            format='multipart',
        )
        self.assertEqual(preview.status_code, 200)
        self.assertTrue(preview.data['can_confirm'])
        self.assertIn('Subjects', preview.data['worksheets'])
        self.assertEqual(preview.data['rows'][0]['calculated_hours'], 5)

    def test_empty_imports_report_missing_headers_and_block_confirmation(self):
        book = Workbook()
        book.create_sheet('Subjects').append(['Code', 'Title', 'LEC', 'LAB'])
        output = BytesIO()
        book.save(output)
        for name, content in [('empty.csv', b''), ('blank.xlsx', output.getvalue())]:
            for step in ('analyze', 'preview', 'confirm'):
                with self.subTest(name=name, step=step):
                    response = self.client.post(
                        f'/api/management/import/subjectcodes/{step}/',
                        {'file': SimpleUploadedFile(name, content)}, format='multipart',
                    )
                    self.assertEqual(response.status_code, 400)
                    self.assertIn('header row', str(response.data))
                    if step == 'analyze' and name.endswith('.xlsx'):
                        self.assertIn('Subjects', response.data['worksheets'])
        self.assertFalse(Subject.objects.exists())

    def test_preview_reports_validity_per_row_and_retains_incomplete_records(self):
        content = b'Code,Title,LEC,LAB\nA,Sample,2,1\nA,Duplicate,1,0\nB,,1,0\n,Missing code,0,1\n'
        response = self.client.post('/api/management/import/subjectcodes/preview/', {
            'file': SimpleUploadedFile('preview.csv', content),
        }, format='multipart')
        self.assertEqual(response.status_code, 200)
        self.assertFalse(response.data['can_confirm'])
        self.assertEqual(response.data['row_count'], 4)
        rows = response.data['rows']
        self.assertEqual([row['valid'] for row in rows], [True, False, False, False])
        self.assertEqual(rows[0]['calculated_hours'], 5)
        self.assertTrue(rows[1]['duplicate_in_file'])
        self.assertEqual(len(response.data['errors']), 3)
        self.assertFalse(Subject.objects.exists())

    def test_class_type_range_and_duplicate_errors(self):
        path = '/api/management/class-types/'
        for end in ('07:00', '19:00'):
            result = self.client.post(path, {'name': 'Day', 'starts_at': '19:00', 'ends_at': end})
            self.assertEqual(result.status_code, 400)
            self.assertIn('ends_at', result.data)
        valid = {'name': 'Day', 'starts_at': '07:00', 'ends_at': '19:00'}
        shift = self.client.post(path, valid)
        self.assertEqual(shift.status_code, 201)
        duplicate = self.client.post(path, valid)
        self.assertEqual(duplicate.status_code, 400)
        self.assertIn('name', duplicate.data)
        detail = f"{path}{shift.data['id']}/"
        self.assertEqual(self.client.patch(detail, {'starts_at': '20:00'}).status_code, 400)
        self.assertEqual(self.client.patch(detail, {'ends_at': '07:00'}).status_code, 400)
        self.assertEqual(self.client.patch(detail, {'starts_at': '08:00'}).status_code, 200)

    def test_invalid_flexible_import_is_atomic(self):
        Subject.objects.create(code='EXISTING', title='Existing', lec_units=1, lab_units=0)
        csv_text = (
            'Code,Title,LEC,LAB\n'
            'NEW 1,Should Not Import,1,1\n'
            'EXISTING,Duplicate,1,0\n'
            'BAD,Invalid Units,not-a-number,1\n'
        )
        upload = SimpleUploadedFile('subjects.csv', csv_text.encode('utf-8'), content_type='text/csv')
        preview = self.client.post(
            '/api/management/import/subjectcodes/preview/',
            {
                'file': upload,
                'mapping': '{"code":"Code","title":"Title","lec_units":"LEC","lab_units":"LAB"}',
            },
            format='multipart',
        )
        self.assertFalse(preview.data['can_confirm'])
        confirm_upload = SimpleUploadedFile('subjects.csv', csv_text.encode('utf-8'), content_type='text/csv')
        confirm = self.client.post(
            '/api/management/import/subjectcodes/confirm/',
            {
                'file': confirm_upload,
                'mapping': '{"code":"Code","title":"Title","lec_units":"LEC","lab_units":"LAB"}',
            },
            format='multipart',
        )
        self.assertEqual(confirm.status_code, 400)
        self.assertFalse(Subject.objects.filter(code='NEW 1').exists())
        self.assertEqual(Subject.objects.filter(code='EXISTING').count(), 1)

    def test_subjectcodes_template_download(self):
        response = self.client.get('/api/management/import/subjectcodes/template/')
        self.assertEqual(response.status_code, 200)
        self.assertIn('spreadsheetml', response['Content-Type'])
        self.assertIn('Subjectcodes_Template.xlsx', response['Content-Disposition'])

    def test_pe_and_pathfit_codes_remain_distinct(self):
        workbook = Workbook()
        sheet = workbook.active
        sheet.title = 'Subjectcodes'
        headers = [
            'SUBCODE', 'SUBJECT CODE', 'DESCRIPTIVE TITLE', 'TOTAL UNITS',
            'SUBJECT LAB', 'LAB UNITS', 'SUBJECT LEC', 'LEC UNITS',
            'LEC hours', 'LAB hours',
        ]
        sheet.append(headers)
        for index in range(1, 99):
            if index == 1:
                code, title = 'PE 1', 'Physical Education 1'
            elif index == 2:
                code, title = 'PATHFIT 1', 'Physical Activity Toward Health and Fitness 1'
            else:
                code, title = f'TEST {index:03d}', f'Test Subject {index}'
            sheet.append([code, code, title, 2, f'{code}LAB', 1, f'{code}LEC', 1, 1, 3])
        output = BytesIO()
        workbook.save(output)
        output.seek(0)
        upload = SimpleUploadedFile(
            'Subjectcodes.xlsx',
            output.read(),
            content_type='application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        )
        preview = self.client.post(
            '/api/management/import/subjectcodes/preview/',
            {'file': upload},
            format='multipart',
        )
        self.assertEqual(preview.status_code, 200)
        self.assertTrue(preview.data['can_confirm'])
        confirm = self.client.post(
            '/api/management/import/subjectcodes/confirm/',
            {'file': SimpleUploadedFile(
                'Subjectcodes.xlsx',
                output.getvalue(),
                content_type='application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
            )},
            format='multipart',
        )
        self.assertEqual(confirm.status_code, 200)
        self.assertTrue(Subject.objects.filter(code='PE 1', title='Physical Education 1').exists())
        self.assertTrue(Subject.objects.filter(code='PATHFIT 1', title='Physical Activity Toward Health and Fitness 1').exists())

    def test_subjectcodes_repeat_prevents_duplicates(self):
        upload = self.make_workbook()
        first = self.client.post(
            '/api/management/import/subjectcodes/confirm/',
            {'file': upload},
            format='multipart',
        )
        self.assertEqual(first.status_code, 200)
        preview = self.client.post(
            '/api/management/import/subjectcodes/preview/',
            {'file': self.make_workbook()},
            format='multipart',
        )
        self.assertEqual(preview.status_code, 200)
        self.assertFalse(preview.data['can_confirm'])

    def test_class_type_settings_and_signatory(self):
        class_type = self.client.post('/api/management/class-types/', {
            'name': 'Day',
            'starts_at': '07:00',
            'ends_at': '19:00',
        })
        self.assertEqual(class_type.status_code, 201)
        settings = self.client.patch('/api/management/settings/', {
            'header_text': 'Cebu Technological University',
        }, format='json')
        self.assertEqual(settings.status_code, 200)
        signatory = self.client.post('/api/management/signatories/', {
            'role': 'Director',
            'full_name': '',
            'position': '',
        })
        self.assertEqual(signatory.status_code, 201)


class P3CurriculumTests(TestCase):
    def setUp(self):
        self.client = APIClient()
        self.director = get_user_model().objects.create_user(
            username='director',
            password='test-director-password',
            is_staff=True,
            is_superuser=True,
        )
        self.client.force_authenticate(self.director)
        self.year = SchoolYear.objects.create(name='2026-2027')
        self.semester = Semester.objects.create(school_year=self.year, term='1')
        self.class_type = ClassType.objects.create(name='Day', starts_at='07:00', ends_at='19:00')
        self.adviser = Teacher.objects.create(first_name='Test', last_name='Adviser')

    def create_curriculum(self, name='BIT-CT-1A', student_count=30, **signers):
        return self.client.post(
            f'/api/management/semesters/{self.semester.id}/curricula/',
            {
                'class_type': self.class_type.id,
                'adviser': self.adviser.id,
                'name': name,
                'major': '',
                'student_count': student_count,
                **signers,
                'assignment': 'Test',
            },
        )

    def test_required_creation_signatories_preserve_blank_history(self):
        legacy = Curriculum.objects.create(semester=self.semester, class_type=self.class_type,
                                           adviser=self.adviser, name='Historical', student_count=20)
        missing = self.create_curriculum('Missing')
        self.assertEqual(missing.status_code, 400)
        for role in ('maker', 'checker', 'approver'):
            self.assertIn(role + '_full_name', missing.data)

        invalid = self.create_curriculum('Invalid', maker_full_name='  ', maker_position='',
                                         checker_full_name='123', checker_position='  ',
                                         approver_full_name='---', approver_position='x' * 201)
        self.assertEqual(invalid.status_code, 400)
        self.assertEqual(set(invalid.data), {role + suffix for role in ('maker', 'checker', 'approver')
                                             for suffix in ('_full_name', '_position')})
        self.assertEqual(Curriculum.objects.count(), 1)
        for model in (Maker, Checker, Approver):
            self.assertFalse(model.objects.exists())

        valid = self.create_curriculum('Complete', maker_full_name='Test Maker',
                                       checker_full_name='Test Checker', approver_full_name='Test Approver')
        self.assertEqual(valid.status_code, 201, valid.data)
        rejected = self.create_curriculum('Cleared', checker_position='   ', maker_full_name='Replacement')
        self.assertEqual(rejected.status_code, 400)
        self.assertIn('checker_position', rejected.data)
        legacy.refresh_from_db()
        for role, model in [('maker', Maker), ('checker', Checker), ('approver', Approver)]:
            self.assertIsNone(getattr(legacy, role + '_id'))
            self.assertEqual(getattr(legacy, role + '_full_name'), '')
            self.assertEqual(getattr(legacy, role + '_position'), '')
            person = model.objects.get()
            self.assertEqual(person.status, 'latest')
            self.assertEqual(valid.data[role], person.pk)
            self.assertEqual(valid.data[role + '_full_name'], person.full_name)
            self.assertTrue(valid.data[role + '_position'])

    def test_signatory_defaults_and_history(self):
        url = '/api/management/signatory-defaults/'
        self.assertEqual(APIClient().get(url).status_code, 403)
        initial = self.client.get(url).data
        self.assertEqual(initial['maker_full_name'], '')
        self.assertEqual(initial['checker_position'], 'Dean of Instruction')
        self.assertEqual(initial['maker_position'], 'OIC-Campus Director')
        self.assertEqual(initial['approver_position'], 'OIC-Campus Director')
        self.assertFalse(Maker.objects.exists())
        first = self.create_curriculum('A', maker_full_name='Test Maker', checker_full_name='Test Checker',
                                       approver_full_name='Test Approver', maker_position='Test Role')
        self.assertEqual(first.status_code, 201, first.data)
        # Only School Settings changes defaults. An individual section is never a campus-wide edit.
        self.assertEqual(self.client.get(url).data, initial)
        config = '/api/management/schedule-signatories/'
        for role in ('maker', 'checker', 'approver'):
            result = self.client.put(config, {
                'role': role, 'full_name': first.data[role+'_full_name'], 'position': first.data[role+'_position'],
                'revision': self.client.get(config).data['revision'], 'mode': 'none',
            }, format='json')
            self.assertEqual(result.status_code, 200, result.data)
        second = self.create_curriculum('B')
        self.assertEqual(second.status_code, 201, second.data)
        for role in ('maker', 'checker', 'approver'):
            self.assertIsNotNone(first.data[role])
            self.assertEqual(first.data[role], second.data[role])
        self.director.first_name = 'Signed'
        self.director.last_name = 'In User'
        self.director.save()
        self.assertEqual(self.client.get(url).data['maker_full_name'], 'Test Maker')
        changed = self.create_curriculum('C', maker_full_name='Signed In User', checker_position='New Role',
                                         approver_full_name='New Approver')
        self.assertEqual(self.client.get(url).data['approver_full_name'], 'Test Approver')
        self.assertEqual(changed.data['maker_full_name'], 'Signed In User')
        old = Curriculum.objects.get(pk=first.data['id'])
        self.assertEqual(old.maker_full_name, 'Test Maker')
        self.assertEqual(old.checker_position, 'Dean of Instruction')
        self.assertEqual(old.approver_full_name, 'Test Approver')
        for model in (Maker, Checker, Approver):
            self.assertEqual(model.objects.filter(status__isnull=True).count(), 1)
        reused = self.create_curriculum('D', maker_full_name=' TEST   maker ', maker_position='test role')
        self.assertEqual(reused.data['maker'], old.maker_id)
        self.assertEqual(Maker.objects.get(status='latest').pk, old.maker_id)
        self.assertEqual(Maker.objects.count(), 2)
        self.client.patch(f'/api/management/curricula/{old.pk}/', {'maker_full_name': 'Replacement'})
        old.refresh_from_db()
        self.assertEqual(old.maker_full_name, 'Test Maker')
        page = self.client.get(f'/api/management/curricula/{old.pk}/print/')
        self.assertContains(page, 'Test Approver')
        self.assertNotContains(page, 'New Approver')

    def test_signatory_constraints(self):
        for model in (Maker, Checker, Approver):
            model.objects.create(full_name='One', position='Title', status='latest')
            for name, status in [(' ONE ', None), ('Two', 'latest'), ('Two', 'LATEST'), ('Two', 'other')]:
                with self.assertRaises(IntegrityError), transaction.atomic():
                    model.objects.create(full_name=name, position='Title', status=status)

    def test_signatory_rollback(self):
        self.create_curriculum('A', maker_full_name='Original', checker_full_name='Original Checker',
                               approver_full_name='Original Approver')
        with patch.object(Curriculum, 'save', side_effect=IntegrityError):
            failed = self.create_curriculum('B', maker_full_name='Replacement',
                                            checker_full_name='Checker', approver_full_name='Approver')
        self.assertEqual(failed.status_code, 409)
        self.assertEqual(Maker.objects.get().status, 'latest')
        self.assertEqual(Maker.objects.get().full_name, 'Original')
        self.assertEqual(Checker.objects.get().full_name, 'Original Checker')
        self.assertEqual(Approver.objects.get().full_name, 'Original Approver')
        self.assertFalse(Curriculum.objects.filter(name='B').exists())

    def create_signed_curriculum(self, **kwargs):
        return self.create_curriculum(maker_full_name='Test Maker', checker_full_name='Test Checker',
                                      approver_full_name='Test Approver', **kwargs)

    def test_negative_and_duplicate_curriculum_validation(self):
        negative = self.create_signed_curriculum(student_count=-5)
        self.assertEqual(negative.status_code, 400)
        first = self.create_signed_curriculum()
        duplicate = self.create_signed_curriculum()
        self.assertEqual(first.status_code, 201)
        self.assertEqual(duplicate.status_code, 400)

    def test_eight_subject_totals_and_preparation_count(self):
        created = self.create_signed_curriculum()
        curriculum_id = created.data['id']
        subjects = []
        for index in range(8):
            if index < 5:
                lec_units, lab_units = 3, 1
            elif index < 7:
                lec_units, lab_units = 2, 0
            else:
                lec_units, lab_units = 1, 0
            subject = Subject.objects.create(
                code=f'TEST {index + 1}',
                title=f'Test Subject {index + 1}',
                lec_units=lec_units,
                lab_units=lab_units,
            )
            subjects.append(subject)
            response = self.client.post(
                f'/api/management/curricula/{curriculum_id}/subjects/',
                {'subject': subject.id},
            )
            self.assertEqual(response.status_code, 201)
        detail = self.client.get(f'/api/management/curricula/{curriculum_id}/')
        self.assertEqual(detail.status_code, 200)
        self.assertEqual(detail.data['total_units'], 25)
        self.assertEqual(detail.data['hours_per_week'], 35)
        self.assertEqual(detail.data['preparations'], 8)
        self.assertEqual(len(detail.data['curriculum_subjects']), 8)

    def test_subject_snapshot_is_not_changed_by_master_edit(self):
        subject = Subject.objects.create(code='SNAP 1', title='Snapshot Subject', lec_units=2, lab_units=1)
        created = self.create_signed_curriculum()
        curriculum_id = created.data['id']
        added = self.client.post(
            f'/api/management/curricula/{curriculum_id}/subjects/',
            {'subject': subject.id},
        )
        self.assertEqual(added.status_code, 201)
        subject.title = 'Changed Master Title'
        subject.lec_units = 9
        subject.lab_units = 9
        subject.save()
        detail = self.client.get(f'/api/management/curricula/{curriculum_id}/')
        selected = detail.data['curriculum_subjects'][0]
        self.assertEqual(selected['subject_title'], 'Snapshot Subject')
        self.assertEqual(selected['copied_lec_units'], 2)
        self.assertEqual(selected['copied_lab_units'], 1)

    def test_remove_and_add_subject_updates_preparation_count(self):
        created = self.create_signed_curriculum()
        curriculum_id = created.data['id']
        subject1 = Subject.objects.create(code='PREP 1', title='Prep 1', lec_units=1, lab_units=0)
        subject2 = Subject.objects.create(code='PREP 2', title='Prep 2', lec_units=1, lab_units=0)
        first = self.client.post(f'/api/management/curricula/{curriculum_id}/subjects/', {'subject': subject1.id})
        second = self.client.post(f'/api/management/curricula/{curriculum_id}/subjects/', {'subject': subject2.id})
        self.assertEqual(first.status_code, 201)
        self.assertEqual(second.status_code, 201)
        detail = self.client.get(f'/api/management/curricula/{curriculum_id}/')
        self.assertEqual(detail.data['preparations'], 2)
        removed = self.client.delete(f"/api/management/curriculum-subjects/{first.data['id']}/")
        self.assertEqual(removed.status_code, 204)
        detail = self.client.get(f'/api/management/curricula/{curriculum_id}/')
        self.assertEqual(detail.data['preparations'], 1)


class P4SchedulingTests(TestCase):
    def setUp(self):
        self.client = APIClient()
        self.director = get_user_model().objects.create_user(
            username='director',
            password='test-director-password',
            is_staff=True,
            is_superuser=True,
        )
        self.client.force_authenticate(self.director)
        self.year = SchoolYear.objects.create(name='2026-2027')
        self.semester = Semester.objects.create(school_year=self.year, term='1')
        self.class_type = ClassType.objects.create(name='Day', starts_at='07:00', ends_at='19:00')
        self.adviser = Teacher.objects.create(first_name='Adviser', last_name='One')
        self.teacher = Teacher.objects.create(first_name='Teacher', last_name='One')
        self.room = Room.objects.create(name='P4-Room')
        self.subject = Subject.objects.create(code='P4-101', title='P4 Subject', lec_units=2, lab_units=1)
        self.curriculum = Curriculum.objects.create(
            semester=self.semester,
            class_type=self.class_type,
            adviser=self.adviser,
            name='P4-Curriculum',
            student_count=30,
        )
        self.curriculum_subject = CurriculumSubject.objects.create(
            curriculum=self.curriculum,
            subject=self.subject,
            lec_instructor=self.teacher,
            lab_instructor=self.teacher,
            copied_lec_units=2,
            copied_lab_units=1,
            copied_lec_hours=2,
            copied_lab_hours=3,
            copied_subject_code='P4-101',
            copied_subject_title='P4 Subject',
        )

    def post_meeting(self, data):
        return self.client.post(
            f'/api/management/curriculum-subjects/{self.curriculum_subject.id}/meetings/',
            data,
        )

    def test_lunch_create(self):
        data = dict(instructor=self.teacher.id, room=self.room.id, component='LAB', day='Saturday')
        for start, duration in [('11:59', 30), ('12:00', 60), ('12:15', 30),
                                ('12:59', 30), ('11:30', 120)]:
            with self.subTest(start=start, duration=duration):
                response = self.post_meeting(dict(data, start_time=start, duration_minutes=duration))
                self.assertEqual(response.status_code, 400)
                self.assertIn('12:00-13:00', response.data['detail'])
        self.assertFalse(Meeting.objects.exists())
        for start in ('11:00', '13:00'):
            response = self.post_meeting(dict(data, start_time=start, duration_minutes=60))
            self.assertEqual(response.status_code, 201, response.data)

    def test_lunch_edit(self):
        response = self.post_meeting(dict(instructor=self.teacher.id, room=self.room.id,
                                          component='LEC', day='Sunday', start_time='11:00',
                                          duration_minutes=60))
        self.assertEqual(response.status_code, 201)
        meeting = Meeting.objects.get()
        url = f'/api/management/meetings/{meeting.pk}/'
        for change in ({'duration_minutes': 61}, {'start_time': '12:59'}):
            response = self.client.patch(url, change)
            self.assertEqual(response.status_code, 400)
            self.assertIn('12:00-13:00', response.data['detail'])
            meeting.refresh_from_db()
            self.assertEqual(str(meeting.start_time), '11:00:00')
            self.assertEqual(str(meeting.end_time), '12:00:00')
        for start in ('13:00', '11:00'):
            self.assertEqual(self.client.patch(url, {'start_time': start}).status_code, 200)

    def test_lunch_shared_session(self):
        other = Curriculum.objects.create(semester=self.semester, class_type=self.class_type,
                                          adviser=self.adviser, name='Second section', student_count=30)
        item = CurriculumSubject.objects.create(curriculum=other, subject=self.subject, copied_lec_hours=2,
                                                 lec_instructor=self.teacher)
        data = dict(instructor=self.teacher.id, room=self.room.id, component='LEC', day='Wednesday',
                    participants=[{'curriculum_subject': row.pk} for row in (self.curriculum_subject, item)])
        for start, duration in [('11:30', 120), ('12:00', 30), ('12:59', 30)]:
            response = self._review_and_confirm(dict(data, start_time=start, duration_minutes=duration))
            self.assertEqual(response.status_code, 400)
            self.assertIn('12:00-13:00', response.data['detail'])
        for model in (SharedTeachingSession, SharedTeachingSessionParticipant, Meeting):
            self.assertFalse(model.objects.exists())
        for start in ('11:00', '13:00'):
            response = self._review_and_confirm(dict(data, start_time=start, duration_minutes=60))
            self.assertEqual(response.status_code, 201, response.data)
        self.assertEqual(SharedTeachingSession.objects.count(), 2)
        self.assertEqual(SharedTeachingSessionParticipant.objects.count(), 4)
        self.assertEqual(Meeting.objects.count(), 4)

    def test_lunch_model_validation(self):
        from django.core.exceptions import ValidationError

        data = dict(instructor=self.teacher, room=self.room, component='LEC', day='Friday',
                    start_time='11:59:59', end_time='12:00:01')
        for row in (Meeting(curriculum_subject=self.curriculum_subject, **data),
                    SharedTeachingSession(**data)):
            with self.assertRaisesMessage(ValidationError, '12:00-13:00'):
                row.full_clean()
            with self.assertRaisesMessage(ValidationError, '12:00-13:00'):
                row.save()

    def test_invalid_durations(self):
        for field in ({'duration_minutes': 1440}, {'length_hours': 'invalid'}):
            response = self.post_meeting(dict(instructor=self.teacher.id, room=self.room.id,
                                              component='LEC', day='Monday', start_time='07:00', **field))
            self.assertEqual(response.status_code, 400)
        self.assertFalse(Meeting.objects.exists())

    def test_component_minute_limits_create_edit(self):
        for component, day, limit in [('LEC', 'Monday', 120), ('LAB', 'Tuesday', 180)]:
            data = dict(instructor=self.teacher.id, room=self.room.id, day=day,
                        start_time='07:00', component=component, duration_minutes=limit - 29)
            first = self.post_meeting(data)
            self.assertEqual(first.status_code, 201, first.data)
            data.update(start_time='13:00', duration_minutes=30)
            excess = self.post_meeting(data)
            self.assertEqual(excess.status_code, 400)
            self.assertIn('remaining ' + component, excess.data['detail'])
            url = f"/api/management/meetings/{first.data['id']}/"
            self.assertEqual(self.client.patch(url, {'duration_minutes': limit}).status_code, 200)
            excess = self.client.patch(url, {'duration_minutes': limit + 1})
            self.assertEqual(excess.status_code, 400)
            self.assertIn('remaining ' + component, excess.data['detail'])
            self.assertEqual(Meeting.objects.get(pk=first.data['id']).end_time.hour, 7 + limit // 60)

    def test_remaining_hours_and_end_time(self):
        first = self.post_meeting({
            'instructor': self.teacher.id,
            'room': self.room.id,
            'component': 'LEC',
            'day': 'Monday',
            'start_time': '07:00',
            'duration_minutes': 120,
        })
        self.assertEqual(first.status_code, 201)
        meeting = Meeting.objects.get(pk=first.data['id'])
        self.assertEqual(meeting.start_time.strftime('%H:%M'), '07:00')
        self.assertEqual(meeting.end_time.strftime('%H:%M'), '09:00')
        excess = self.post_meeting({
            'instructor': self.teacher.id,
            'room': self.room.id,
            'component': 'LEC',
            'day': 'Tuesday',
            'start_time': '09:00',
            'duration_minutes': 60,
        })
        self.assertEqual(excess.status_code, 400)

    def test_teacher_room_and_curriculum_conflicts(self):
        first = self.post_meeting({
            'instructor': self.teacher.id,
            'room': self.room.id,
            'component': 'LEC',
            'day': 'Monday',
            'start_time': '07:00',
            'duration_minutes': 60,
        })
        self.assertEqual(first.status_code, 201)
        overlap = self.post_meeting({
            'instructor': self.teacher.id,
            'room': self.room.id,
            'component': 'LEC',
            'day': 'Monday',
            'start_time': '07:30',
            'duration_minutes': 60,
        })
        self.assertEqual(overlap.status_code, 400)

    def test_touching_times_are_allowed_and_direct_api_is_authoritative(self):
        first = self.post_meeting({
            'instructor': self.teacher.id,
            'room': self.room.id,
            'component': 'LEC',
            'day': 'Monday',
            'start_time': '07:00',
            'duration_minutes': 60,
        })
        self.assertEqual(first.status_code, 201)
        touching = self.post_meeting({
            'instructor': self.teacher.id,
            'room': self.room.id,
            'component': 'LEC',
            'day': 'Monday',
            'start_time': '08:00',
            'duration_minutes': 60,
        })
        self.assertEqual(touching.status_code, 201)

    def test_day_and_night_range_validation(self):
        invalid = self.post_meeting({
            'instructor': self.teacher.id,
            'room': self.room.id,
            'component': 'LEC',
            'day': 'Monday',
            'start_time': '06:00',
            'duration_minutes': 60,
        })
        self.assertEqual(invalid.status_code, 400)

    shared_url = '/api/management/shared-sessions/'

    def _assert_admin_read_only(self, obj, changes):
        model = type(obj)
        prefix = 'admin:core_' + model._meta.model_name
        listing = reverse(prefix + '_changelist')
        detail = reverse(prefix + '_change', args=[obj.pk])
        before = list(model.objects.order_by('pk').values())
        with self.subTest(model=model.__name__):
            self.assertEqual(self.client.get(listing).status_code, 200)
            page = self.client.get(detail)
            self.assertEqual(page.status_code, 200)
            self.assertFalse(page.context['has_change_permission'])
            self.assertFalse(page.context['has_delete_permission'])
            self.assertFalse(page.context['has_add_permission'])
            self.assertEqual(self.client.post(reverse(prefix + '_add'), changes).status_code, 403)
            self.assertEqual(self.client.post(detail, changes).status_code, 403)
            self.assertEqual(self.client.post(reverse(prefix + '_delete', args=[obj.pk]),
                                              {'post': 'yes'}).status_code, 403)
            self.client.post(listing, {'action': 'delete_selected', '_selected_action': obj.pk,
                                       'index': 0, 'post': 'yes'})
            self.assertEqual(list(model.objects.order_by('pk').values()), before)

    def test_cr_t12_admin_scheduling(self):
        group = self._create_group(self.curriculum_subject, self._section('Other'))
        self.client.force_login(self.director)
        self._assert_admin_read_only(self.semester, {'term': '2'})
        self._assert_admin_read_only(self.class_type, {'starts_at': '01:00', 'ends_at': '23:00'})
        self._assert_admin_read_only(self.curriculum, {'status': 'Published'})
        self._assert_admin_read_only(self.curriculum_subject, {'copied_lec_hours': 99, 'copied_lab_hours': 99})
        self._assert_admin_read_only(group, {'authorization_status': 'Revoked'})
        self._assert_admin_read_only(group.participants.first(), {'component': 'LAB'})
        self._assert_admin_read_only(group.meetings.first(), {
            'instructor': self.teacher.pk, 'room': self.room.pk, 'day': 'Monday',
            'curriculum_subject': self.curriculum_subject.pk, 'component': 'LEC',
            'start_time': '06:00', 'end_time': '14:00', 'shared_session': '',
        })
        self.assertEqual(group.meetings.count(), 2)
        self.assertEqual(group.participants.count(), 2)
        self.assertEqual(self.client.get(reverse('admin:core_room_add')).status_code, 200)

    def test_cr_t13_admin_signatories(self):
        self.client.force_login(self.director)
        changes = {}
        for model in (Maker, Checker, Approver):
            key = model._meta.model_name
            person = model.objects.create(full_name='Sample ' + key, position='Original', status='latest')
            self.assertTrue(admin.site.is_registered(model))
            self._assert_admin_read_only(person, {'status': '', 'full_name': 'Replacement'})
            person.refresh_from_db()
            self.assertEqual(person.status, 'latest')
            setattr(self.curriculum, key, person)
            setattr(self.curriculum, key + '_full_name', person.full_name)
            setattr(self.curriculum, key + '_position', person.position)
            changes.update({key: '', key + '_full_name': 'Replacement', key + '_position': 'Changed'})
        self.curriculum.save()
        self._assert_admin_read_only(self.curriculum, changes)
        self._assert_admin_read_only(self._section('Historical').curriculum, changes)
        self._assert_admin_read_only(Signatory.objects.create(role='Legacy'), {'full_name': 'Replacement'})
        for model in (Maker, Checker, Approver):
            self.assertEqual(model.objects.get().status, 'latest')

    def _section(self, name, semester=None):
        curriculum = Curriculum.objects.create(
            semester=semester or self.semester, class_type=self.class_type,
            adviser=self.adviser, name=name, student_count=20,
        )
        return CurriculumSubject.objects.create(
            curriculum=curriculum, subject=self.subject, copied_lec_hours=2, copied_lab_hours=3,
            lec_instructor=self.teacher, lab_instructor=self.teacher,
        )

    def _review_and_confirm(self, changes, session=None, delete=False):
        data = {'session_type': 'combined'}
        if session:
            session.refresh_from_db()
            data.update(session_id=session.pk, instructor=session.instructor_id, room=session.room_id,
                        component=session.component, day=session.day, start_time=session.start_time.strftime('%H:%M'),
                        duration_minutes=(session.end_time.hour - session.start_time.hour) * 60
                        + session.end_time.minute - session.start_time.minute,
                        participants=[{'curriculum_subject': p.curriculum_subject_id} for p in session.participants.all()],
                        delete=delete)
        data.update(changes)
        preview = self.client.post(self.shared_url + 'preview/', data, format='json')
        if preview.status_code != 200:
            return preview
        target = self.shared_url + (f'{session.pk}/' if session else '')
        send = self.client.delete if delete else self.client.patch if session else self.client.post
        return send(target, {'confirmation': preview.data['confirmation']}, format='json')

    def _group(self, *items, **changes):
        data = dict(instructor=self.teacher.pk, room=self.room.pk, day='Monday', component='LEC',
                    start_time='09:00', duration_minutes=60,
                    participants=[{'curriculum_subject': item.pk} for item in items])
        data.update(changes)
        return self._review_and_confirm(data)

    def _create_group(self, *items, **changes):
        response = self._group(*items, **changes)
        self.assertEqual(response.status_code, 201, response.data)
        return SharedTeachingSession.objects.get(pk=response.data['id'])

    def test_cr_t01_different_sessions(self):
        from .views import _meeting_conflict

        a, b, c = [self._section(name) for name in ('A', 'B', 'C')]
        first = self._create_group(self.curriculum_subject, a)
        second = self._create_group(b, c, start_time='10:00')
        response = self._review_and_confirm({'start_time': '09:30'}, second)
        self.assertEqual(response.status_code, 400)
        second.refresh_from_db()
        self.assertEqual(second.start_time.hour, 10)
        # Model two authorized, internally consistent but conflicting historical groups.
        # Both would pass the former independent membership lookup.
        second.start_time, second.end_time = first.start_time, first.end_time
        second.save()
        second.meetings.update(start_time=first.start_time, end_time=first.end_time)
        candidate = second.meetings.first()
        conflict, reason = _meeting_conflict(candidate, exclude_id=candidate.pk)
        self.assertEqual(reason, 'Teacher conflict')
        self.assertEqual(conflict.shared_session_id, first.pk)

    def test_cr_t02_authorized_group(self):
        from .views import _authorized_shared_overlap, _meeting_conflict

        session = self._create_group(self.curriculum_subject, self._section('B'), duration_minutes=90)
        left, right = session.meetings.all()
        self.assertTrue(_authorized_shared_overlap(left, right))
        self.assertEqual(_meeting_conflict(left, exclude_id=left.pk), (None, None))
        self.assertEqual(session.participants.count(), 2)
        response = self.post_meeting(dict(instructor=self.teacher.pk, room=self.room.pk, component='LAB',
                                          day='Monday', start_time='09:30', duration_minutes=30,
                                          shared_session=session.pk))
        self.assertEqual(response.status_code, 400)
        self.assertEqual(session.meetings.count(), 2)

    def test_cr_t03_invalid_relationships(self):
        from .views import _authorized_shared_overlap

        session = self._create_group(self.curriculum_subject, self._section('B'))
        left, right = session.meetings.order_by('pk')
        for field, value in [('instructor_id', self.adviser.pk), ('room_id', self.room.pk + 1),
                             ('day', 'Tuesday'), ('component', 'LAB'), ('start_time', right.end_time),
                             ('end_time', right.start_time), ('shared_session_id', None)]:
            with self.subTest(field=field):
                original = getattr(right, field)
                setattr(right, field, value)
                self.assertFalse(_authorized_shared_overlap(left, right))
                setattr(right, field, original)
        session.authorization_status = 'Revoked'
        session.save()
        self.assertFalse(_authorized_shared_overlap(left, right))
        session.authorization_status = 'Authorized'
        session.save()
        session.participants.filter(curriculum_subject=right.curriculum_subject).update(curriculum=left.curriculum_subject.curriculum)
        self.assertFalse(_authorized_shared_overlap(left, right))
        self.assertEqual(self._review_and_confirm({}, session, delete=True).status_code, 400)
        session.meetings.update(shared_session=None)
        self.assertEqual(self.client.delete(f'/api/management/meetings/{left.pk}/').status_code, 409)
        self.assertEqual(Meeting.objects.count(), 2)

    def test_cr_t04_participant_validation(self):
        other = self._section('Other', Semester.objects.create(school_year=self.year, term='2'))
        item = self.curriculum_subject
        self.assertEqual(self._group(item, item).status_code, 400)
        self.assertEqual(self._group(item, other).status_code, 400)
        self.assertEqual(self._group(participants=[{'curriculum_subject': item.pk, 'component': 'LAB'}]).status_code, 400)
        for model in (Meeting, SharedTeachingSession, SharedTeachingSessionParticipant):
            self.assertFalse(model.objects.exists())
        session = self._create_group(item, self._section('B'))
        for row in (session.participants.first(), session.meetings.first()):
            with self.assertRaises(IntegrityError), transaction.atomic():
                row.pk = None
                row.save(force_insert=True)
        response = self._review_and_confirm({
            'participants': [{'curriculum_subject': item.pk}] * 2,
        }, session)
        self.assertEqual(response.status_code, 400)
        self.assertEqual(session.participants.count(), 2)

    def test_cr_t05_group_lifecycle(self):
        from .serializers import CurriculumSubjectSerializer

        a, b, c = self.curriculum_subject, self._section('B'), self._section('C')
        for item in (a, b, c):
            Meeting.objects.create(curriculum_subject=item, instructor=self.teacher, room=self.room,
                                   day=['Tuesday', 'Wednesday', 'Thursday'][(a, b, c).index(item)],
                                   component='LAB', start_time='07:00', end_time='10:00')
        session = self._create_group(a, b, duration_minutes=120)
        Curriculum.objects.filter(pk__in=[a.curriculum_id, b.curriculum_id]).update(status='Published')
        ids = set(session.meetings.values_list('pk', flat=True))
        single = f'/api/management/meetings/{min(ids)}/'
        self.assertEqual(self.client.patch(single, {'day': 'Friday'}).status_code, 409)
        self.assertEqual(self.client.delete(single).status_code, 409)
        self.assertEqual(self._review_and_confirm({'day': 'Friday'}, session).status_code, 409)
        self.assertEqual(Curriculum.objects.filter(status='Published').count(), 2)
        for section_id in (a.curriculum_id, b.curriculum_id):
            self.assertEqual(self.client.post('/api/management/actions/curricula/', {
                'action': 'unpublish', 'ids': [section_id]}, format='json').status_code, 200)
        for change in ({'start_time': '11:00'}, {'duration_minutes': 121}):
            self.assertEqual(self._review_and_confirm(change, session).status_code, 400)
        with patch('core.views.SharedSessionAuthorization.objects.create', side_effect=RuntimeError):
            with self.assertRaises(RuntimeError):
                self._review_and_confirm({'day': 'Friday'}, session)
            with self.assertRaises(RuntimeError):
                self._review_and_confirm({}, session, delete=True)
        self.assertEqual(session.meetings.filter(day='Monday').count(), 2)
        self.assertEqual(session.participants.count(), 2)
        self.assertEqual(self._review_and_confirm({'start_time': '10:00'}, session).status_code, 200)
        self.assertEqual(set(session.meetings.values_list('pk', flat=True)), ids)
        self.assertEqual(Curriculum.objects.filter(status='Published').count(), 0)
        self.assertEqual(self._review_and_confirm({'duration_minutes': 75}, session).status_code, 200)
        for item in (a, b):
            item.curriculum.refresh_from_db()
            self.assertEqual(item.curriculum.status, 'Draft')
            self.assertEqual(CurriculumSubjectSerializer(item).data['lec_remaining'], 0.75)
        response = self._review_and_confirm({
            'participants': [{'curriculum_subject': item.pk} for item in (a, c)], 'duration_minutes': 120,
        }, session)
        self.assertEqual(response.status_code, 200, response.data)
        self.assertEqual(CurriculumSubjectSerializer(b).data['lec_remaining'], 2)
        Curriculum.objects.filter(pk__in=[a.curriculum_id, c.curriculum_id]).update(status='Published')
        self.assertEqual(self._review_and_confirm({}, session, delete=True).status_code, 409)
        for section_id in (a.curriculum_id, c.curriculum_id):
            self.assertEqual(self.client.post('/api/management/actions/curricula/', {
                'action': 'unpublish', 'ids': [section_id]}, format='json').status_code, 200)
        self.assertEqual(self._review_and_confirm({}, session, delete=True).status_code, 204)
        self.assertFalse(SharedTeachingSession.objects.exists())
        self.assertFalse(SharedTeachingSessionParticipant.objects.exists())
        self.assertFalse(Meeting.objects.filter(component='LEC').exists())
        self.assertEqual(Meeting.objects.filter(component='LAB').count(), 3)
        for item in (a, b, c):
            item.curriculum.refresh_from_db()
            self.assertEqual(item.curriculum.status, 'Draft')
            self.assertEqual(CurriculumSubjectSerializer(item).data['lec_remaining'], 2)

    def test_authorized_shared_teaching_session(self):
        second_subject = Subject.objects.create(code='P4-102', title='P4 Shared', lec_units=1, lab_units=0)
        second_curriculum_subject = CurriculumSubject.objects.create(
            curriculum=self._section('Second').curriculum,
            subject=second_subject,
            lec_instructor=self.teacher,
            lab_instructor=self.teacher,
            copied_lec_units=1,
            copied_lab_units=0,
            copied_lec_hours=1,
            copied_lab_hours=0,
            copied_subject_code='P4-102',
            copied_subject_title='P4 Shared',
        )
        response = self._review_and_confirm({
            'instructor': self.teacher.id,
            'room': self.room.id,
            'component': 'LEC',
            'day': 'Monday',
            'start_time': '10:00',
            'duration_minutes': 60,
            'participants': [
                {'curriculum_subject': self.curriculum_subject.id, 'component': 'LEC'},
                {'curriculum_subject': second_curriculum_subject.id, 'component': 'LEC'},
            ],
        })
        self.assertEqual(response.status_code, 201)
        self.assertEqual(Meeting.objects.filter(day='Monday', start_time='10:00').count(), 2)

class P5PublishingAndPublicTests(TestCase):
    def setUp(self):
        self.client = APIClient()
        self.director = get_user_model().objects.create_user(
            username='p5-director',
            password='test-director-password',
            is_staff=True,
            is_superuser=True,
        )
        self.client.force_authenticate(self.director)
        self.year = SchoolYear.objects.create(name='2026-2027')
        self.semester = Semester.objects.create(school_year=self.year, term='1')
        self.class_type = ClassType.objects.create(name='Day', starts_at='07:00', ends_at='19:00')
        self.adviser = Teacher.objects.create(first_name='Adviser', last_name='One')
        self.instructor = Teacher.objects.create(first_name='Teacher', last_name='One')
        self.room = Room.objects.create(name='P5-Room')
        self.subject = Subject.objects.create(code='P5-101', title='P5 Subject', lec_units=1, lab_units=0)
        self.curriculum = Curriculum.objects.create(
            semester=self.semester,
            class_type=self.class_type,
            adviser=self.adviser,
            name='P5-Curriculum',
            maker_full_name='Test Maker', maker_position='Director',
            checker_full_name='Test Checker', checker_position='Dean',
            approver_full_name='Test Approver', approver_position='Director',
            student_count=30,
        )
        self.curriculum_subject = CurriculumSubject.objects.create(
            curriculum=self.curriculum,
            subject=self.subject,
            lec_instructor=self.instructor,
            lab_instructor=self.instructor,
            copied_lec_units=1,
            copied_lab_units=0,
            copied_lec_hours=1,
            copied_lab_hours=0,
            copied_subject_code='P5-101',
            copied_subject_title='P5 Subject',
        )

    def _book(self, **overrides):
        payload = {
            'instructor': self.instructor.pk, 'room': self.room.pk, 'component': 'LEC',
            'day': 'Monday', 'start_time': '07:00', 'duration_minutes': 60,
        }
        return self.client.post(
            f'/api/management/curriculum-subjects/{self.curriculum_subject.pk}/meetings/',
            {**payload, **overrides}, format='json',
        )

    def _publish(self):
        return self.client.post(f'/api/management/curricula/{self.curriculum.pk}/publish/')

    def _unpublish(self):
        response = self.client.post('/api/management/actions/curricula/', {
            'action': 'unpublish', 'ids': [self.curriculum.pk]}, format='json')
        self.assertEqual(response.status_code, 200, response.data)

    def test_subject_snapshot_is_immutable_and_booked_instructor_is_protected(self):
        path = f'/api/management/curriculum-subjects/{self.curriculum_subject.pk}/'
        for field in ('subject', 'copied_lec_hours', 'copied_lab_hours', 'copied_lec_units', 'copied_lab_units'):
            with self.subTest(field=field):
                response = self.client.patch(path, {field: 2, 'lec_instructor': self.adviser.pk}, format='json')
                self.assertEqual(response.status_code, 400)
        self.curriculum_subject.refresh_from_db()
        self.assertEqual(self.curriculum_subject.copied_lec_hours, 1)
        self.assertEqual(self.curriculum_subject.lec_instructor, self.instructor)
        self.assertEqual(self.client.patch(path, {'lec_instructor': self.adviser.pk}).status_code, 200)
        self.assertEqual(self._book().status_code, 400)
        self.assertEqual(self.client.patch(path, {'lec_instructor': self.instructor.pk}).status_code, 200)
        self.assertEqual(self._book().status_code, 201)
        for instructor in (self.adviser.pk, None):
            self.assertEqual(self.client.patch(path, {'lec_instructor': instructor}, format='json').status_code, 409)
        self.assertEqual(self._publish().status_code, 200)
        self.assertEqual(self.client.patch(path, {'lec_instructor': self.adviser.pk}).status_code, 409)
        self.curriculum.refresh_from_db()
        self.assertEqual(self.curriculum.status, 'Published')

    def test_class_changes_preserve_all_meeting_intervals_and_allow_exact_boundaries(self):
        self.assertEqual(self._book().status_code, 201)
        self.assertEqual(self._publish().status_code, 200)
        section = f'/api/management/curricula/{self.curriculum.pk}/'
        shift = f'/api/management/class-types/{self.class_type.pk}/'
        night = ClassType.objects.create(name='Night', starts_at='16:00', ends_at='21:00')
        response = self.client.patch(section, {'class_type': night.pk, 'name': 'Rejected'}, format='json')
        self.assertEqual(response.status_code, 409)
        for change in ({'starts_at': '07:01'}, {'ends_at': '07:59'}):
            self.assertEqual(self.client.patch(shift, change).status_code, 400)
        self.curriculum.refresh_from_db()
        self.assertEqual(self.curriculum.name, 'P5-Curriculum')
        self.assertEqual(self.curriculum.class_type, self.class_type)
        self.assertEqual(self.curriculum.status, 'Published')
        self.assertEqual(self.client.patch(shift, {'ends_at': '08:00'}).status_code, 200)
        self._unpublish()
        self.assertEqual(self.client.patch(section, {'class_type': night.pk}, format='json').status_code, 400)
        morning = ClassType.objects.create(name='Morning', starts_at='07:00', ends_at='08:00')
        self.assertEqual(self.client.patch(section, {'class_type': morning.pk}).status_code, 200)

    def test_day_and_duration_validation_on_create_and_edit(self):
        invalid = [
            {'day': 'Funday'}, {'day': ['Monday']}, {'duration_minutes': 30.5},
            {'duration_minutes': None, 'length_hours': '0.51'},
        ]
        for change in invalid:
            self.assertEqual(self._book(**change).status_code, 400)
        self.assertEqual(self._book(day='Sunday', duration_minutes=None, length_hours=0.5).status_code, 201)
        meeting = Meeting.objects.get()
        path = f'/api/management/meetings/{meeting.pk}/'
        for change in invalid:
            self.assertEqual(self.client.patch(path, change, format='json').status_code, 400)
        meeting.refresh_from_db()
        self.assertEqual((meeting.day, str(meeting.end_time)), ('Sunday', '07:30:00'))
        self.assertEqual(self.client.patch(path, {'duration_minutes': '31'}).status_code, 200)
        meeting.refresh_from_db()
        self.assertEqual(str(meeting.end_time), '07:31:00')

    def test_invalid_stored_meetings_cannot_count_toward_publication(self):
        self.assertEqual(self._book().status_code, 201)
        Meeting.objects.update(day='Funday')
        self.assertEqual(self._publish().status_code, 400)
        Meeting.objects.update(day='Monday', start_time='06:59', end_time='07:59')
        self.assertEqual(self._publish().status_code, 400)
        self.curriculum.refresh_from_db()
        self.assertEqual(self.curriculum.status, 'Draft')

    def test_public_teacher_visibility_requires_published_meetings_even_without_term(self):
        self.assertEqual(self._book().status_code, 201)
        guest = APIClient()
        path = '/api/public/teachers/'
        for params in ({}, {'semester': self.semester.pk}):
            self.assertEqual(guest.get(path, params).data, [])
            self.assertEqual(guest.get(f'{path}{self.instructor.pk}/schedule/', params).status_code, 404)
        self.assertEqual(self._publish().status_code, 200)
        for params in ({}, {'semester': self.semester.pk}):
            self.assertEqual([row['id'] for row in guest.get(path, params).data], [self.instructor.pk])
            self.assertEqual(guest.get(f'{path}{self.instructor.pk}/schedule/', params).status_code, 200)
            self.assertEqual(guest.get(f'{path}{self.adviser.pk}/schedule/', params).status_code, 404)

    def test_incomplete_curriculum_cannot_be_published(self):
        response = self.client.post(f'/api/management/curricula/{self.curriculum.id}/publish/')
        self.assertEqual(response.status_code, 400)
        self.curriculum.refresh_from_db()
        self.assertEqual(self.curriculum.status, 'Draft')

    def test_complete_curriculum_requires_unpublishing_before_edits(self):
        meeting = Meeting.objects.create(
            curriculum_subject=self.curriculum_subject,
            instructor=self.instructor,
            room=self.room,
            component='LEC',
            day='Monday',
            start_time='07:00',
            end_time='08:00',
        )
        published = self.client.post(f'/api/management/curricula/{self.curriculum.id}/publish/')
        self.assertEqual(published.status_code, 200)
        self.curriculum.refresh_from_db()
        self.assertEqual(self.curriculum.status, 'Published')

        url = f'/api/management/meetings/{meeting.id}/'
        self.assertEqual(self.client.patch(url, {'day': 'Tuesday'}).status_code, 409)
        self.assertEqual(self.client.delete(url).status_code, 409)
        self.assertEqual(self._book(day='Tuesday').status_code, 409)
        self.assertEqual(self.client.post(f'/api/management/curricula/{self.curriculum.id}/subjects/',
                                          {'subject': self.curriculum_subject.subject_id}).status_code, 409)
        meeting.refresh_from_db()
        self.assertEqual(meeting.day, 'Monday')
        self._unpublish()
        removed = self.client.delete(url)
        self.assertEqual(removed.status_code, 204)
        self.curriculum.refresh_from_db()
        self.assertEqual(self.curriculum.status, 'Draft')

    def test_instructors_must_be_assigned_and_active_before_plotting(self):
        url = f'/api/management/curricula/{self.curriculum.pk}/subjects/'
        other = Subject.objects.create(code='EXTRA', title='Practice', lab_units=1)
        inactive = Teacher.objects.create(first_name='Unavailable', last_name='Teacher', is_active=False)
        for teacher in (inactive.pk, 'invalid'):
            response = self.client.post(url, {'subject':other.pk, 'lab_instructor':teacher}, format='json')
            self.assertEqual(response.status_code, 400)
        response = self.client.post(url, {'subject': other.pk}, format='json')
        self.assertEqual(response.status_code, 201)
        path = f"/api/management/curriculum-subjects/{response.data['id']}/"
        data = dict(day='Monday', start_time='08:00', duration_minutes=60, component='LAB',
                    instructor=self.instructor.pk, room=self.room.pk)
        self.assertEqual(self.client.post(path+'meetings/', data, format='json').status_code, 400)
        self.assertEqual(self.client.patch(path, {'lab_instructor': inactive.pk}).status_code, 400)
        self.assertEqual(self.client.patch(path, {'lab_instructor': self.instructor.pk}).status_code, 200)
        self.assertEqual(self.client.post(path+'meetings/', data, format='json').status_code, 201)

    def test_instructor_checks_block_mismatches_in_legacy_data_and_writes(self):
        url = f'/api/management/curricula/{self.curriculum.pk}/'
        self.assertEqual(self._book(instructor=self.adviser.pk).status_code, 400)
        self.assertEqual(self._book().status_code, 201)
        meeting = Meeting.objects.get()
        self.assertEqual(self.client.patch(f'/api/management/meetings/{meeting.pk}/',
                                           {'instructor': self.adviser.pk}).status_code, 400)
        Meeting.objects.update(instructor=self.adviser)
        state = self.client.get(url).data
        self.assertEqual(state['validation']['checks']['instructors']['state'], 'attention')
        self.assertFalse(state['publish_ready'])
        self.assertEqual(self._publish().status_code, 400)
        response = self.client.post('/api/management/actions/curricula/', {
            'action': 'publish', 'ids': [self.curriculum.pk],
            'digests': {str(self.curriculum.pk): state['schedule_digest']},
        }, format='json')
        self.assertEqual(response.status_code, 409)
        self.assertIn('incomplete', response.data['detail'])
        self.curriculum.refresh_from_db()
        self.assertEqual(self.curriculum.status, 'Draft')
        fixed = self.client.post('/api/management/actions/curricula/', {
            'action': 'instructors', 'ids': [self.curriculum.pk], 'digest': state['schedule_digest'],
            'assignments': {str(self.curriculum_subject.pk): {'lec': self.adviser.pk}},
        }, format='json')
        self.assertEqual(fixed.status_code, 200, fixed.data)
        self.assertEqual(self._publish().status_code, 200)

    def test_public_routes_exclude_drafts_and_show_published_detail(self):
        self.assertEqual(self._book().status_code, 201)
        published = self.curriculum
        published.status = 'Published'
        published.save(update_fields=['status'])

        draft = Curriculum.objects.create(
            semester=self.semester,
            class_type=self.class_type,
            adviser=self.adviser,
            name='P5-Draft',
            student_count=30,
            status='Draft',
        )
        public = APIClient().get('/api/public/curricula/')
        self.assertEqual(public.status_code, 200)
        self.assertIn(published.id, [item['id'] for item in public.data])
        self.assertNotIn(draft.id, [item['id'] for item in public.data])

        detail = APIClient().get(f'/api/public/curricula/{published.id}/')
        self.assertEqual(detail.status_code, 200)
        row = detail.data['meetings'][0]
        self.assertEqual((row['instructor_name'], row['room_name']), (str(self.instructor), self.room.name))
        blocked = APIClient().get(f'/api/public/curricula/{draft.id}/')
        self.assertEqual(blocked.status_code, 404)

    def test_public_teacher_schedule_and_print_view(self):
        Meeting.objects.create(
            curriculum_subject=self.curriculum_subject,
            instructor=self.instructor,
            room=self.room,
            component='LEC',
            day='Tuesday',
            start_time='08:00',
            end_time='09:00',
        )
        self.curriculum.status = 'Published'
        self.curriculum.save(update_fields=['status'])

        schedule = APIClient().get(f'/api/public/teachers/{self.instructor.id}/schedule/')
        self.assertEqual(schedule.status_code, 200)
        self.assertEqual(len(schedule.data['meetings']), 1)

        print_response = APIClient().get(f'/api/public/curricula/{self.curriculum.id}/print/')
        self.assertEqual(print_response.status_code, 200)
        self.assertContains(print_response, 'PROGRAM BY SECTION')


class P5PDFAcceptanceTests(TestCase):
    def setUp(self):
        self.client = APIClient()
        self.director = get_user_model().objects.create_user(
            username='p5-pdf-director',
            password='test-director-password',
            is_staff=True,
            is_superuser=True,
        )
        self.client.force_authenticate(self.director)
        self.year = SchoolYear.objects.create(name='2026-2027')
        self.semester = Semester.objects.create(school_year=self.year, term='1')
        self.adviser = Teacher.objects.create(first_name='Adviser', last_name='One')
        self.instructor = Teacher.objects.create(first_name='Instructor', last_name='One')
        self.room = Room.objects.create(name='PDF-Room')
        Signatory.objects.create(role='Approved', full_name='Legacy Person', position='Legacy Title')

    def test_legacy_print_has_no_inferred_signatories(self):
        from datetime import time
        old = Curriculum.objects.create(
            semester=self.semester, adviser=self.adviser, name='Legacy', student_count=40,
            class_type=ClassType.objects.create(name='Day', starts_at=time(7), ends_at=time(19)),
            status='Published',
        )
        Approver.objects.create(full_name='Latest Person', position='Title', status='latest')
        page = APIClient().get(f'/api/public/curricula/{old.pk}/print/')
        self.assertNotContains(page, 'Legacy Person')
        self.assertNotContains(page, 'Latest Person')

    def create_curriculum_and_print(self, class_name, start_range, end_range):
        class_type = ClassType.objects.create(
            name=class_name,
            starts_at=start_range,
            ends_at=end_range,
        )
        names = {
            'maker': f'Alex Rivera ({class_name})',
            'checker': f'Sam Reyes ({class_name})',
            'approver': f'Jo Santos ({class_name})',
        }
        response = self.client.post(f'/api/management/semesters/{self.semester.id}/curricula/', {
            'class_type': class_type.pk, 'adviser': self.adviser.pk,
            'name': f'PDF-{class_name}-Section', 'major': 'Computer Technology',
            'student_count': 40, 'assignment': 'Ground and Classroom Cleaning',
            **{role + '_full_name': name for role, name in names.items()},
        })
        self.assertEqual(response.status_code, 201, response.data)
        curriculum = Curriculum.objects.get(pk=response.data['id'])
        for role, name in names.items():
            person = getattr(curriculum, role)
            title = 'Dean of Instruction' if role == 'checker' else 'OIC-Campus Director'
            self.assertEqual((person.full_name, person.position), (name, title))
            self.assertEqual(getattr(curriculum, role + '_full_name'), name)
            self.assertEqual(getattr(curriculum, role + '_position'), title)
        subject = Subject.objects.create(
            code=f'{class_name.upper()}-101',
            title=f'{class_name} Subject',
            lec_units=2,
            lab_units=1,
        )
        curriculum_subject = CurriculumSubject.objects.create(
            curriculum=curriculum,
            subject=subject,
            lec_instructor=self.instructor,
            lab_instructor=self.instructor,
            copied_lec_units=2,
            copied_lab_units=1,
            copied_lec_hours=2,
            copied_lab_hours=3,
            copied_subject_code=subject.code,
            copied_subject_title=subject.title,
        )
        Meeting.objects.create(
            curriculum_subject=curriculum_subject,
            instructor=self.instructor,
            room=self.room,
            component='LEC',
            day='Monday',
            start_time=start_range,
            end_time=start_range.replace(hour=start_range.hour + 2),
        )
        Meeting.objects.create(
            curriculum_subject=curriculum_subject, instructor=self.instructor, room=self.room,
            component='LAB', day='Wednesday', start_time=start_range,
            end_time=start_range.replace(hour=start_range.hour + 3),
        )
        published = self.client.post(f'/api/management/curricula/{curriculum.pk}/publish/')
        self.assertEqual(published.status_code, 200, published.data)
        return curriculum

    def assert_print_snapshots(self, body, curriculum):
        import json
        data = json.loads(body.split('id="spa-print-data" type="application/json">')[1].split('</script>')[0])
        for role, label in [('maker', 'Prepared by'), ('checker', 'Certified True & Correct'),
                            ('approver', 'Approved')]:
            self.assertEqual(data['signatories'][label], {
                'name': getattr(curriculum, role + '_full_name'),
                'position': getattr(curriculum, role + '_position'),
            })
        self.assertNotIn('Legacy Person', body)

    def test_day_print_acceptance_layout(self):
        from datetime import time
        curriculum = self.create_curriculum_and_print('Day', time(7, 0), time(19, 0))
        response = APIClient().get(f'/api/management/curricula/{curriculum.id}/print/')
        self.assertEqual(response.status_code, 403)

        self.client.force_authenticate(self.director)
        response = self.client.get(f'/api/management/curricula/{curriculum.id}/print/')
        self.assertEqual(response.status_code, 200)
        body = response.content.decode('utf-8')
        self.assertIn('size: 8.5in 14in;', body)
        self.assertIn('width: 612pt', body)
        self.assertIn('height: 1008pt', body)
        self.assertIn('class="sheet"', body)
        self.assertIn('Bagong Pilipinas', body)
        self.assertIn('LEC', body)
        self.assertIn('07:00', body)
        self.assert_print_snapshots(body, curriculum)

    def test_night_print_acceptance_layout(self):
        from datetime import time
        curriculum = self.create_curriculum_and_print('Night', time(16, 0), time(21, 0))
        response = self.client.get(f'/api/management/curricula/{curriculum.id}/print/')
        self.assertEqual(response.status_code, 200)
        body = response.content.decode('utf-8')
        self.assertIn('Night', body)
        self.assertIn('16:00', body)
        self.assertIn('LEC', body)
        self.assertIn('schedule-columns', body)
        self.assert_print_snapshots(body, curriculum)


class SCH03ConcurrencyTests(TransactionTestCase):
    reset_sequences = True

    @skipUnlessDBFeature("has_select_for_update")
    def test_two_tabs_cannot_save_the_same_conflicting_meeting(self):
        director = get_user_model().objects.create_user(
            username='sch03-director',
            password='test-director-password',
            is_staff=True,
            is_superuser=True,
        )
        year = SchoolYear.objects.create(name='2026-2027')
        semester = Semester.objects.create(school_year=year, term='1')
        class_type = ClassType.objects.create(name='Day', starts_at='07:00', ends_at='19:00')
        adviser = Teacher.objects.create(first_name='Adviser', last_name='One')
        instructor = Teacher.objects.create(first_name='Instructor', last_name='One')
        room = Room.objects.create(name='SCH03-Room')
        subject = Subject.objects.create(code='SCH03-101', title='Concurrency Subject', lec_units=1, lab_units=0)
        curriculum = Curriculum.objects.create(
            semester=semester,
            class_type=class_type,
            adviser=adviser,
            name='SCH03-Curriculum',
            student_count=30,
        )
        curriculum_subject = CurriculumSubject.objects.create(
            curriculum=curriculum,
            subject=subject,
            lec_instructor=instructor,
            lab_instructor=instructor,
            copied_lec_units=1,
            copied_lab_units=0,
            copied_lec_hours=1,
            copied_lab_hours=0,
            copied_subject_code='SCH03-101',
            copied_subject_title='Concurrency Subject',
        )
        barrier = Barrier(2)

        def save_meeting():
            close_old_connections()
            try:
                client = APIClient()
                client.force_authenticate(director)
                barrier.wait(timeout=10)
                response = client.post(
                    f'/api/management/curriculum-subjects/{curriculum_subject.id}/meetings/',
                    {
                        'instructor': instructor.id,
                        'room': room.id,
                        'component': 'LEC',
                        'day': 'Monday',
                        'start_time': '07:00',
                        'duration_minutes': 60,
                    },
                    format='json',
                )
                return response.status_code
            finally:
                close_old_connections()

        with ThreadPoolExecutor(max_workers=2) as executor:
            statuses = list(executor.map(lambda _: save_meeting(), range(2)))

        self.assertEqual(sorted(statuses), [201, 400])
        self.assertEqual(Meeting.objects.filter(
            curriculum_subject=curriculum_subject,
            instructor=instructor,
            room=room,
            day='Monday',
            start_time='07:00',
        ).count(), 1)
