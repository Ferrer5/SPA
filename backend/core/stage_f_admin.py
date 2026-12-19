"""CR-T14 only. Render the configured Admin against synthetic spa_test data."""
import os
from pathlib import Path
import secrets
import subprocess

from django.apps import apps
from django.contrib import admin
from django.contrib.auth import get_user_model
from django.contrib.staticfiles.handlers import StaticFilesHandler
from django.db import connection
from django.test import SimpleTestCase, override_settings
from django.test.testcases import LiveServerThread
from django.test.utils import CaptureQueriesContext
from django.urls import reverse

from .models import (
    Approver, Checker, ClassType, Curriculum, CurriculumSubject, Maker, Meeting,
    Room, SchoolSettings, SchoolYear, Semester, SharedSessionAuthorization,
    SharedTeachingSession, SharedTeachingSessionParticipant, Signatory, Subject, Teacher,
)


@override_settings(SESSION_ENGINE='django.contrib.sessions.backends.signed_cookies', DEBUG=False)
class AdminReview(SimpleTestCase):
    databases = {'default'}

    def fixture(self, model, **fields):
        obj = model.objects.create(**fields)
        self.addCleanup(model.objects.filter(pk=obj.pk).delete)
        return obj

    def setUp(self):
        with connection.cursor() as cursor:
            cursor.execute('SELECT DATABASE()')
            self.assertEqual(cursor.fetchone()[0], 'spa_test')
        self.models = list(apps.get_app_config('core').get_models())
        for model in self.models:
            self.assertFalse(model.objects.exists(), 'Screenshots require an empty test fixture set.')
        self.user = self.fixture(get_user_model(), username='demo-director', is_staff=True, is_superuser=True)
        self.password = secrets.token_urlsafe(24)
        self.user.set_password(self.password)
        self.user.save(update_fields=['password'])
        self.client.force_login(self.user)
        self.fixture(SchoolSettings, header_text='Sample Campus', print_options={'marker': 'hidden-option'})
        self.fixture(Signatory, role='Legacy', full_name='Sample Officer', position='Reviewer')
        for role in (Maker, Checker, Approver):
            for index, name in enumerate(('Alex Rivera', 'Jordan Lee', 'Taylor Cruz')):
                self.fixture(role, full_name=name, position=f'Sample {role.__name__}', status=None if index else 'latest')
        year = self.fixture(SchoolYear, name='2026-2027')
        term = self.fixture(Semester, school_year=year, term='1')
        day = self.fixture(ClassType, name='Day', starts_at='07:00', ends_at='19:00')
        self.teacher = self.fixture(Teacher, first_name='Jamie', last_name='Reyes')
        self.rooms = [self.fixture(Room, name=name) for name in ('Lab 101', 'Lab 102')]
        subject = self.fixture(Subject, code='IT 101', title='Computing Fundamentals', lec_units=2, lab_units=1)
        self.items = []
        for name in ('BIT-1A', 'BIT-1B'):
            section = self.fixture(Curriculum, semester=term, class_type=day, adviser=self.teacher,
                                   name=name, student_count=24)
            self.items.append(self.fixture(
                CurriculumSubject, curriculum=section, subject=subject, copied_subject_code=subject.code,
                copied_subject_title=subject.title, copied_lec_hours=2, copied_lab_hours=3,
                lec_instructor=self.teacher, lab_instructor=self.teacher,
            ))
        self.add_group('combined', 'Monday', 'LEC', '08:15', '10:15')

    def add_group(self, kind, day, component, start, end):
        fields = dict(instructor=self.teacher, day=day, component=component, start_time=start, end_time=end)
        common = self.rooms[0] if kind == 'combined' else None
        group = self.fixture(SharedTeachingSession, session_type=kind, room=common, **fields)
        assignments = []
        for room, item in zip(self.rooms, self.items):
            self.fixture(SharedTeachingSessionParticipant, shared_session=group, curriculum=item.curriculum,
                         curriculum_subject=item, component=component, assigned_room=None if common else room)
            self.fixture(Meeting, curriculum_subject=item, shared_session=group, room=common or room, **fields)
            assignments.append(dict(section=item.curriculum.name, code=item.copied_subject_code,
                                    teacher=str(self.teacher), room_name=str(common or room), component=component,
                                    day=day, start=start, end=end))
        self.fixture(SharedSessionAuthorization, session_id=group.pk, director=self.user, action='create',
                     details={'session_type': kind, 'after': assignments, 'marker': 'hidden-option'})

    def listing(self, model, **query):
        url = reverse('admin:core_' + model._meta.model_name + '_changelist')
        with CaptureQueriesContext(connection) as queries:
            response = self.client.get(url, query)
        self.assertEqual(response.status_code, 200)
        self.assertNotIn(' object (', response.content.decode())
        self.assertNotContains(response, 'hidden-option')
        return response, len(queries)

    def test_cr_t14_lists(self):
        self.assertEqual(len(self.models), 17)
        protected = set(self.models) - {Teacher, Room, Subject, SchoolYear, SchoolSettings}
        timings = {}
        for model in self.models:
            with self.subTest(model=model.__name__):
                obj = model.objects.first()
                self.assertNotIn(' object (', str(obj))
                configuration = admin.site.get_model_admin(model)
                self.assertTrue(configuration.search_fields and configuration.ordering)
                response, timings[model] = self.listing(model)
                self.assertTrue(response.context['cl'].result_count)
                prefix = 'admin:core_' + model._meta.model_name
                detail = reverse(prefix + '_change', args=[obj.pk])
                page = self.client.get(detail)
                self.assertEqual(page.status_code, 200)
                self.assertNotContains(page, 'hidden-option')
                if model in protected:
                    self.assertFalse(page.context['has_change_permission'])
                    self.assertFalse(page.context['has_delete_permission'])
                    self.assertFalse(page.context['has_add_permission'])
                    self.assertNotContains(response, 'delete_selected')
                    if model in {Maker, Checker, Approver, SharedSessionAuthorization}:
                        before = list(model.objects.order_by('pk').values())
                        self.assertEqual(self.client.post(reverse(prefix + '_add'), {}).status_code, 403)
                        self.assertEqual(self.client.post(detail, {'status': '', 'action': 'delete'}).status_code, 403)
                        self.assertEqual(self.client.post(reverse(prefix + '_delete', args=[obj.pk]), {'post': 'yes'}).status_code, 403)
                        self.client.post(reverse(prefix + '_changelist'),
                                         {'action': 'delete_selected', 'index': 0, '_selected_action': obj.pk, 'post': 'yes'})
                        self.assertEqual(list(model.objects.order_by('pk').values()), before)
        self.assertEqual(SchoolSettings._meta.verbose_name_plural, 'school settings')
        self.assertEqual(Signatory._meta.verbose_name_plural, 'signatories')
        self.add_group('rotating', 'Wednesday', 'LAB', '13:00', '16:00')
        for model in (Meeting, SharedTeachingSession, SharedTeachingSessionParticipant, SharedSessionAuthorization):
            page, count = self.listing(model)
            self.assertEqual(count, timings[model], model.__name__)
            if model == SharedTeachingSession:
                self.assertContains(page, 'BIT-1B — Lab 102')
                self.assertContains(page, 'BIT-1B — Lab 101')
        for model, query, expected in [
            (Meeting, {'q': 'Reyes', 'component__exact': 'LAB'}, 2),
            (CurriculumSubject, {'q': 'BIT-1A'}, 1),
            (SharedTeachingSession, {'q': 'Lab 102'}, 1),
            (SharedTeachingSessionParticipant, {'q': 'BIT-1B'}, 2),
            (SharedSessionAuthorization, {'q': 'demo-director'}, 2),
            (Maker, {'status__exact': 'latest'}, 1), (Checker, {'q': 'Taylor'}, 1),
            (Approver, {'q': 'Jordan'}, 1),
        ]:
            self.assertEqual(self.listing(model, **query)[0].context['cl'].result_count, expected, model.__name__)
        self.capture_screens()

    def capture_screens(self):
        server = LiveServerThread('127.0.0.1', static_handler=StaticFilesHandler)
        server.start()
        server.is_ready.wait(10)
        if server.error:
            raise server.error
        self.addCleanup(server.terminate)
        env = {k: v for k, v in os.environ.items() if not k.startswith(('MYSQL_', 'DJANGO_', 'SPA_MYSQL_', 'DIRECTOR_'))}
        env['SPA_BROWSER_PASSWORD'] = self.password
        script = Path(__file__).resolve().parents[2] / 'scripts/stage_f_admin.cjs'
        subprocess.run(['node', str(script), str(server.port)], check=True, env=env, timeout=90)
