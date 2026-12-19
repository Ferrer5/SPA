"""CR-T09..11 only. Use the existing spa_test, frontend/dist and Node with Playwright."""
import os
from pathlib import Path
import secrets
import subprocess

from django.contrib.auth import get_user_model
from django.db import connection
from django.test import SimpleTestCase, override_settings
from django.test.testcases import LiveServerThread
from django.urls import include, path
from django.views.static import serve

from .models import (
    ClassType, Curriculum, CurriculumSubject, Meeting, Room, SchoolYear, Semester,
    SharedTeachingSession, SharedTeachingSessionParticipant, Subject, Teacher,
)

ROOT = Path(__file__).resolve().parents[2]
BUILD = ROOT / 'frontend/dist'
urlpatterns = [
    path('api/', include('core.urls')),
    path('', serve, {'document_root': BUILD, 'path': 'index.html'}),
    path('assets/<path:path>', serve, {'document_root': BUILD / 'assets'}),
]


@override_settings(ROOT_URLCONF=__name__, DEBUG=False, SESSION_ENGINE='django.contrib.sessions.backends.signed_cookies')
class MeetingEditorFixture(SimpleTestCase):
    # A live browser needs committed fixtures. Remove only the exact rows created
    # by each case instead of flushing a retained database.
    databases = {'default'}

    def fixture(self, model, **fields):
        obj = model.objects.create(**fields)
        self.addCleanup(model.objects.filter(pk=obj.pk).delete)
        return obj

    def setUp(self):
        with connection.cursor() as cursor:
            cursor.execute('SELECT DATABASE()')
            self.assertEqual(cursor.fetchone()[0], 'spa_test')
        self.assertTrue((BUILD / 'index.html').is_file())
        self.assertFalse(Curriculum.objects.exists())
        self.password = secrets.token_urlsafe(24)
        user = get_user_model().objects.create_superuser(username='stage-c-director', password=self.password)
        self.addCleanup(get_user_model().objects.filter(pk=user.pk).delete)
        year = self.fixture(SchoolYear, name='2026-2027')
        term = self.fixture(Semester, school_year=year, term='1')
        day = self.fixture(ClassType, name='Day', starts_at='07:00', ends_at='19:00')
        teacher = self.fixture(Teacher, first_name='Test', last_name='One')
        self.other = self.fixture(Teacher, first_name='Test', last_name='Two')
        room = self.fixture(Room, name='Room A')
        self.room_b = self.fixture(Room, name='Room B')
        subject = self.fixture(Subject, code='CR05', title='Test subject', lec_units=2, lab_units=1)
        items = []
        for name in ('Editor A', 'Partner B'):
            curriculum = self.fixture(Curriculum, semester=term, class_type=day, name=name,
                                      adviser=teacher, student_count=20)
            items.append(self.fixture(CurriculumSubject, curriculum=curriculum, subject=subject,
                                      copied_subject_code=subject.code, copied_subject_title=subject.title,
                                      copied_lec_units=2, copied_lab_units=1, copied_lec_hours=2, copied_lab_hours=3))
        self.curriculum = items[0].curriculum
        details = dict(instructor=teacher, room=room, component='LEC', start_time='13:00',
                       end_time='13:45', day='Thursday')
        group = self.fixture(SharedTeachingSession, **details)
        for item in items:
            self.fixture(SharedTeachingSessionParticipant, shared_session=group, curriculum=item.curriculum,
                         curriculum_subject=item, component='LEC')
            self.fixture(Meeting, curriculum_subject=item, shared_session=group, **details)
        self.meeting = self.fixture(Meeting, curriculum_subject=items[0], instructor=teacher, room=room,
                                    day='Tuesday', component='LEC', start_time='08:17', end_time='09:32')
        self.lab = self.fixture(Meeting, curriculum_subject=items[0], instructor=teacher, room=room,
                                day='Friday', component='LAB', start_time='13:00', end_time='16:00')
        self.curriculum.status = 'Published'
        self.curriculum.save(update_fields=['status'])

    def browser(self, case):
        server = LiveServerThread('127.0.0.1', static_handler=lambda app: app)
        server.start()
        server.is_ready.wait(10)
        if server.error:
            raise server.error
        self.addCleanup(server.terminate)
        env = {k: v for k, v in os.environ.items() if not k.startswith(('MYSQL_', 'DJANGO_', 'SPA_MYSQL_', 'DIRECTOR_'))}
        env['SPA_BROWSER_PASSWORD'] = self.password
        subprocess.run(['node', str(ROOT / 'scripts/stage_c_browser.cjs'), str(server.port), case],
                       env=env, check=True, timeout=75)
        self.curriculum.refresh_from_db()
        self.assertEqual(Meeting.objects.filter(shared_session__isnull=False).count(), 2)


class MeetingEditorBrowser(MeetingEditorFixture):
    def test_release_minimum(self):
        self.browser('minimum')

    def test_cr_t09_reopen(self):
        before = list(Meeting.objects.order_by('pk').values())
        self.browser('09')
        self.assertEqual(list(Meeting.objects.order_by('pk').values()), before)
        self.assertEqual(self.curriculum.status, 'Published')

    def test_cr_t10_edit(self):
        self.browser('10')
        self.meeting.refresh_from_db()
        self.lab.refresh_from_db()
        self.assertEqual((self.meeting.instructor_id, self.meeting.room_id, self.meeting.day),
                         (self.other.pk, self.room_b.pk, 'Sunday'))
        self.assertEqual(str(self.meeting.end_time), '11:30:00')
        self.assertEqual(self.lab.component, 'LEC')
        self.assertEqual(Meeting.objects.count(), 4)
        self.assertEqual(self.curriculum.status, 'Draft')

    def test_cr_t11_delete(self):
        self.browser('11')
        self.assertFalse(Meeting.objects.filter(pk=self.meeting.pk).exists())
        self.assertTrue(Meeting.objects.filter(pk=self.lab.pk).exists())
        self.assertEqual(self.curriculum.status, 'Draft')
