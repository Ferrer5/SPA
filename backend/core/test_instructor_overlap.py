"""Director review, independent class meetings, and public schedule regressions."""
import json
import re
from importlib import import_module
from types import SimpleNamespace
from unittest.mock import patch

from django.apps import apps
from django.contrib.auth import get_user_model
from django.db import connection
from django.test import TestCase
from django.test.utils import CaptureQueriesContext
from rest_framework.test import APIClient

from .test_support import publish_reviewed, reviewed

from .models import (
    BreakPeriod, ClassType, Curriculum, CurriculumSubject, DirectorActivity, InstructorOverlap,
    Meeting, Room, SchoolYear, Semester, SharedTeachingSession, SharedTeachingSessionParticipant,
    Subject, Teacher, UnavailablePeriod,
)


class InstructorOverlapTests(TestCase):
    def setUp(self):
        self.director = get_user_model().objects.create_superuser(username='director')
        self.client = APIClient()
        self.client.force_authenticate(self.director)
        self.teacher = Teacher.objects.create(first_name='Demo', last_name='Cruz')
        self.rooms = [Room.objects.create(name='Room ' + n) for n in ('201', '401', '402')]
        self.term = Semester.objects.create(school_year=SchoolYear.objects.create(name='2026-2027'), term='1')
        self.day = ClassType.objects.create(name='Day', starts_at='07:00', ends_at='19:00')
        BreakPeriod.objects.create(class_type=self.day, break_name='Lunch', start_time='12:00', end_time='13:00')
        self.a = self.item('BSIT - 2A', 'CC 214', self.rooms[0])
        self.b = self.item('BSIT - 4A', 'IT 412', self.rooms[1])
        self.first = self.create(self.a)
        self.public = APIClient()
        self.base = f'/api/public/teachers/{self.teacher.pk}/'
        self.query = f'?semester={self.term.pk}'

    def item(self, name, code, room):
        section = Curriculum.objects.create(
            name=name, semester=self.term, class_type=self.day, default_room=room, adviser=self.teacher,
            student_count=25, maker_full_name='Maker', maker_position='Director', checker_full_name='Checker',
            checker_position='Dean', approver_full_name='Approver', approver_position='Director')
        subject = Subject.objects.create(code=code, title='Example ' + code, lec_units=2)
        return CurriculumSubject.objects.create(
            curriculum=section, subject=subject, lec_instructor=self.teacher, copied_subject_code=code,
            copied_subject_title=subject.title, copied_lec_units=2, copied_lec_hours=2)

    def body(self, item, **changes):
        return dict(dict(day='Monday', component='LEC', start_time='08:00', duration_minutes=120,
                         room=item.curriculum.default_room_id, instructor=self.teacher.pk), **changes)

    def submit(self, item, operation, status, **changes):
        url = f'/api/management/curriculum-subjects/{item.pk}/{operation}/'
        response = self.client.post(url, reviewed(self.client, item.curriculum_id, self.body(item, **changes)), format='json')
        self.assertEqual(response.status_code, status, response.data)
        return response.data

    def preview(self, item, status=200, **changes):
        return self.submit(item, 'overlap-preview', status, **changes)

    def create(self, item, status=201, **changes):
        result = self.submit(item, 'meetings', status, **changes)
        if status == 201:
            return Meeting.objects.get(pk=result['id'])
        return result['detail']

    def authorize(self, item, **changes):
        token = self.preview(item, **changes)['confirmation']
        return self.create(item, overlap_confirmation=token, **changes)

    def edit(self, meeting, status=200, **changes):
        response = self.client.patch(f'/api/management/meetings/{meeting.pk}/', reviewed(self.client, meeting.curriculum_subject.curriculum_id, changes), format='json')
        self.assertEqual(response.status_code, status, response.data)

    def path(self, item):
        return f'/api/management/curricula/{item.curriculum_id}/'

    def detail(self, item):
        return self.client.get(self.path(item)).json()

    def test_catalog_changes_cannot_grant_or_revoke_overlap_approval(self):
        path = f'/api/management/teachers/{self.teacher.pk}/subjects/'
        ids = [self.a.subject_id, self.b.subject_id]
        saved = self.client.put(path, dict(previous_ids=[], subject_ids=ids), format='json')
        self.assertEqual(saved.status_code, 200, saved.data)
        self.assertIn('Teacher conflict', self.create(self.b, 400))
        self.assertIn('Room conflict', self.create(self.b, 400, room=self.rooms[0].pk))
        self.authorize(self.b)
        before = self.detail(self.b)
        self.assertTrue(before['publish_ready'])
        removed = self.client.put(path, dict(previous_ids=ids, subject_ids=[]), format='json')
        self.assertEqual(removed.status_code, 200, removed.data)
        self.assertEqual(self.detail(self.b), before)
        self.assertEqual(InstructorOverlap.objects.get().director_id, self.director.pk)
        self.assertEqual(set(Meeting.objects.values_list('room_id', flat=True)), {r.pk for r in self.rooms[:2]})

    def test_director_reviews_both_meetings_before_save(self):
        url = f'/api/management/curriculum-subjects/{self.b.pk}/overlap-preview/'
        guest = APIClient()
        self.assertIn(guest.post(url, self.body(self.b)).status_code, (401, 403))
        guest.force_authenticate(get_user_model().objects.create_user(username='visitor'))
        self.assertEqual(guest.post(url, self.body(self.b)).status_code, 403)
        self.assertIn('Teacher conflict', self.create(self.b, 400))
        result = self.preview(self.b)
        self.assertEqual(result['review']['existing'][0]['code'], 'CC 214')
        self.assertEqual(result['review']['proposed']['room'], 'Room 401')
        self.assertFalse(InstructorOverlap.objects.exists())
        self.assertEqual(Meeting.objects.count(), 1)
        self.create(self.b, overlap_confirmation=result['confirmation'])
        self.assertEqual(InstructorOverlap.objects.get().director, self.director)
        self.assertEqual(DirectorActivity.objects.filter(action='Approved instructor overlap').count(), 1)
        self.assertFalse(Meeting.objects.exclude(shared_session=None).exists())
        self.create(self.b, 400, overlap_confirmation=result['confirmation'])
        self.assertEqual(Meeting.objects.count(), 2)

    def test_same_room_or_section_never_eligible_even_with_confirmation(self):
        token = self.preview(self.b)['confirmation']
        room = self.first.room_id
        self.assertIn('Room conflict', self.preview(self.b, 400, room=room)['detail'])
        self.assertIn('Room conflict', self.create(self.b, 400, start_time='09:30', room=room,
                                                   overlap_confirmation=token))
        other = self.item('BSIT - 3A', 'IT 310', self.rooms[2])
        other.curriculum = self.a.curriculum
        other.save()
        self.assertIn('Curriculum conflict', self.preview(other, 400, room=self.rooms[2].pk)['detail'])
        second = self.create(self.b, overlap_confirmation=token)
        self.edit(second, 400, room=room)
        second.refresh_from_db()
        self.assertEqual(second.room, self.rooms[1])
        self.assertTrue(self.detail(self.b)['publish_ready'])

    def test_confirmation_bound_to_director_time_rooms_and_current_peers(self):
        token = self.preview(self.b)['confirmation']
        self.create(self.b, 409, overlap_confirmation=token, start_time='09:00')
        self.create(self.b, 409, overlap_confirmation=token, room=self.rooms[2].pk)
        self.client.force_authenticate(get_user_model().objects.create_superuser(username='another'))
        self.create(self.b, 409, overlap_confirmation=token)
        self.client.force_authenticate(self.director)
        with patch('django.core.signing.time.time', return_value=9999999999):
            self.create(self.b, 409, overlap_confirmation=token)
        self.edit(self.first, room=self.rooms[2].pk)
        self.create(self.b, 409, overlap_confirmation=token)
        self.edit(self.first, day='Tuesday')
        self.create(self.b, 409, overlap_confirmation=token)
        self.assertEqual(Meeting.objects.count(), 1)

    def test_save_rechecks_breaks_duration_and_unavailability(self):
        token = self.preview(self.b)['confirmation']
        for changes in (dict(start_time='11:30'), dict(duration_minutes=29), dict(duration_minutes=121)):
            self.preview(self.b, 400, **changes)
        for resource in (dict(teacher=self.teacher), dict(room=self.rooms[1])):
            block = UnavailablePeriod.objects.create(semester=self.term, day='Monday',
                                                     start_time='09:30', end_time='10:20', **resource)
            self.assertIn('unavailable', self.create(self.b, 400, overlap_confirmation=token))
            block.delete()
        self.create(self.b, start_time='10:00')
        self.assertFalse(InstructorOverlap.objects.exists())

    def test_failed_authorization_rolls_back_the_whole_write(self):
        with patch('core.overlaps.record', side_effect=RuntimeError('test rollback')), self.assertRaises(RuntimeError):
            self.authorize(self.b)
        self.assertEqual(Meeting.objects.count(), 1)
        self.assertFalse(InstructorOverlap.objects.exists())

    def test_independent_room_edit_reschedule_and_delete(self):
        second = self.authorize(self.b)
        self.edit(second, room=self.rooms[2].pk)
        self.assertTrue(self.detail(self.b)['publish_ready'])
        self.edit(second, 400, start_time='09:00')
        fields = dict(room=self.rooms[2].pk, start_time='09:00')
        token = self.preview(self.b, meeting=second.pk, **fields)['confirmation']
        self.edit(second, overlap_confirmation=token, **fields)
        self.assertTrue(self.detail(self.a)['publish_ready'])
        self.edit(second, day='Sunday')
        self.assertFalse(InstructorOverlap.objects.exists())
        self.edit(second, 400, day='Monday')
        self.assertEqual(self.client.delete(f'/api/management/meetings/{second.pk}/', reviewed(self.client, second.curriculum_subject.curriculum_id), format='json').status_code, 204)
        self.assertEqual(Meeting.objects.get(), self.first)
        self.first.refresh_from_db()
        self.assertEqual((self.first.room, str(self.first.start_time)), (self.rooms[0], '08:00:00'))

    def test_pairwise_review_and_deletion_dont_change_other_pairs(self):
        c = self.item('BSIT - 3A', 'IT 310', self.rooms[2])
        token = self.preview(c)['confirmation']
        second = self.authorize(self.b)
        self.create(c, 409, overlap_confirmation=token)
        self.assertEqual(len(self.preview(c)['review']['existing']), 2)
        third = self.authorize(c)
        self.assertEqual(InstructorOverlap.objects.count(), 3)
        self.assertEqual(self.client.delete(f'/api/management/meetings/{second.pk}/', reviewed(self.client, second.curriculum_subject.curriculum_id), format='json').status_code, 204)
        self.assertEqual(InstructorOverlap.objects.get().second, third)
        self.assertTrue(self.detail(c)['publish_ready'])
        self.assertTrue(self.detail(self.a)['publish_ready'])

    def test_bulk_room_move_preserves_approval_but_cannot_combine_classes(self):
        second = self.authorize(self.b)

        def change(action, room, expected):
            data = dict(action=action, room=room.pk, ids=[self.b.curriculum_id], meetings=[second.pk],
                        digest=self.detail(self.b)['schedule_digest'])
            response = self.client.post('/api/management/actions/curricula/', data, format='json')
            self.assertEqual(response.status_code, expected, response.data)

        change('default-room', self.rooms[0], 200)
        change('apply-room', self.rooms[0], 409)
        second.refresh_from_db()
        self.assertEqual(second.room, self.rooms[1])
        change('default-room', self.rooms[2], 200)
        change('apply-room', self.rooms[2], 200)
        self.first.refresh_from_db()
        second.refresh_from_db()
        self.assertEqual((self.first.room, second.room), (self.rooms[0], self.rooms[2]))
        self.assertTrue(self.detail(self.b)['publish_ready'])

    def test_full_overlap_keeps_each_sections_hours_and_one_elapsed_interval(self):
        self.authorize(self.b)
        for item in (self.a, self.b):
            self.assertEqual(self.detail(item)['validation']['scheduled_minutes'], 120)
            self.assertEqual(publish_reviewed(self.client, item.curriculum_id).status_code, 200)
        public = self.public.get(self.base + 'schedule/' + self.query).json()
        self.assertEqual(public['workload_minutes'], 120)
        self.assertEqual(len(public['meetings']), 2)

    def test_different_components_can_overlap_with_approval(self):
        self.b.copied_lab_units = 1
        self.b.copied_lab_hours = 3
        self.b.lab_instructor = self.teacher
        self.b.save()
        self.authorize(self.b, component='LAB', duration_minutes=180)
        self.assertEqual(self.detail(self.b)['validation']['scheduled_minutes'], 180)
        self.assertEqual(self.detail(self.a)['validation']['scheduled_minutes'], 120)

    def test_missing_or_stale_grants_and_room_conflicts_block_publication(self):
        second = self.authorize(self.b)
        url = self.path(self.b) + 'publish/'
        Meeting.objects.filter(pk=second.pk).update(room=self.rooms[0])
        self.assertEqual(self.detail(self.b)['validation']['checks']['room_conflicts']['state'], 'attention')
        self.assertEqual(self.client.post(url).status_code, 400)
        Meeting.objects.filter(pk=second.pk).update(room=self.rooms[1], start_time='09:00', end_time='11:00')
        self.assertEqual(self.client.post(url).status_code, 400)
        InstructorOverlap.objects.all().delete()
        self.assertFalse(self.detail(self.a)['publish_ready'])
        self.assertEqual(self.client.post(url).status_code, 400)

    def test_published_sections_and_printouts_remain_independent(self):
        path = self.path(self.a)
        self.assertEqual(publish_reviewed(self.client, self.a.curriculum_id).status_code, 200)
        second = self.authorize(self.b, start_time='09:00')
        self.edit(self.first, 409, day='Sunday')
        self.edit(second, room=self.rooms[2].pk)
        public = self.public.get(self.base + 'schedule/' + self.query).json()
        self.assertEqual([row['section'] for row in public['meetings']], ['BSIT - 2A'])
        self.assertNotContains(self.public.get(self.base + 'print/' + self.query), 'BSIT - 4A')
        self.assertEqual(publish_reviewed(self.client, self.b.curriculum_id).status_code, 200)
        public = self.public.get(self.base + 'schedule/' + self.query).json()
        self.assertEqual(public['workload_minutes'], 180)
        self.assertEqual([(r['code'], r['room_name'], r['minutes']) for r in public['meetings']],
                         [('CC 214', 'Room 201', 120), ('IT 412', 'Room 402', 120)])
        teacher_print = self.public.get(self.base + 'print/' + self.query)
        self.assertContains(teacher_print, '<th scope="row">Monday</th>', count=2)
        for item, room in ((self.a, self.rooms[0]), (self.b, self.rooms[2])):
            self.assertContains(teacher_print, item.curriculum.name)
            self.assertContains(teacher_print, room.name)
            html = self.public.get(f'/api/public/curricula/{item.curriculum_id}/print/').content.decode()
            dto = json.loads(re.search(r'<script id="spa-print-data" type="application/json">(.*?)</script>', html)[1])
            self.assertEqual([(m['code'], m['room']) for m in dto['meetings']], [(item.subject.code, room.name)])

    def test_preview_is_private_and_publish_checks_current_schedule(self):
        self.authorize(self.b)
        url = self.path(self.a)
        preview = url + 'print/?preview=1'
        self.assertIn(self.public.get(preview).status_code, (401, 403))
        self.assertEqual(self.public.get(f'/api/public/curricula/{self.a.curriculum_id}/print/').status_code, 404)
        self.assertEqual(self.client.get(url + 'print/')['X-Frame-Options'], 'DENY')
        digest = self.detail(self.a)['schedule_digest']
        result = self.client.get(preview)
        self.assertEqual(result['X-Frame-Options'], 'SAMEORIGIN')
        self.assertEqual(result['Content-Security-Policy'], "frame-ancestors 'self'")
        self.assertIn('no-store', result['Cache-Control'])
        self.assertContains(result, f'data-schedule="{digest}"')
        self.assertContains(result, 'renderSectionPrint(printData)')
        self.edit(self.first, room=self.rooms[2].pk)
        self.assertEqual(self.client.post(url + 'publish/', HTTP_IF_MATCH=f'"{digest}"').status_code, 412)
        fresh = self.detail(self.a)['schedule_digest']
        self.assertEqual(self.client.post(url + 'publish/', HTTP_IF_MATCH=f'"{fresh}"').status_code, 200)

    def test_migration_preserves_history_and_requires_room_correction(self):
        fields = dict(room=self.rooms[0], component='LEC', instructor=self.teacher,
                      day='Monday', start_time='08:00', end_time='10:00')
        group = SharedTeachingSession.objects.create(session_type='combined', **fields)
        for item in (self.a, self.b):
            SharedTeachingSessionParticipant.objects.create(
                shared_session=group, curriculum=item.curriculum, curriculum_subject=item, component='LEC')
        Meeting.objects.filter(pk=self.first.pk).update(shared_session=group)
        second = Meeting.objects.create(curriculum_subject=self.b, shared_session=group, **fields)
        Curriculum.objects.filter(pk=self.a.curriculum_id).update(status='Published')
        # A damaged legacy record must never acquire an inferred approval.
        orphan = SharedTeachingSession.objects.create(session_type='combined', **dict(fields, day='Tuesday'))
        for item in (self.a, self.b):
            Meeting.objects.create(curriculum_subject=item, shared_session=orphan, **dict(fields, day='Tuesday'))
        snapshot = list(Meeting.objects.order_by('pk').values_list(
            'pk', 'curriculum_subject_id', 'room_id', 'day', 'instructor_id', 'start_time', 'end_time'))
        migration = import_module('core.migrations.0016_independent_meetings')
        migration.separate_meetings(apps, SimpleNamespace(connection=connection))
        self.assertEqual(InstructorOverlap.objects.get().legacy_session_id, group.pk)
        self.assertEqual(SharedTeachingSession.objects.filter(authorization_status='Archived').count(), 2)
        self.assertEqual(SharedTeachingSessionParticipant.objects.count(), 2)
        self.assertEqual(snapshot, list(Meeting.objects.filter(shared_session=None).order_by('pk').values_list(
            'pk', 'curriculum_subject_id', 'room_id', 'day', 'instructor_id', 'start_time', 'end_time')))
        self.assertEqual(self.detail(self.a)['status'], 'Published')
        self.assertEqual(self.detail(self.b)['validation']['checks']['room_conflicts']['state'], 'attention')
        Meeting.objects.filter(day='Tuesday').delete()
        self.edit(second, room=self.rooms[1].pk)
        self.assertTrue(self.detail(self.b)['publish_ready'])
        self.assertEqual(self.detail(self.a)['status'], 'Published')

    def test_readiness_queries_are_batched(self):
        self.authorize(self.b)

        def count():
            with CaptureQueriesContext(connection) as queries:
                self.assertTrue(self.detail(self.a)['publish_ready'])
            return len(queries)
        before = count()
        for index in range(98):
            self.item(f'Section {index}', f'TEST {index}', self.rooms[0])
        self.assertEqual(count(), before)
