from datetime import time
from io import BytesIO

from django.contrib.auth import get_user_model
from django.test import TestCase
from openpyxl import load_workbook
from rest_framework.test import APIClient

from .models import (
    ClassType, Curriculum, CurriculumSubject, DirectorActivity, Meeting, RecycledRecord,
    Room, SchoolYear, Semester, Subject, Teacher, UnavailablePeriod,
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
        self.client = APIClient()
        self.client.force_authenticate(self.director)

    def action(self, kind, action, expected=200, **data):
        result = self.client.post(f'/api/management/actions/{kind}/', {'action': action, **data}, format='json')
        self.assertEqual(result.status_code, expected, getattr(result, 'data', None))
        return result

    def book(self, expected=201, **overrides):
        data = dict(room=self.room.pk, instructor=self.teacher.pk, day='Monday', start_time='08:00',
                    duration_minutes=60, component='LEC')
        result = self.client.post(f'/api/management/curriculum-subjects/{self.item.pk}/meetings/',
                                  {**data, **overrides}, format='json')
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

    def test_copy_and_publish_are_atomic_on_late_failure(self):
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

    def test_reassign_conflict_rollback_then_room_transfer(self):
        meeting = self.book()
        self.action('teachers', 'block', id=self.other.pk, term=self.term.pk, day='Monday',
                    start_time='08:15', end_time='08:30')
        self.action('teachers', 'transfer', 409, id=self.teacher.pk, term=self.term.pk,
                    target=self.other.pk, components=[[self.item.pk, 'LEC']])
        self.item.refresh_from_db()
        self.assertEqual(self.item.lec_instructor, self.teacher)
        self.action('rooms', 'transfer', id=self.room.pk, term=self.term.pk,
                    target=self.other_room.pk, ids=[meeting['id']])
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
