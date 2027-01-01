"""P6 integration test. Invoke explicitly with the Django test runner and --keepdb."""
import os
from pathlib import Path
import secrets
import shutil
import subprocess
import sys

from django.contrib.auth import get_user_model
from django.db import connection
from django.test import LiveServerTestCase, override_settings
from django.urls import include, path
from django.views.static import serve
from rest_framework.test import APIClient

from .test_support import publish_reviewed, reviewed
from .models import ClassType, Curriculum, Meeting, Room, SchoolYear, Semester, Subject, Teacher

ROOT = Path(__file__).resolve().parents[2]
BUILD = ROOT / 'backend/.venv/p6-build'
urlpatterns = [
    path('api/', include('core.urls')),
    path('', serve, {'document_root': BUILD, 'path': 'index.html'}),
    path('assets/<path:path>', serve, {'document_root': BUILD / 'assets'}),
]


@override_settings(ROOT_URLCONF=__name__, DEBUG=False)
class BrowserGate(LiveServerTestCase):
    host = '127.0.0.1'

    def setUp(self):
        self.assertEqual(connection.settings_dict['NAME'], 'spa_test')
        self.password = secrets.token_urlsafe(20)
        user = get_user_model().objects.create_superuser(
            username='browser-director', password=self.password, first_name='Alex', last_name='Rivera',
        )
        self.api = APIClient()
        self.api.force_authenticate(user)
        year = SchoolYear.objects.create(name='2026-2027')
        semester = Semester.objects.create(school_year=year, term='1')
        day = ClassType.objects.create(name='Day', starts_at='07:00', ends_at='19:00')
        teacher = Teacher.objects.create(first_name='Test', last_name='Instructor')
        room = Room.objects.create(name='Room A')
        self.url = f'/api/management/semesters/{semester.pk}/curricula/'
        self.base = dict(class_type=day.pk, adviser=teacher.pk, student_count=40)
        schedule = self.post(self.url, dict(self.base, name='Benchmark A', maker_full_name='Maria Pe\u00f1a',
                             checker_full_name='Sam Reyes', approver_full_name='Jo Santos'))
        days = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday']
        for i, units in enumerate([3, 3, 3, 3, 3, 2, 2, 1]):
            subject = Subject.objects.create(code=f'SPA{i+1}', title=f'Sample course {i+1}',
                                             lec_units=units, lab_units=int(i < 5))
            assignment = {'subject': subject.pk, 'lec_instructor': teacher.pk}
            if subject.lab_units:
                assignment['lab_instructor'] = teacher.pk
            item = self.post(f"/api/management/curricula/{schedule['id']}/subjects/",
                             reviewed(self.api, schedule['id'], assignment))
            for component, start in ([('LEC', '07:00'), ('LAB', '13:00')] if i < 5 else [('LEC', '16:00')]):
                self.post(f"/api/management/curriculum-subjects/{item['id']}/meetings/", {
                    **reviewed(self.api, schedule['id']),
                    'instructor': teacher.pk, 'room': room.pk, 'component': component,
                    'day': days[i % 5], 'start_time': start, 'duration_minutes': 60 * units,
                })
        published = publish_reviewed(self.api, schedule['id'])
        self.assertEqual(published.status_code, 200, published.data)
        Subject.objects.create(code='UI101', title='Browser subject', lec_units=1)
        self.assertEqual(Meeting.objects.count(), 13)

    def post(self, url, payload):
        response = self.api.post(url, payload, format='json')
        self.assertIn(response.status_code, (200, 201), response.data)
        return response.data

    def test_browser(self):
        env = dict(os.environ, SPA_BROWSER_PASSWORD=self.password)
        for key in list(env):
            if key.startswith(('MYSQL_', 'DJANGO_', 'SPA_MYSQL_', 'DIRECTOR_')):
                del env[key]
        subprocess.run([shutil.which('python'), str(ROOT / 'scripts/p6_browser.py'), self.live_server_url],
                       env=env, check=True, timeout=150)
        self.assertEqual(Curriculum.objects.filter(status='Published').count(), 2)
        self.assertEqual(Meeting.objects.count(), 14)

    def test_signed_recovery(self):
        sys.path.insert(0, str(ROOT / 'scripts'))
        try:
            from spa_backup import verify_fixture
        finally:
            sys.path.pop(0)
        self.post(self.url, dict(self.base, name='Benchmark B', maker_full_name='Jos\u00e9 Cruz',
                                 checker_full_name='Second Checker', approver_full_name='Second Approver'))
        verify_fixture()
