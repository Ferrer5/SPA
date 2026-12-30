"""Optional CR-T15 loopback browser check. Use an isolated test DB and a current frontend build."""
import os
import secrets
import subprocess

from django.contrib.auth import get_user_model
from django.test import LiveServerTestCase, override_settings

from .models import (
    ClassType, Curriculum, CurriculumSubject, InstructorOverlap, Meeting, Room,
    SchoolYear, Semester, Subject, Teacher,
)
from .stage_c_browser import ROOT
from .test_instructor_overlap import InstructorOverlapTests as SharedAPI  # Keep the explicit suite name.


@override_settings(ROOT_URLCONF='core.stage_c_browser', SESSION_ENGINE='django.contrib.sessions.backends.signed_cookies')
class SharedBrowser(LiveServerTestCase):
    host = '127.0.0.1'

    def test_cr_t15_director_workflow(self):
        password = secrets.token_urlsafe(24)
        get_user_model().objects.create_superuser(username='stage-c-director', password=password)
        term = Semester.objects.create(school_year=SchoolYear.objects.create(name='2026-2027'), term='1')
        day = ClassType.objects.create(name='Day', starts_at='07:00', ends_at='19:00')
        teacher = Teacher.objects.create(first_name='Demo', last_name='Cruz')
        for section, code, number in [('BSIT - 2A', 'CC 214', '201'), ('BSIT - 4A', 'IT 412', '401')]:
            room = Room.objects.create(name='Room ' + number)
            curriculum = Curriculum.objects.create(
                semester=term, class_type=day, name=section, adviser=teacher, default_room=room, student_count=20,
                maker_full_name='Maker', maker_position='Director', checker_full_name='Checker',
                checker_position='Dean', approver_full_name='Approver', approver_position='Director')
            subject = Subject.objects.create(code=code, title='Practice', lec_units=2)
            item = CurriculumSubject.objects.create(
                curriculum=curriculum, subject=subject, copied_lec_hours=2, copied_lec_units=2,
                copied_subject_code=code, copied_subject_title=subject.title, lec_instructor=teacher)
            if number == '201':
                peer = Meeting.objects.create(curriculum_subject=item, instructor=teacher, room=room,
                                              component='LEC', day='Monday', start_time='08:00', end_time='10:00')
        env = {k: v for k, v in os.environ.items()
               if not k.startswith(('MYSQL_', 'DJANGO_', 'SPA_MYSQL_', 'DIRECTOR_'))}
        env['SPA_BROWSER_PASSWORD'] = password
        subprocess.run(['node', str(ROOT / 'scripts/stage_c_browser.cjs'), str(self.server_thread.port), '15'],
                       env=env, check=True, timeout=75)
        self.assertEqual(Meeting.objects.get(), peer)
        self.assertFalse(InstructorOverlap.objects.exists())
