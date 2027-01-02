from datetime import time
from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.db import IntegrityError
from django.test import TestCase
from rest_framework.test import APIClient

from .test_support import reviewed

from .models import ClassType, Curriculum, CurriculumSubject, Meeting, Room, SchoolYear, Semester, Subject, Teacher


class SubjectSyncTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.director = get_user_model().objects.create_superuser(username='sync')
        cls.teacher = Teacher.objects.create(first_name='Test', last_name='Teacher')
        cls.section = Curriculum.objects.create(
            semester=Semester.objects.create(school_year=SchoolYear.objects.create(name='2026-2027'), term='1'),
            adviser=cls.teacher, name='Section', student_count=40,
            class_type=ClassType.objects.create(name='Day', starts_at=time(7), ends_at=time(19)))
        cls.old = Subject.objects.create(code='Renamed', title='Changed', lec_units=5, is_active=False)
        cls.new = Subject.objects.create(code='A', title='New', lec_units=2, lab_units=1)
        cls.extra = Subject.objects.create(code='B', title='Other', lec_units=1)
        cls.item = CurriculumSubject.objects.create(
            curriculum=cls.section, subject=cls.old, copied_subject_code='A', copied_subject_title='Original',
            copied_lec_units=1, copied_lec_hours=1, lec_instructor=cls.teacher)
        cls.meeting = Meeting.objects.create(
            curriculum_subject=cls.item, instructor=cls.teacher, room=Room.objects.create(name='Hall'),
            day='Tuesday', start_time=time(8), end_time=time(9), component='LEC')
        cls.url = f'/api/management/curricula/{cls.section.pk}/subjects/sync/'

    def setUp(self):
        self.client = APIClient()
        self.client.force_authenticate(self.director)

    def sync(self, ids, **kwargs):
        data = {'subject_ids': ids, 'assignments': [[self.item.pk, self.old.pk]], **kwargs}
        return self.client.put(self.url, reviewed(self.client, self.section.pk, data), format='json')

    def test_snapshots_totals_print_and_replay(self):
        ids = [self.old.pk, self.new.pk]
        response = self.sync(ids)
        self.assertEqual(response.status_code, 200, response.data)
        self.assertEqual(response.data['total_units'], 4)
        self.assertEqual(response.data['hours_per_week'], 6)
        self.assertEqual(response.data['preparations'], 1)
        self.assertEqual(response.data['schedule_state'], 'partial')
        self.assertEqual(self.sync(ids).data, response.data)
        self.item.refresh_from_db()
        self.assertEqual(self.item.copied_subject_title, 'Original')
        self.assertEqual(self.item.lec_instructor_id, self.teacher.pk)
        self.assertEqual(Meeting.objects.get().pk, self.meeting.pk)
        page = self.client.get(f'/api/management/curricula/{self.section.pk}/print/?semester={self.section.semester_id}')
        self.assertContains(page, '"preparations": 1')
        CurriculumSubject.objects.filter(pk=self.item.pk).update(copied_subject_code='')
        self.assertEqual(self.sync(ids).data['preparations'], 2)
        self.assertEqual(self.sync([self.old.pk, self.extra.pk]).status_code, 409)
        self.assertEqual(CurriculumSubject.objects.count(), 2)

    def test_invalid_inactive_unauthorized_and_published(self):
        self.extra.is_active = False
        self.extra.save()
        for ids in [[], [self.new.pk] * 2, [self.extra.pk], [99999999], [True], ['1']]:
            self.assertEqual(self.sync(ids).status_code, 400)
        self.assertEqual(self.sync([self.new.pk], assignments=[]).status_code, 409)
        self.section.status = 'Published'
        self.section.save()
        self.assertEqual(self.sync([self.old.pk, self.new.pk]).status_code, 409)
        self.assertEqual(self.sync([self.old.pk]).status_code, 409)
        self.assertEqual(APIClient().put(self.url, {}, format='json').status_code, 403)
        self.assertEqual(CurriculumSubject.objects.count(), 1)

    def test_direct_delete_cannot_bypass_review(self):
        url = f'/api/management/curriculum-subjects/{self.item.pk}/'
        self.assertEqual(self.client.delete(url, reviewed(self.client, self.section.pk), format='json').status_code, 409)
        self.assertTrue(Meeting.objects.filter(pk=self.meeting.pk).exists())
        self.meeting.delete()
        self.assertEqual(self.client.delete(url, reviewed(self.client, self.section.pk), format='json').status_code, 409)

    def test_single_subject_removal_requires_current_review(self):
        url = f'/api/management/curriculum-subjects/{self.item.pk}/'
        self.section.status = 'Published'
        self.section.save()
        blocked = self.client.delete(url)
        self.assertEqual(blocked.status_code, 409)
        self.assertNotIn('confirmation', blocked.data)
        self.assertIn('Unpublish', blocked.data['detail'])
        self.assertEqual(self.client.post('/api/management/actions/curricula/',
                                         {'action': 'unpublish', 'ids': [self.section.pk], **reviewed(self.client,self.section.pk)}, format='json').status_code, 200)
        review = self.client.delete(url, reviewed(self.client, self.section.pk), format='json')
        self.assertEqual(review.status_code, 409)
        self.assertEqual(review.data['removals'][0]['meeting_count'], 1)
        self.assertFalse(review.data['published'])
        self.meeting.day = 'Friday'
        self.meeting.save()
        stale = self.client.delete(url, reviewed(self.client, self.section.pk, {'confirmation': review.data['confirmation']}), format='json')
        self.assertEqual(stale.status_code, 409)
        self.assertTrue(Meeting.objects.filter(pk=self.meeting.pk).exists())
        current = self.client.delete(url, reviewed(self.client, self.section.pk), format='json').data['confirmation']
        self.assertEqual(self.client.delete(url, reviewed(self.client, self.section.pk, {'confirmation': current}), format='json').status_code, 204)
        self.section.refresh_from_db()
        self.assertEqual(self.section.status, 'Draft')
        self.assertFalse(self.section.curriculum_subjects.exists())

    def test_removal_consent_and_atomic_rollback(self):
        ids = [self.new.pk, self.extra.pk]
        review = self.sync(ids)
        self.assertEqual(review.status_code, 409)
        self.assertEqual(review.data['removals'], [
            {'code': 'A', 'title': 'Original', 'meeting_count': 1, 'teacher_count': 1}])
        self.assertTrue(Meeting.objects.filter(pk=self.meeting.pk).exists())
        token = review.data['confirmation']
        self.assertEqual(self.sync(ids, confirmation=token+'x').status_code, 409)
        self.meeting.day = 'Wednesday'
        self.meeting.save()
        self.assertEqual(self.sync(ids, confirmation=token).status_code, 409)
        token = self.sync(ids).data['confirmation']
        with patch('core.views._assign_subject', side_effect=IntegrityError):
            self.assertEqual(self.sync(ids, confirmation=token).status_code, 409)
        self.assertEqual(CurriculumSubject.objects.get().pk, self.item.pk)
        self.assertTrue(Meeting.objects.filter(pk=self.meeting.pk).exists())
        self.assertEqual(self.sync(ids, confirmation=token).status_code, 200)
        self.assertFalse(Meeting.objects.exists())
        self.assertCountEqual(CurriculumSubject.objects.values_list('subject_id', flat=True), ids)
