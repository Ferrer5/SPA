from datetime import time
from io import BytesIO

from django.contrib.auth import get_user_model
from django.db import connection
from django.test import TestCase
from django.test.utils import CaptureQueriesContext
from openpyxl import load_workbook
from rest_framework.test import APIClient

from .test_support import ReviewedClient, publish_reviewed, reviewed

from .models import (
    BreakPeriod, ClassType, Curriculum, CurriculumSubject, DirectorActivity, Meeting, Program, RecycledRecord, SchedulingSettings,
    Room, SchoolSettings, SchoolYear, Semester, SharedTeachingSession, SharedTeachingSessionParticipant, Subject, Teacher,
    UnavailablePeriod,
)


class DirectorActionTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.director = get_user_model().objects.create_user('owner', is_staff=True, is_superuser=True)
        cls.year = SchoolYear.objects.create(name='2026-2027')
        cls.term = Semester.objects.create(school_year=cls.year, term='1')
        cls.day = ClassType.objects.create(name='Day', starts_at=time(7), ends_at=time(19))
        cls.teacher = Teacher.objects.create(first_name='One', last_name='Teacher')
        cls.other = Teacher.objects.create(first_name='Two', last_name='Teacher')
        cls.room = Room.objects.create(name='Lab')
        cls.other_room = Room.objects.create(name='Lab B')
        cls.subject = Subject.objects.create(code='TEST', title='Demo', lec_units=1)
        cls.section = Curriculum.objects.create(
            semester=cls.term, name='Section A', student_count=25, class_type=cls.day, adviser=cls.teacher)
        cls.item = CurriculumSubject.objects.create(
            curriculum=cls.section, subject=cls.subject, copied_subject_code='TEST', copied_subject_title='Demo',
            copied_lec_hours=1, copied_lec_units=1, lec_instructor=cls.teacher)

    def setUp(self):
        self.client = ReviewedClient()
        self.client.force_authenticate(self.director)

    def action(self, kind, action, expected=200, **data):
        if kind == 'curricula' and action in ('signatories', 'delete', 'unpublish'):
            data = reviewed(self.client, data['ids'][0], data)
        result = self.client.post(f'/api/management/actions/{kind}/', {'action': action, **data}, format='json')
        self.assertEqual(result.status_code, expected, getattr(result, 'data', None))
        return result

    def book(self, expected=201, **overrides):
        data = dict(room=self.room.pk, instructor=self.teacher.pk, day='Monday', start_time='08:00',
                    duration_minutes=60, component='LEC')
        result = self.client.post(f'/api/management/curriculum-subjects/{self.item.pk}/meetings/',
                                  reviewed(self.client, self.section.pk, {**data, **overrides}), format='json')
        self.assertEqual(result.status_code, expected, result.data)
        return result.data

    def test_history_and_actions_are_private(self):
        for user in [None, get_user_model().objects.create_user('viewer', is_staff=True)]:
            client = APIClient()
            if user:
                client.force_authenticate(user)
            for kind in ['years', 'curricula', 'rooms', 'history', 'subjects', 'teachers']:
                path = f'/api/management/actions/{kind}/'
                self.assertIn(client.get(path).status_code, [401, 403])
                self.assertIn(client.post(path, {'action': 'delete'}).status_code, [401, 403])

    def test_year_crud_recover_and_collision(self):
        self.action('years', 'rename', 400, id=self.year.pk, name='2026-2028')
        self.action('years', 'rename', id=self.year.pk, name='2025-2026')
        self.action('years', 'delete', 409, id=self.year.pk)
        self.action('years', 'copy', id=self.year.pk, name='2027-2028')
        new = SchoolYear.objects.get(name='2027-2028')
        self.assertEqual(new.semesters.count(), 1)
        self.action('years', 'delete', id=new.pk)
        pk = RecycledRecord.objects.get().pk
        collision = SchoolYear.objects.create(name='2027-2028')
        self.action('history', 'recover', 409, id=pk)
        self.assertTrue(RecycledRecord.objects.filter(pk=pk).exists())
        collision.delete()
        self.action('history', 'recover', id=pk)
        self.assertEqual(SchoolYear.objects.get(name='2027-2028').semesters.count(), 1)
        self.assertEqual(DirectorActivity.objects.count(), 4)

    def test_single_current_and_archive_preserve_public_data(self):
        other = SchoolYear.objects.create(name='2027-2028')
        for pk in (other.pk, self.year.pk):
            self.action('years', 'current', id=pk)
        self.assertEqual(SchoolYear.objects.get(is_current=True), self.year)
        self.book()
        self.section.status = 'Published'
        self.section.save()
        self.action('years', 'rename', 409, id=self.year.pk, name='2024-2025')
        self.action('years', 'archive', id=self.year.pk)
        self.assertFalse(SchoolYear.objects.filter(is_current=True).exists())
        self.assertEqual(self.client.get(f'/api/public/curricula/{self.section.pk}/').status_code, 200)
        self.action('curricula', 'unpublish', 409, ids=[self.section.pk])
        self.action('years', 'restore', id=self.year.pk)
        self.action('curricula', 'unpublish', ids=[self.section.pk])
        self.assertEqual(Meeting.objects.count(), 1)

    def test_lock_applies_to_existing_endpoints(self):
        meeting = self.book()
        self.action('years', 'lock', id=self.year.pk)
        for method, path, data in [
            ('post', 'semesters', {'school_year': self.year.pk, 'term': '2'}),
            ('patch', f'semesters/{self.term.pk}', {'name': 'Changed'}),
            ('post', f'semesters/{self.term.pk}/curricula', {}),
            ('patch', f'curricula/{self.section.pk}', {'name': 'Changed'}),
            ('post', f'curricula/{self.section.pk}/publish', {}),
            ('put', f'curricula/{self.section.pk}/subjects/sync', {}),
            ('patch', f'curriculum-subjects/{self.item.pk}', {'lec_instructor': self.other.pk}),
            ('delete', f'meetings/{meeting["id"]}', {}),
        ]:
            result = getattr(self.client, method)('/api/management/' + path + '/', data, format='json')
            self.assertEqual(result.status_code, 409, path)
        self.book(409)
        self.action('years', 'unlock', id=self.year.pk)
        self.assertEqual(Meeting.objects.count(), 1)
        self.action('curricula', 'reset', 409, ids=[self.section.pk], digest='stale')
        digest = self.client.get(f'/api/management/curricula/{self.section.pk}/').data['schedule_digest']
        self.action('curricula', 'reset', ids=[self.section.pk], digest=digest)
        self.assertTrue(CurriculumSubject.objects.filter(lec_instructor=self.teacher).exists())

    def test_copy_structure_and_draft_recovery(self):
        self.book()
        self.action('curricula', 'delete', 409, ids=[self.section.pk])
        self.action('years', 'copy', id=self.year.pk, name='2027-2028', sections=True)
        copy = Curriculum.objects.exclude(pk=self.section.pk).get()
        self.assertEqual(copy.status, 'Draft')
        copied = copy.curriculum_subjects.get()
        self.assertFalse(copied.meetings.exists())
        self.assertIsNone(copied.lec_instructor)
        self.assertEqual(copied.required_minutes('LEC'), 60)
        self.action('curricula', 'delete', ids=[copy.pk])
        original = RecycledRecord.objects.get()
        self.assertEqual(self.client.delete(f'/api/management/semesters/{copy.semester_id}/').status_code, 409)
        self.action('years', 'delete', id=copy.semester.school_year_id)
        self.action('history', 'recover', 409, id=original.pk)
        self.action('history', 'recover', id=RecycledRecord.objects.get(kind='year').pk)
        self.action('history', 'recover', id=original.pk)
        self.assertEqual(CurriculumSubject.objects.exclude(pk=self.item.pk).get().copied_lec_hours, 1)
        self.assertEqual(Meeting.objects.count(), 1)

    def sign(self):
        self.action('curricula', 'signatories', ids=[self.section.pk],
                    maker_full_name='Maker', maker_position='Director',
                    checker_full_name='Checker', checker_position='Dean',
                    approver_full_name='Approver', approver_position='Director')

    def test_copy_and_publish_are_atomic_on_late_failure(self):
        self.sign()
        self.book()
        self.action('curricula', 'copy', ids=[self.section.pk], term=self.term.pk, name='B')
        second = Curriculum.objects.get(name='B')
        new = Semester.objects.create(school_year=self.year, term='2')
        self.action('curricula', 'copy', ids=[second.pk], term=new.pk)
        ids = [self.section.pk, second.pk]
        self.action('curricula', 'copy', 409, ids=ids, term=new.pk)
        self.assertEqual(new.curricula.count(), 1)
        path = f'/api/management/curricula/{self.section.pk}/'
        digest = self.client.get(path).data['schedule_digest']
        self.action('curricula', 'publish', 409, ids=ids, digests={self.section.pk: digest})
        self.action('curricula', 'publish', 409, ids=ids[:1], digests={self.section.pk: 'stale'})
        self.assertFalse(Curriculum.objects.filter(status='Published').exists())
        self.action('curricula', 'publish', ids=ids[:1], digests={self.section.pk: digest})
        for action in ('reset', 'delete', 'instructors', 'signatories'):
            self.action('curricula', action, 409, ids=ids[:1])

    def test_availability_boundaries_and_booking_restrictions(self):
        data = dict(id=self.teacher.pk, term=self.term.pk, day='Monday', start_time='08:00', end_time='09:00')
        self.action('teachers', 'block', **data)
        self.action('teachers', 'block', 409, **data)
        self.book(400)
        availability = self.client.get(f'/api/management/curriculum-subjects/{self.item.pk}/availability/',
                                       {'instructor': self.teacher.pk})
        self.assertTrue(availability.data['bookings'][0]['unavailable'])
        self.book(start_time='09:00')
        self.action('rooms', 'block', 409, **{**data, 'id': self.room.pk, 'end_time': '09:01'})
        self.action('teachers', 'unblock', id=self.teacher.pk, term=self.term.pk, block=UnavailablePeriod.objects.get().pk)
        self.assertFalse(UnavailablePeriod.objects.exists())

    def room_action(self, action, expected=200, **changes):
        state = self.client.get(f'/api/management/curricula/{self.section.pk}/').data
        values = dict(ids=[self.section.pk], digest=state['schedule_digest'], room=self.other_room.pk)
        return self.action('curricula', action, expected, **{**values, **changes}).data

    def test_default_room_new_meetings_override_clear_and_copy(self):
        chosen = self.room_action('default-room')['section']
        self.assertEqual(chosen['default_room'], self.other_room.pk)
        self.assertFalse(Meeting.objects.exists())
        self.action('curricula', 'copy', ids=[self.section.pk], term=self.term.pk, name='Section B')
        self.assertIsNone(Curriculum.objects.get(name='Section B').default_room_id)
        result = self.client.post(f'/api/management/curriculum-subjects/{self.item.pk}/meetings/', dict(
            instructor=self.teacher.pk, component='LEC', day='Monday', start_time='08:00', duration_minutes=30,
            digest=chosen['schedule_digest']), format='json')
        self.assertEqual(result.status_code, 201, result.data)
        self.assertEqual(result.data['room'], self.other_room.pk)
        saved = self.book(day='Tuesday', duration_minutes=30)
        self.assertEqual(saved['room'], self.room.pk)
        updated = self.client.patch(f'/api/management/meetings/{saved["id"]}/', reviewed(self.client, self.section.pk, {'day': 'Friday'}), format='json')
        self.assertEqual(updated.data['room'], self.room.pk)
        self.assertIsNone(self.room_action('default-room', room=None)['section']['default_room'])
        self.assertCountEqual(Meeting.objects.values_list('room_id', flat=True), [self.other_room.pk, self.room.pk])

    def test_room_batch_is_atomic_and_can_exclude_an_exception(self):
        first = self.book(duration_minutes=30)['id']
        second = self.book(day='Tuesday', duration_minutes=30)['id']
        state = self.room_action('default-room')['section']
        UnavailablePeriod.objects.create(room=self.other_room, semester=self.term, day='Tuesday',
                                         start_time=time(8, 15), end_time=time(9))
        error = self.room_action('apply-room', 409, meetings=[first, second], digest=state['schedule_digest'])
        self.assertIn('Tuesday', str(error))
        self.assertEqual(Meeting.objects.filter(room=self.room).count(), 2)
        self.room_action('apply-room', meetings=[first])
        self.assertEqual(Meeting.objects.get(pk=first).room, self.other_room)
        self.assertEqual(Meeting.objects.get(pk=second).room, self.room)
        self.room_action('apply-room', 409, meetings=[second], digest=state['schedule_digest'])

    def test_room_rename_invalidates_review_even_before_first_move(self):
        meeting = self.book()['id']
        state = self.room_action('default-room')['section']
        self.assertEqual(state['default_room_name'], 'Lab B')
        self.assertTrue(state['default_room_active'])
        self.other_room.name = 'Annex'
        self.other_room.save()
        self.room_action('apply-room', 409, meetings=[meeting], digest=state['schedule_digest'])
        self.room_action('default-room', 409, room_name='Lab B')
        self.assertEqual(Meeting.objects.get(pk=meeting).room, self.room)
        current = self.room_action('apply-room', meetings=[meeting], room_name='Annex')['section']
        self.assertEqual(current['default_room_name'], 'Annex')
        self.assertEqual(Meeting.objects.get(pk=meeting).room, self.other_room)

    def test_room_move_checks_legacy_participants_before_writing(self):
        meeting = self.book()['id']
        group = SharedTeachingSession.objects.create(day='Monday', start_time=time(8), end_time=time(9),
                                                     instructor=self.teacher, room=self.room, component='LEC')
        SharedTeachingSessionParticipant.objects.create(shared_session=group, curriculum=self.section,
                                                        curriculum_subject=self.item, component='LEC')
        self.room_action('default-room')
        error = self.room_action('apply-room', 409, meetings=[meeting])
        self.assertIn('legacy', str(error))
        self.assertEqual(Meeting.objects.get(pk=meeting).room, self.room)

    def test_bulk_room_move_does_not_query_per_meeting(self):
        self.item.copied_lec_hours = 35
        self.item.save()
        for day in ('Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'):
            for hour in (7, 8, 9, 10, 11, 13, 14):
                Meeting.objects.create(curriculum_subject=self.item, day=day, start_time=time(hour),
                                       end_time=time(hour+1), room=self.room, component='LEC', instructor=self.teacher)
        ids = list(Meeting.objects.values_list('pk', flat=True))
        state = self.room_action('default-room')['section']
        with CaptureQueriesContext(connection) as queries:
            self.action('curricula', 'apply-room', ids=[self.section.pk], meetings=ids,
                        room=self.other_room.pk, digest=state['schedule_digest'])
        self.assertLess(len(queries), 50)
        self.assertEqual(Meeting.objects.filter(room=self.other_room).count(), 35)

    def test_default_room_conflicts_and_other_sections_cannot_be_moved(self):
        first = self.book()['id']
        other = Curriculum.objects.create(semester=self.term, name='Section B', student_count=10,
                                          class_type=self.day, adviser=self.other)
        item = CurriculumSubject.objects.create(curriculum=other, subject=self.subject, copied_lec_hours=1,
                                                lec_instructor=self.other)
        clash = Meeting.objects.create(curriculum_subject=item, day='Monday', start_time=time(8), end_time=time(9),
                                       room=self.other_room, component='LEC', instructor=self.other)
        self.room_action('default-room')
        error = self.room_action('apply-room', 409, meetings=[first])
        self.assertIn('Room conflict', str(error))
        clash.room = self.room
        clash.day = 'Wednesday'
        clash.save()
        self.room_action('apply-room', 409, meetings=[clash.pk])
        self.room_action('apply-room', 409, meetings=[first, first])
        self.room_action('apply-room', 400, meetings=[])
        group = SharedTeachingSession.objects.create(day='Monday', start_time=time(8), end_time=time(9),
                                                    instructor=self.teacher, room=self.room, component='LEC')
        Meeting.objects.filter(pk=first).update(shared_session=group)
        self.room_action('apply-room', 409, meetings=[first])
        self.assertEqual(Meeting.objects.filter(room=self.room).count(), 2)

    def test_default_room_rejects_inactive_stale_published_and_locked(self):
        self.room_action('default-room', 409, digest='old')
        self.other_room.is_active = False
        self.other_room.save()
        self.room_action('default-room', 409)
        self.action('years', 'lock', id=self.year.pk)
        self.room_action('default-room', 409, room=self.room.pk)
        self.action('years', 'unlock', id=self.year.pk)
        self.section.status = 'Published'
        self.section.save()
        self.room_action('default-room', 409, room=self.room.pk)
        self.room_action('apply-room', 409, meetings=[1])
        self.section.refresh_from_db()
        self.assertIsNone(self.section.default_room_id)

    def test_reassign_conflict_rollback_then_room_transfer(self):
        meeting = self.book()
        self.action('teachers', 'block', id=self.other.pk, term=self.term.pk, day='Monday',
                    start_time='08:15', end_time='08:30')
        self.action('teachers', 'transfer', 409, id=self.teacher.pk, term=self.term.pk,
                    target=self.other.pk, components=[[self.item.pk, 'LEC']],
                    review={f'{self.item.pk}/LEC': self.teacher_view(self.teacher)['assignments'][0]['revision']})
        self.item.refresh_from_db()
        self.assertEqual(self.item.lec_instructor, self.teacher)
        self.action('rooms', 'transfer', id=self.room.pk, term=self.term.pk,
                    target=self.other_room.pk, target_name=self.other_room.name, ids=[meeting['id']],
                    review={str(meeting['id']): self.client.get('/api/management/actions/rooms/',
                            {'id': self.room.pk, 'term': self.term.pk}).data['meetings'][0]['revision']})
        self.assertEqual(Meeting.objects.get().room, self.other_room)
        self.action('rooms', 'deactivate', 409, ids=[self.room.pk, self.other_room.pk])
        self.assertEqual(Room.objects.filter(is_active=True).count(), 2)

    def test_reviewed_hour_refresh_uses_saved_units_and_protects_bookings(self):
        self.book()
        self.client.patch('/api/management/scheduling-settings/', {'lec_minutes_per_unit': 30}, format='json')
        data = dict(id=self.subject.pk, ids=[self.item.pk])
        self.action('subjects', 'hours', 409, **data, review={self.item.pk: [30, 0]})
        self.client.patch('/api/management/scheduling-settings/', {'lec_minutes_per_unit': 90}, format='json')
        self.action('subjects', 'hours', 409, **data, review={self.item.pk: [30, 0]})
        self.action('subjects', 'hours', **data, review={self.item.pk: [90, 0]})
        self.item.refresh_from_db()
        self.assertEqual(self.item.required_minutes('LEC'), 90)

    def test_export_selection_and_literal_cells(self):
        self.subject.title = '=1+2'
        self.subject.save()
        response = self.action('subjects', 'export', ids=[self.subject.pk])
        sheet = load_workbook(BytesIO(response.content)).active
        self.assertEqual(sheet.max_row, 2)
        self.assertEqual(sheet['C2'].data_type, 's')
        self.assertEqual(sheet['C2'].value, '=1+2')

    def test_public_and_print_schedules_use_only_the_saved_subject_code(self):
        self.subject.subcode = 'WORKBOOK-ONLY'
        self.subject.save()
        self.book()
        self.section.status = 'Published'
        self.section.save()
        self.client.force_authenticate(None)
        for path in (f'curricula/{self.section.pk}/', f'curricula/{self.section.pk}/print/',
                     f'teachers/{self.teacher.pk}/schedule/', f'teachers/{self.teacher.pk}/print/'):
            response = self.client.get('/api/public/' + path, {'semester': self.term.pk})
            self.assertEqual(response.status_code, 200, path)
            self.assertIn(b'TEST', response.content, path)
            self.assertNotIn(b'WORKBOOK-ONLY', response.content, path)

    def test_bulk_hour_review_is_scoped_to_the_selected_subjects(self):
        lab = Subject.objects.create(code='CC 112L', title='Programming', lab_units=3)
        second = CurriculumSubject.objects.create(
            curriculum=self.section, subject=lab, copied_subject_code=lab.code, copied_lab_units=3, copied_lab_hours=9)
        self.client.patch('/api/management/scheduling-settings/', {
            'lec_minutes_per_unit': 90, 'lab_minutes_per_unit': 120}, format='json')
        report = self.client.get('/api/management/actions/subjects/', {'ids': f'{self.subject.pk},{lab.pk}'})
        self.assertEqual({row['code'] for row in report.data}, {'TEST', 'CC 112L'})
        data = dict(ids=[self.item.pk, second.pk], review={r['id']: r['proposed'] for r in report.data})
        self.action('subjects', 'hours', 409, subject_ids=[self.subject.pk], **data)
        self.item.refresh_from_db()
        self.assertEqual(self.item.required_minutes('LEC'), 60)
        self.action('subjects', 'hours', subject_ids=[self.subject.pk, lab.pk], **data)
        self.item.refresh_from_db()
        second.refresh_from_db()
        self.assertEqual((self.item.required_minutes('LEC'), second.required_minutes('LAB')), (90, 360))

    def test_workflow_details_are_atomic_and_use_the_reviewed_draft(self):
        path = f'/api/management/curricula/{self.section.pk}/'
        fields = dict(ids=[self.section.pk], digest=self.client.get(path).data['schedule_digest'],
                      name='Revised', adviser=self.other.pk, student_count=30, class_type=self.day.pk,
                      maker_full_name='Maker', checker_full_name='Checker', approver_full_name='Approver',
                      maker_position='Director', checker_position='Dean', approver_position='Head')
        self.action('curricula', 'details', 400, **{**fields, 'checker_position': ''})
        self.section.refresh_from_db()
        self.assertEqual(self.section.name, 'Section A')
        self.action('curricula', 'details', **fields)
        self.section.refresh_from_db()
        self.assertEqual((self.section.name, self.section.checker_full_name), ('Revised', 'Checker'))
        self.action('curricula', 'details', 409, **fields)
        self.action('curricula', 'instructors', 409, ids=fields['ids'], digest=fields['digest'],
                    assignments={str(self.item.pk): {'lec': self.other.pk}})

    def test_curriculum_export_and_booked_component_protection(self):
        self.book()
        self.action('curricula', 'instructors', 409, ids=[self.section.pk],
                    assignments={str(self.item.pk): {'lec': None}})
        self.section.name = '=example'
        self.section.save()
        result = self.action('curricula', 'export', ids=[self.section.pk])
        sheet = load_workbook(BytesIO(result.content)).active
        self.assertEqual(sheet['C2'].data_type, 's')
        self.assertEqual(list(sheet.values)[1][6:], (1, 1, 1, 1, 1, 'Draft'))

    def test_workflow_stale_booking_and_confirmed_final_subject_removal(self):
        url = f'/api/management/curricula/{self.section.pk}/'
        digest = self.client.get(url).data['schedule_digest']
        self.book(expected=400, instructor=self.other.pk, digest=digest)
        meeting = self.book(digest=digest)
        endpoint = f"/api/management/meetings/{meeting['id']}/"
        self.assertEqual(self.client.delete(endpoint, {'digest': digest}, format='json').status_code, 409)
        self.assertTrue(Meeting.objects.filter(pk=meeting['id']).exists())
        payload = dict(clear_selection=True, subject_ids=[], digest=digest,
                       assignments=[[self.item.pk, self.subject.pk]])
        path = url + 'subjects/sync/'
        self.assertEqual(self.client.put(path, payload, format='json').status_code, 409)
        payload['digest'] = self.client.get(url).data['schedule_digest']
        review = self.client.put(path, payload, format='json')
        self.assertEqual(review.status_code, 409)
        self.assertEqual(review.data['removals'][0]['meeting_count'], 1)
        self.assertTrue(Meeting.objects.filter(pk=meeting['id']).exists())
        payload['confirmation'] = review.data['confirmation']
        self.assertEqual(self.client.put(path, payload, format='json').status_code, 200)
        self.assertFalse(self.section.curriculum_subjects.exists())

    def test_review_blocks_missing_signatures_and_assignments_on_both_publish_routes(self):
        url = f'/api/management/curricula/{self.section.pk}/'
        self.book()

        def blocked(key):
            state = self.client.get(url).data
            self.assertFalse(state['publish_ready'])
            self.assertEqual(state['validation']['checks'][key]['state'], 'attention')
            self.assertEqual(self.client.post(url + 'publish/').status_code, 400)
            self.action('curricula', 'publish', 409, ids=[self.section.pk],
                        digests={self.section.pk: state['schedule_digest']})
            self.section.refresh_from_db()
            self.assertEqual(self.section.status, 'Draft')

        blocked('signatories')
        self.sign()
        ready = self.client.get(url).data
        self.assertTrue(ready['publish_ready'])
        self.assertEqual(len(ready['validation']['checks']), 9)
        self.assertEqual(ready['validation']['scheduled_minutes'], 60)
        self.assertEqual(ready['validation']['required_minutes'], 60)
        CurriculumSubject.objects.filter(pk=self.item.pk).update(lec_instructor=None)
        blocked('instructors')

    def test_review_keeps_overlapping_conflict_reasons_and_separate_restrictions(self):
        url = f'/api/management/curricula/{self.section.pk}/'
        self.sign()

        def checks():
            return self.client.get(url).data['validation']['checks']

        self.assertEqual(checks()['room_conflicts']['state'], 'pending')
        self.book()
        UnavailablePeriod.objects.create(semester=self.term, teacher=self.teacher, day='Monday',
                                         start_time=time(8), end_time=time(9))
        self.assertEqual(checks()['instructor_conflicts']['state'], 'attention')
        self.assertEqual(checks()['room_conflicts']['state'], 'pass')
        UnavailablePeriod.objects.all().delete()
        subject = Subject.objects.create(code='SECOND', title='Another class', lec_units=1)
        item = CurriculumSubject.objects.create(curriculum=self.section, subject=subject, copied_lec_hours=1,
                                                copied_lec_units=1, lec_instructor=self.teacher)
        Meeting.objects.create(curriculum_subject=item, instructor=self.teacher, room=self.room,
                               component='LEC', day='Monday', start_time=time(8), end_time=time(9))
        # Simulate conflicting legacy data, bypassing the normal booking validation.
        Meeting.objects.update(start_time=time(12), end_time=time(13))
        result = checks()
        for key in ('instructor_conflicts', 'room_conflicts', 'section_conflicts', 'break_conflicts'):
            self.assertEqual(result[key]['state'], 'attention', result)
            self.assertEqual(len(result[key]['issues']), 2)
        self.assertEqual(result['hours']['state'], 'pass')
        self.assertFalse(self.client.get(url).data['publish_ready'])

    def test_review_checks_each_component_even_when_total_hours_match(self):
        self.sign()
        self.book()
        CurriculumSubject.objects.filter(pk=self.item.pk).update(
            copied_lec_hours='0.5', copied_lab_hours='0.5', lab_instructor=self.other)
        state = self.client.get(f'/api/management/curricula/{self.section.pk}/').data
        self.assertEqual(len(state['validation']['checks']['hours']['issues']), 2)
        self.assertFalse(state['publish_ready'])

    def test_removal_preview_is_private_and_counts_linked_records(self):
        url = '/api/management/actions/removal/'

        def impact(resource, obj):
            response = self.client.get(url, {'resource': resource, 'id': obj.pk})
            self.assertEqual(response.status_code, 200, response.data)
            return response.data

        program = Program.objects.create(program_code='IT', program_title='Information Tech')
        self.assertFalse(impact('programs', program)['blocked'])
        self.section.program = program
        self.section.save()
        self.assertTrue(impact('programs', program)['blocked'])
        self.assertIn('1 curriculum', impact('semesters', self.term)['message'])
        self.action('curricula', 'delete', ids=[self.section.pk])
        self.assertIn('1 recycled draft', impact('programs', program)['message'])
        self.assertTrue(impact('semesters', self.term)['blocked'])
        lunch = BreakPeriod.objects.get(class_type=self.day)
        self.assertIn('Day', impact('break-periods', lunch)['message'])
        self.assertTrue(BreakPeriod.objects.filter(pk=lunch.pk).exists())
        self.assertEqual(APIClient().get(url, {'resource': 'programs', 'id': program.pk}).status_code, 403)

    def assign_team(self, ids, status=200, component='lec'):
        digest = self.client.get(f'/api/management/curricula/{self.section.pk}/').data['schedule_digest']
        return self.action('curricula', 'instructors', status, ids=[self.section.pk], digest=digest,
                           assignments={str(self.item.pk): {component: ids}})

    def teacher_view(self, teacher):
        return self.client.get('/api/management/actions/teachers/', {
            'term': self.term.pk, 'id': teacher.pk, 'action': 'assign'}).json()

    def test_two_teachers_can_split_but_never_duplicate_a_meeting(self):
        self.sign()
        ids = [self.teacher.pk, self.other.pk]
        row = self.assign_team(ids).data['section']['curriculum_subjects'][0]
        self.assertEqual(row['lec_instructors'], ids)
        self.assertEqual(self.teacher_view(self.other)['assignments'][0]['instructors'], ids)
        self.book(400, instructor=ids)
        self.book(400, instructor=True)
        self.book(400, instructor=1.5)
        self.book(400, instructor=self.teacher.pk, co_instructors=[self.other.pk])
        self.book(duration_minutes=30)
        self.book(400, instructor=self.other.pk, duration_minutes=30, room=self.other_room.pk)
        self.book(instructor=self.other.pk, day='Wednesday', duration_minutes=30)
        self.book(400, instructor=self.other.pk, day='Thursday', duration_minutes=30)
        self.assign_team([self.teacher.pk], 409)
        self.action('teachers', 'deactivate', 409, ids=[self.other.pk])
        result = publish_reviewed(self.client, self.section.pk)
        self.assertEqual(result.status_code, 200, result.data)
        self.assertEqual(result.data['validation']['scheduled_minutes'], 60)
        self.assertEqual(result.data['validation']['assigned'], 1)
        self.assertEqual(self.teacher_view(self.teacher)['choices'], [])
        for teacher in [self.teacher, self.other]:
            assignment = self.teacher_view(teacher)['assignments'][0]
            self.assertEqual((assignment['booked_minutes'], assignment['minutes']), (30, 60))
        public = APIClient().get(f'/api/public/curricula/{self.section.pk}/')
        self.assertEqual(public.status_code, 200)
        self.assertNotIn('lec_instructors', public.data['curriculum_subjects'][0])
        self.assertEqual({m['instructor'] for m in public.data['meetings']}, set(ids))
        self.client.force_authenticate(None)
        for teacher, day in zip(ids, ['Monday', 'Wednesday']):
            data = self.client.get(f'/api/public/teachers/{teacher}/schedule/', {'semester': self.term.pk}).json()
            self.assertEqual(data['workload_minutes'], 30)
            self.assertEqual([m['day'] for m in data['meetings']], [day])
        page = self.client.get(f'/api/public/curricula/{self.section.pk}/print/')
        for name in ('One Teacher', 'Two Teacher'):
            self.assertIn(name, page.content.decode())

    def test_assignment_rejects_invalid_team_and_empty_component_on_all_writes(self):
        self.assign_team([self.teacher.pk, self.teacher.pk], 400)
        self.assign_team([self.other.pk], 400, component='lab')
        self.assign_team([999999], 409)
        self.assertEqual(self.client.patch(f'/api/management/curriculum-subjects/{self.item.pk}/',
                                          reviewed(self.client, self.section.pk, {'lab_instructor': self.other.pk})).status_code, 400)
        for units in (0, 1):
            subject = Subject.objects.create(code='OTHER'+str(units), title='Demo', lec_units=units)
            result = self.client.post(f'/api/management/curricula/{self.section.pk}/subjects/',
                                      reviewed(self.client, self.section.pk, {'subject': subject.pk, 'lab_instructor': self.teacher.pk}), format='json')
            self.assertEqual(result.status_code, 400)
        self.assertEqual(CurriculumSubject.objects.count(), 1)
        self.item.refresh_from_db()
        self.assertEqual(self.item.instructor_ids('LEC'), [self.teacher.pk])
        self.assertEqual(self.item.instructor_ids('LAB'), [])

    def test_teacher_side_add_remove_and_stale_batch(self):
        self.action('curricula', 'copy', ids=[self.section.pk], term=self.term.pk, name='B')
        args = dict(id=self.other.pk, term=self.term.pk)
        choices = self.teacher_view(self.other)['choices']
        changes = [dict(row, assigned=True) for row in choices]
        self.assertEqual(len(changes), 2)
        self.book()
        self.action('teachers', 'assign', 409, **args, changes=changes)
        self.assertFalse(self.teacher_view(self.other)['assignments'])
        changes = [dict(row, assigned=True) for row in self.teacher_view(self.other)['choices']]
        self.action('teachers', 'assign', **args, changes=changes)
        self.action('teachers', 'assign', 409, **args, changes=changes)
        assignments = self.teacher_view(self.other)['assignments']
        self.assertEqual(len(assignments), 2)
        self.assertEqual(self.item.instructor_ids('LEC'), [self.teacher.pk, self.other.pk])
        self.action('teachers', 'deactivate', 409, ids=[self.other.pk])
        changes = [dict(row, assigned=False) for row in assignments]
        self.action('teachers', 'assign', **args, changes=changes)
        self.assertEqual(self.item.instructor_ids('LEC'), [self.teacher.pk])
        self.assertEqual(self.teacher_view(self.other)['assignments'], [])
        self.assertTrue(DirectorActivity.objects.filter(action='Instructor assignment',
                                                        description__contains='Two Teacher').exists())

    def test_team_transfer_requires_current_review_moves_only_one_teachers_bookings(self):
        self.assign_team([self.teacher.pk, self.other.pk])
        third = Teacher.objects.create(first_name='Three', last_name='Teacher')
        args = dict(id=self.teacher.pk, term=self.term.pk, target=third.pk, components=[[self.item.pk, 'LEC']])
        def revision():
            return {f'{self.item.pk}/LEC': self.teacher_view(self.teacher)['assignments'][0]['revision']}
        stale = revision()
        self.book(duration_minutes=30)
        self.book(instructor=self.other.pk, duration_minutes=30, day='Sunday')
        self.action('teachers', 'transfer', 409, **args, review=stale)
        self.action('teachers', 'transfer', 409, **args)
        self.action('teachers', 'transfer', **args, review=revision())
        self.item.refresh_from_db()
        self.assertEqual(self.item.instructor_ids('LEC'), [third.pk, self.other.pk])
        self.assertEqual(Meeting.objects.get(day='Monday').instructor, third)
        self.assertEqual(Meeting.objects.get(day='Sunday').instructor, self.other)

    def test_team_survives_recycle_and_copy_clears_all_assignments(self):
        self.assign_team([self.teacher.pk, self.other.pk])
        self.action('curricula', 'copy', ids=[self.section.pk], term=self.term.pk, name='B')
        self.assertFalse(CurriculumSubject.objects.get(curriculum__name='B').instructor_ids('LEC'))
        self.action('curricula', 'delete', ids=[self.section.pk])
        self.action('history', 'recover', id=RecycledRecord.objects.get().pk)
        item = CurriculumSubject.objects.get(curriculum__name=self.section.name)
        self.assertEqual(item.instructor_ids('LEC'), [self.teacher.pk, self.other.pk])

    def test_legacy_endpoint_cannot_silently_overwrite_a_team_or_ignore_an_array(self):
        ids = [self.teacher.pk, self.other.pk]
        self.assign_team(ids)
        url = f'/api/management/curriculum-subjects/{self.item.pk}/'
        self.assertEqual(self.client.patch(url, reviewed(self.client, self.section.pk, {'lec_instructors': ids[:1]}), format='json').status_code, 400)
        self.assertEqual(self.client.patch(url, reviewed(self.client, self.section.pk, {'lec_instructor': None}), format='json').status_code, 409)
        self.assertEqual(self.client.get(url).data['lec_instructors'], ids)

    def test_team_membership_is_independent_for_combined_subjects(self):
        self.item.copied_lab_hours = 3
        self.item.copied_lab_units = 1
        self.item.save()
        third = Teacher.objects.create(first_name='Three', last_name='Teacher')
        self.assign_team([self.teacher.pk, self.other.pk])
        self.assign_team([third.pk, self.other.pk], component='lab')
        self.book(400, instructor=third.pk)
        self.book(400, component='LAB', instructor=self.teacher.pk)
        self.book(instructor=self.other.pk)
        self.book(component='LAB', instructor=third.pk, day='Sunday', duration_minutes=180)
        data = self.teacher_view(self.other)['assignments']
        self.assertEqual([(r['component'], r['booked_minutes']) for r in data], [('LEC', 60), ('LAB', 0)])
        self.assign_team([third.pk], component='lab')
        self.assertEqual(self.item.instructor_ids('LEC'), [self.teacher.pk, self.other.pk])
        self.assertEqual(self.teacher_view(self.other)['assignments'][0]['component'], 'LEC')

    def test_one_save_rolls_back_earlier_steps_on_a_late_instructor_error(self):
        extra = Subject.objects.create(code='TWO', title='Extra', lec_units=2)
        values = reviewed(self.client, self.section.pk, dict(
            ids=[self.section.pk],
            selection={'subject_ids': [self.subject.pk, extra.pk], 'assignments': [[self.item.pk, self.subject.pk]]},
            details=dict(name='Revised', adviser=self.other.pk, student_count=30, class_type=self.day.pk,
                         maker_full_name='Maker', checker_full_name='Checker', approver_full_name='Approver',
                         maker_position='Director', checker_position='Dean', approver_position='Head'),
            assignments={str(self.item.pk): {'lec': [999999]}}))
        error = self.action('curricula', 'save-draft', 409, **values)
        self.assertIn('instructor', str(error.data))
        self.section.refresh_from_db()
        self.assertEqual(self.section.name, 'Section A')
        self.assertEqual(self.section.curriculum_subjects.count(), 1)
        values['assignments'][str(self.item.pk)]['lec'] = [self.other.pk]
        saved = self.action('curricula', 'save-draft', **values).data['section']
        self.assertEqual(saved['name'], 'Revised')
        self.assertEqual(len(saved['curriculum_subjects']), 2)
        self.item.refresh_from_db()
        self.assertEqual(self.item.lec_instructor, self.other)
        self.action('curricula', 'save-draft', 409, **values)

    def test_one_save_requires_removal_review_before_mutating_any_step(self):
        self.book()
        values = reviewed(self.client, self.section.pk, dict(
            ids=[self.section.pk], selection={'subject_ids': [], 'clear_selection': True,
                                             'assignments': [[self.item.pk, self.subject.pk]]}))
        prompt = self.action('curricula', 'save-draft', 409, **values).data
        self.assertEqual(prompt['removals'][0]['meeting_count'], 1)
        self.assertTrue(Meeting.objects.exists())
        self.action('curricula', 'save-draft', **values, confirmation=prompt['confirmation'])
        self.assertFalse(Meeting.objects.exists())
        self.assertFalse(CurriculumSubject.objects.exists())

    def test_room_transfer_requires_the_same_reviewed_time_and_target(self):
        key = self.book()['id']
        args = dict(id=self.room.pk, term=self.term.pk, target=self.other_room.pk, ids=[key])
        report = self.client.get('/api/management/actions/rooms/', {'id': self.room.pk, 'term': self.term.pk})
        review = {str(key): report.data['meetings'][0]['revision']}
        self.action('rooms', 'transfer', 409, **args, target_name=self.other_room.name)
        self.action('rooms', 'transfer', 409, **args, target_name='Old name', review=review)
        Meeting.objects.filter(pk=key).update(day='Wednesday')
        self.action('rooms', 'transfer', 409, **args, target_name=self.other_room.name, review=review)
        self.assertEqual(Meeting.objects.get().room, self.room)

    def test_review_required_for_direct_changes_and_unsigned_publication(self):
        self.sign()
        key = self.book()['id']
        path = f'/api/management/curricula/{self.section.pk}/'
        self.assertEqual(self.client.delete(f'/api/management/meetings/{key}/').status_code, 409)
        self.assertEqual(self.client.patch(path, {'name': 'Replaced'}, format='json').status_code, 409)
        self.assertEqual(self.client.post(path + 'publish/').status_code, 409)
        version = reviewed(self.client, self.section.pk)['digest']
        ClassType.objects.filter(pk=self.day.pk).update(ends_at=time(18))
        result = self.client.post(path + 'publish/', HTTP_IF_MATCH=f'"{version}"')
        self.assertEqual(result.status_code, 412)
        self.assertEqual(Curriculum.objects.get().status, 'Draft')

    def test_unsigned_publication_keeps_the_reviewed_program_room_and_hours(self):
        from .test_signature_images import print_data
        program = Program.objects.create(program_code='IT', program_title='Computing')
        Curriculum.objects.filter(pk=self.section.pk).update(program=program)
        self.sign()
        self.book()
        self.assertEqual(publish_reviewed(self.client, self.section.pk).status_code, 200)
        path = f'/api/public/curricula/{self.section.pk}/'
        before = self.client.get(path).data
        printed = print_data(self.client.get(path + 'print/'))
        SchoolSettings.objects.filter(pk=1).update(campus_name='New campus label', school_address='New address')
        Room.objects.filter(pk=self.room.pk).update(name='Renamed room')
        Program.objects.filter(pk=program.pk).update(program_code='NEW', program_title='Engineering')
        ClassType.objects.filter(pk=self.day.pk).update(ends_at=time(18))
        self.day.break_periods.update(start_time=time(12, 30))
        after = self.client.get(path).data
        for key in ('program_title', 'program_code', 'shift', 'breaks', 'curriculum_subjects'):
            self.assertEqual(after[key], before[key], key)
        self.assertEqual(print_data(self.client.get(path + 'print/')), printed)
        teacher = f'/api/public/teachers/{self.teacher.pk}/'
        self.assertEqual(self.client.get(teacher + 'schedule/').data['meetings'][0]['room_name'], self.room.name)
        output = self.client.get(teacher + 'print/', {'semester': self.term.pk})
        self.assertNotContains(output, 'New campus label')
        self.assertContains(output, printed['location'])
        for keyword, expected in [('Computing', 1), ('Engineering', 0)]:
            result = self.client.get('/api/public/curricula/', {'search': keyword})
            self.assertEqual(len(result.data), expected)
        self.action('curricula', 'unpublish', ids=[self.section.pk])
        self.assertEqual(Curriculum.objects.get().published_context, {})

    def test_backfill_preserves_published_rooms_and_class_hours(self):
        from importlib import import_module
        from types import SimpleNamespace
        from django.apps import apps

        self.book()
        Curriculum.objects.filter(pk=self.section.pk).update(status='Published')
        migration = import_module('core.migrations.0018_published_context')
        migration.freeze_existing(apps, SimpleNamespace(connection=connection))
        self.section.refresh_from_db()
        context = self.section.published_context
        self.assertEqual(context['rooms'][str(self.room.pk)], self.room.name)
        self.assertEqual(context['shift']['starts_at'], '07:00:00')

    def test_class_hours_cannot_strand_a_break(self):
        result = self.client.patch(f'/api/management/class-types/{self.day.pk}/',
                                   {'ends_at': '12:30'}, format='json')
        self.assertEqual(result.status_code, 400)
        self.assertIn('break', str(result.data).lower())

    def test_list_includes_real_overage_even_when_remaining_is_zero(self):
        self.book()
        Meeting.objects.update(end_time=time(9, 20))
        row = self.client.get(f'/api/management/curricula/{self.section.pk}/subjects/').data[0]
        self.assertEqual(row['scheduled_minutes']['LEC'], 80)
        self.assertEqual(float(row['lec_remaining']), 0)

    def test_print_preserves_separate_codes_and_combined_subjects(self):
        from .test_signature_images import print_data

        self.sign()
        self.book()
        lab = Subject.objects.create(code='TESTL', title='Demo (Lab)', lab_units=1)
        mixed = Subject.objects.create(code='MIX', title='Combined', lec_units=2, lab_units=1)
        for subject, hours in [(lab, (0, 3)), (mixed, (2, 3))]:
            item = CurriculumSubject.objects.create(
                curriculum=self.section, subject=subject, copied_subject_code=subject.code,
                copied_subject_title=subject.title, copied_lec_units=subject.lec_units,
                copied_lab_units=subject.lab_units, copied_lec_hours=hours[0], copied_lab_hours=hours[1],
                lec_instructor=self.teacher if hours[0] else None, lab_instructor=self.other)
            for component, teacher, duration in [('LEC', self.teacher, hours[0]), ('LAB', self.other, hours[1])]:
                if duration:
                    start = 8 if component == 'LEC' else 13
                    Meeting.objects.create(curriculum_subject=item, component=component, instructor=teacher,
                                           room=self.room, day='Tuesday' if subject == lab else 'Wednesday',
                                           start_time=time(start), end_time=time(start + duration))

        def check_print(url):
            result = self.client.get(url)
            self.assertEqual(result.status_code, 200)
            data = print_data(result)
            self.assertCountEqual(data['subjects'], [
                dict(code='TEST', title='Demo', lecUnits=1, labUnits=0, units=1),
                dict(code='TESTL', title='Demo (Lab)', lecUnits=0, labUnits=1, units=1),
                dict(code='MIX', title='Combined', lecUnits=2, labUnits=1, units=3),
            ])
            self.assertEqual((data['totalUnits'], data['hoursPerWeek'], data['preparations']), (5, 9, 3))
            self.assertCountEqual([(m['code'], m['component'], m['instructor']) for m in data['meetings']], [
                ('TEST', 'LEC', str(self.teacher)), ('TESTL', 'LAB', str(self.other)),
                ('MIX', 'LEC', str(self.teacher)), ('MIX', 'LAB', str(self.other)),
            ])

        check_print(f'/api/management/curricula/{self.section.pk}/print/')
        published = publish_reviewed(self.client, self.section.pk)
        self.assertEqual(published.status_code, 200, published.data)
        check_print(f'/api/public/curricula/{self.section.pk}/print/')

    def test_unpublish_requires_the_exact_publication_even_on_identical_republish(self):
        self.sign()
        self.book()
        pk = self.section.pk
        path = '/api/management/actions/curricula/'
        payload = {'action': 'unpublish', 'ids': [pk]}
        self.assertEqual(publish_reviewed(self.client, pk).status_code, 200)
        self.assertEqual(self.client.post(path, payload, format='json').status_code, 409)
        old = reviewed(self.client, pk, payload)
        self.assertEqual(self.client.post(path, old, format='json').status_code, 200)
        self.assertEqual(publish_reviewed(self.client, pk).status_code, 200)
        self.assertEqual(self.client.post(path, old, format='json').status_code, 409)
        self.assertEqual(self.client.get(f'/api/public/curricula/{pk}/').status_code, 200)
        self.assertEqual(Meeting.objects.count(), 1)

    def test_unreviewed_room_rename_cannot_change_a_new_meeting(self):
        request = reviewed(self.client, self.section.pk, dict(
            instructor=self.teacher.pk, room=self.other_room.pk, component='LEC',
            day='Monday', start_time='08:00', duration_minutes=60))
        Room.objects.filter(pk=self.other_room.pk).update(name='New lab')
        path = f'/api/management/curriculum-subjects/{self.item.pk}/meetings/'
        self.assertEqual(self.client.post(path, request, format='json').status_code, 409)
        del request['room_name']
        self.assertEqual(self.client.post(path, request, format='json').status_code, 409)
        self.assertFalse(Meeting.objects.exists())
        request['room_name'] = 'New lab'
        self.assertEqual(self.client.post(path, request, format='json').status_code, 201)

    def test_new_subject_edits_and_rate_changes_each_require_fresh_consent(self):
        lab = Subject.objects.create(code='CC111L', title='Lab', lab_units=1)
        path = '/api/management/actions/curricula/'
        payload = reviewed(self.client, self.section.pk, dict(
            action='save-draft', ids=[self.section.pk], selection={
                'subject_ids': [self.subject.pk, lab.pk], 'assignments': [[self.item.pk, self.subject.pk]]}))
        Subject.objects.filter(pk=lab.pk).update(code='CC222L', lab_units=3)
        for change in ('catalog', 'rate'):
            if change == 'rate':
                SchedulingSettings.objects.update_or_create(pk=1, defaults={'lab_minutes_per_unit': 120})
            response = self.client.post(path, payload, format='json')
            self.assertEqual(response.status_code, 409)
            self.assertEqual(CurriculumSubject.objects.count(), 1)
            payload['selection']['review'] = response.data['selection_review']
        self.assertEqual(self.client.post(path, payload, format='json').status_code, 200)
        added = CurriculumSubject.objects.get(subject=lab)
        self.assertEqual((added.copied_subject_code, added.copied_lab_hours), ('CC222L', 6))

    def test_stale_record_payloads_never_overwrite_new_values(self):
        raw = APIClient()
        raw.force_authenticate(self.director)
        program = Program.objects.create(program_code='BSIT', program_title='Computing')
        cases = [
            (f'subjects/{self.subject.pk}', 'lec_units', 3),
            (f'teachers/{self.teacher.pk}', 'first_name', 'Changed'),
            (f'rooms/{self.room.pk}', 'name', 'Updated room'),
            (f'programs/{program.pk}', 'program_title', 'Information Technology'),
            (f'semesters/{self.term.pk}', 'name', 'First term'),
            (f'class-types/{self.day.pk}', 'starts_at', '06:30:00'),
            ('settings', 'school_address', 'Updated address'),
            ('scheduling-settings', 'lec_minutes_per_unit', 90),
        ]
        for part, field, value in cases:
            with self.subTest(part=part):
                path = '/api/management/' + part + '/'
                before = raw.get(path).json()
                self.assertEqual(raw.patch(path, {field:value}, format='json').status_code, 409)
                saved = raw.patch(path, {field:value, 'previous':before}, format='json')
                self.assertEqual(saved.status_code, 200, saved.data)
                stale = raw.patch(path, {field:before[field], 'previous':before}, format='json')
                self.assertEqual(stale.status_code, 409)
                self.assertEqual(stale.data['current'][field], value)
                self.assertIn(field, stale.data['changed'])
                self.assertEqual(raw.get(path).data[field], value)

    def test_migration_freezes_missing_labels_and_leaves_drafts_alone(self):
        from importlib import import_module
        from types import SimpleNamespace
        from django.apps import apps

        self.book()
        CurriculumSubject.objects.update(copied_subject_code='', copied_subject_title='')
        migration = import_module('core.migrations.0019_freeze_subject_labels')
        migration.recover_labels(apps, SimpleNamespace(connection=connection))
        self.assertEqual(CurriculumSubject.objects.get().copied_subject_code, '')
        Curriculum.objects.update(status='Published')
        migration.recover_labels(apps, SimpleNamespace(connection=connection))
        Subject.objects.update(code='NEW', title='Changed')
        item = CurriculumSubject.objects.get()
        self.assertEqual((item.copied_subject_code, item.copied_subject_title), ('TEST', 'Demo'))
        self.assertEqual(Curriculum.objects.get().published_context['recovered_subjects'], ['TEST'])
