from datetime import time

from django.contrib.auth import get_user_model
from django.test import TestCase
from rest_framework.test import APIClient

from .models import (ClassType, Curriculum, CurriculumSubject, Meeting, Room,
                     SchoolYear, Semester, Subject, Teacher)


class SemesterAcceptanceTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        year = SchoolYear.objects.create(name='2026-2027')
        other = SchoolYear.objects.create(name='2027-2028')
        cls.first = Semester.objects.create(school_year=year, term='1')
        cls.second = Semester.objects.create(school_year=year, term='2')
        cls.hidden = Semester.objects.create(school_year=other, term='1')
        cls.day = ClassType.objects.create(name='Day', starts_at=time(7), ends_at=time(19))
        cls.teacher = Teacher.objects.create(first_name='Test', last_name='Teacher')
        cls.other = Teacher.objects.create(first_name='Hidden', last_name='Teacher')
        cls.director = get_user_model().objects.create_user('acceptance', is_staff=True, is_superuser=True)
        room = Room.objects.create(name='Hall & Studio')
        for term, name, teacher, status in [
            (cls.first, 'First Section', cls.teacher, 'Published'),
            (cls.second, 'Second Section', cls.teacher, 'Published'),
            (cls.second, 'Draft Section', cls.teacher, 'Draft'),
            (cls.second, 'Draft Teacher', cls.other, 'Draft'),
            (cls.hidden, 'Private Term', cls.teacher, 'Draft'),
        ]:
            curriculum = Curriculum.objects.create(
                semester=term, adviser=teacher, name=name, class_type=cls.day, status=status, student_count=30)
            subject = Subject.objects.create(code=name, title='Design <Studio>', lec_units=1)
            item = CurriculumSubject.objects.create(
                curriculum=curriculum, subject=subject, copied_lec_units=1, copied_lec_hours=1,
                copied_subject_code=subject.code, copied_subject_title=subject.title)
            Meeting.objects.create(curriculum_subject=item, instructor=teacher, room=room,
                                   component='LEC', day='Tuesday', start_time=time(8, 15), end_time=time(9, 15))
        cls.public = Curriculum.objects.get(name='Second Section')
        cls.draft = Curriculum.objects.get(name='Draft Section')

    def test_only_published_terms_and_lists(self):
        terms = self.client.get('/api/public/semesters/').json()
        self.assertEqual([term['id'] for term in terms], [self.second.pk, self.first.pk])
        self.assertIn('2026-2027', terms[0]['label'])
        for kind, pk in [('curricula', self.public.pk), ('teachers', self.teacher.pk)]:
            path = f'/api/public/{kind}/'
            self.assertEqual([r['id'] for r in self.client.get(path, {'semester': self.second.pk}).json()], [pk])
            self.assertEqual(self.client.get(path, {'semester': self.hidden.pk}).json(), [])
            self.assertEqual(self.client.get(path, {'semester': 'bad'}).status_code, 400)

    def test_curriculum_detail_and_print_enforce_term_and_status(self):
        for suffix in ('', 'print/'):
            path = f'/api/public/curricula/{self.public.pk}/{suffix}'
            self.assertContains(self.client.get(path, {'semester': self.second.pk}), 'Second Section')
            self.assertEqual(self.client.get(path, {'semester': self.first.pk}).status_code, 404)
            draft = f'/api/public/curricula/{self.draft.pk}/{suffix}'
            self.assertEqual(self.client.get(draft, {'semester': self.second.pk}).status_code, 404)

    def test_teacher_detail_and_print_share_published_rows(self):
        path = f'/api/public/teachers/{self.teacher.pk}/'
        data = self.client.get(path + 'schedule/', {'semester': self.second.pk}).json()
        self.assertEqual([r['section'] for r in data['meetings']], ['Second Section'])
        output = self.client.get(path + 'print/', {'semester': self.second.pk})
        for token in ['Second Section', 'Hall &amp; Studio', 'Design &lt;Studio&gt;', '08:15', '09:15',
                      'LEC', '2nd Semester', '2026-2027', 'Bagong Pilipinas', 'data:image/']:
            self.assertContains(output, token)
        for token in ['First Section', 'Draft Section', 'Private Term']:
            self.assertNotContains(output, token)
        self.public.status = 'Draft'
        self.public.save(update_fields=['status'])
        for suffix in ('schedule/', 'print/'):
            self.assertEqual(self.client.get(path + suffix, {'semester': self.second.pk}).status_code, 404)
        self.assertEqual(self.client.get(path + 'print/').status_code, 400)

    def test_director_creation_uses_selected_term(self):
        client = APIClient()
        client.force_authenticate(self.director)
        response = client.post(f'/api/management/semesters/{self.second.pk}/curricula/', {
            'name': 'New term', 'adviser': self.teacher.pk, 'class_type': self.day.pk,
            'student_count': 30, 'semester': self.first.pk,
            'maker_full_name': 'Test Maker', 'checker_full_name': 'Test Checker',
            'approver_full_name': 'Test Approver',
        })
        self.assertEqual(response.status_code, 201, response.data)
        self.assertEqual(response.data['semester'], self.second.pk)
        path = f"/api/management/curricula/{response.data['id']}/print/"
        self.assertEqual(client.get(path, {'semester': self.first.pk}).status_code, 404)
        self.assertContains(client.get(path, {'semester': self.second.pk}), 'New term')

    def test_partial_component_minutes_in_curriculum_detail(self):
        item = self.draft.curriculum_subjects.get()
        item.copied_lab_hours = 3
        item.save(update_fields=['copied_lab_hours'])
        lec = item.meetings.get()
        lec.end_time = time(9)
        lec.save(update_fields=['end_time'])
        Meeting.objects.create(curriculum_subject=item, instructor=lec.instructor, room=lec.room,
                               day='Friday', component='LAB', start_time=time(13), end_time=time(14, 16))
        client = APIClient()
        client.force_authenticate(self.director)
        response = client.get(f'/api/management/curricula/{self.draft.pk}/')
        row = response.data['curriculum_subjects'][0]
        self.assertEqual(row['lec_remaining'] * 60, 15)
        self.assertEqual(round(row['lab_remaining'] * 60), 104)
