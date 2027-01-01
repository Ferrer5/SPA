from datetime import time

from django.contrib.auth import get_user_model
from django.test import TestCase
from rest_framework.test import APIClient

from .test_support import reviewed

from .models import (ClassType, Curriculum, CurriculumSubject, Meeting, Program, Room,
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

    def test_details_updates(self):
        client = APIClient()
        client.force_authenticate(self.director)
        path = f'/api/management/curricula/{self.public.pk}/'
        original = list(Meeting.objects.values())
        self.assertEqual(client.patch(path, {'name': 'Blocked'}, format='json').status_code, 409)
        self.public.status = 'Draft'
        self.public.save(update_fields=['status'])
        night = ClassType.objects.create(name='Night', starts_at=time(18), ends_at=time(22))
        self.other.is_active = False
        self.other.save()
        for field, value in [('semester', self.first.pk), ('name', self.draft.name),
                             ('class_type', night.pk), ('student_count', -1), ('student_count', 3.5),
                             ('major', 'M' * 201), ('assignment', 'A' * 201),
                             ('adviser', self.other.pk)]:
            response = client.patch(path, reviewed(client, self.public.pk, {field: value}), format='json')
            self.assertEqual(response.status_code, 400, response.data)
            self.assertIn(field, response.data)
        self.teacher.is_active = False
        self.teacher.save()
        self.public.major = 'Saved specialization'
        self.public.assignment = 'Saved duty'
        self.public.maker_full_name = 'Original'
        self.public.save()
        data = dict(name='Updated', student_count=55, major='Design', assignment='Hall',
                    adviser=self.teacher.pk, maker_full_name='Replacement', status='Published')
        response = client.patch(path, reviewed(client, self.public.pk, data), format='json')
        self.assertEqual(response.status_code, 200, response.data)
        self.assertEqual(response.data['maker_full_name'], 'Original')
        self.assertEqual(response.data['status'], 'Draft')
        self.assertEqual(response.data['semester'], self.second.pk)
        for key in ['name', 'student_count', 'adviser', 'major', 'assignment']:
            self.assertEqual(response.data[key], data[key])
        self.public.refresh_from_db()
        self.assertEqual((self.public.major, self.public.assignment), ('Design', 'Hall'))
        cleared = client.patch(path, reviewed(client, self.public.pk, {'major': '', 'assignment': ''}), format='json')
        self.assertEqual(cleared.status_code, 200)
        self.public.refresh_from_db()
        self.assertEqual((self.public.major, self.public.assignment), ('', ''))
        self.assertEqual(list(Meeting.objects.values()), original)
        self.other.is_active = True
        self.other.save()
        self.assertEqual(client.patch(path, reviewed(client, self.public.pk, {'adviser': self.other.pk}), format='json').data['adviser'],
                         self.other.pk)

    def test_major_and_assignment_on_public_schedules_and_copies(self):
        from .actions import copy_section
        program = Program.objects.create(program_code='BIT-CT',
                                         program_title='Industrial Technology – Computing')
        self.public.program = program
        self.public.major = 'Old specialization'
        self.public.assignment = 'Old duty'
        self.public.save()
        url = '/api/public/curricula/'
        for search in ['computing', 'bit-ct', 'Second Section', self.public.major]:
            rows = self.client.get(url, {'semester': self.second.pk, 'search': search}).json()
            self.assertEqual([r['id'] for r in rows], [self.public.pk])
            self.assertEqual(rows[0]['program_title'], program.program_title)
            self.assertEqual(rows[0]['program_code'], program.program_code)
            self.assertEqual(rows[0]['major'], self.public.major)
            self.assertNotIn('assignment', rows[0])
        path = f'{url}{self.public.pk}/'
        detail = self.client.get(path).json()
        self.assertEqual(detail['major'], self.public.major)
        self.assertEqual(detail['assignment'], self.public.assignment)
        response = self.client.get(path+'print/')
        for value in [self.public.major, self.public.assignment, 'Assignment:', 'Major:', 'data:image/webp;base64,']:
            self.assertContains(response, value)
        copied = copy_section(self.public, self.first, 'BIT-CT - 1A')
        self.assertEqual((copied.program, copied.major, copied.assignment),
                         (program, self.public.major, self.public.assignment))

    def test_night_to_day(self):
        client = APIClient()
        client.force_authenticate(self.director)
        section = self.draft
        section.class_type = ClassType.objects.create(name='Night', starts_at=time(18), ends_at=time(22))
        section.save()
        Meeting.objects.filter(curriculum_subject__curriculum=section).update(
            start_time=time(19), end_time=time(20))
        path = f'/api/management/curricula/{section.pk}/'
        self.assertIn('class_type', client.patch(path, reviewed(client, section.pk, {'class_type': self.day.pk}), format='json').data)
        section.refresh_from_db()
        self.assertEqual(section.class_type.name, 'Night')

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
                      'LEC', '2nd Semester', '2026-2027', 'Bagong Pilipinas', 'data:image/webp;base64,']:
            self.assertContains(output, token)
        for token in ['First Section', 'Draft Section', 'Private Term']:
            self.assertNotContains(output, token)
        self.public.status = 'Draft'
        self.public.save(update_fields=['status'])
        for suffix in ('schedule/', 'print/'):
            self.assertEqual(self.client.get(path + suffix, {'semester': self.second.pk}).status_code, 404)
        self.assertEqual(self.client.get(path + 'print/').status_code, 400)

    def test_director_year_summaries(self):
        client = APIClient()
        client.force_authenticate(self.director)
        path = '/api/management/school-years/'
        created = client.post(path, {'name': '2028-2029', 'semester_count': 9, 'curriculum_count': 9})
        self.assertEqual(created.status_code, 201)
        self.assertEqual(created.data['needs_schedule_count'], 0)
        self.assertEqual((created.data['semester_count'], created.data['curriculum_count']), (2, 0))
        with self.assertNumQueries(5):
            rows = client.get(path).json()
        self.assertEqual([(r['name'], r['semester_count'], r['curriculum_count']) for r in rows], [
            ('2028-2029', 2, 0), ('2027-2028', 1, 1), ('2026-2027', 2, 4),
        ])
        self.assertEqual([r['needs_schedule_count'] for r in rows], [0, 0, 3])
        for term in [self.first, self.second, self.hidden]:
            response = client.get(f'/api/management/semesters/{term.pk}/curricula/')
            self.assertEqual(response.status_code, 200)
            self.assertCountEqual([row['id'] for row in response.data],
                                  Curriculum.objects.filter(semester=term).values_list('pk', flat=True))

    def test_readiness_balances_and_integrity(self):
        client = APIClient()
        client.force_authenticate(self.director)
        path = f'/api/management/semesters/{self.first.pk}/curricula/'
        section = self.first.curricula.get()
        section.status = 'Draft'
        section.save()
        item = section.curriculum_subjects.get()
        meeting = item.meetings.get()

        def check(state, count, scheduled):
            row = client.get(path).data[0]
            self.assertEqual((row['schedule_state'], row['subject_count'], row['scheduled_subject_count']),
                             (state, count, scheduled))

        check('complete', 1, 1)
        item.copied_lab_hours = 1
        item.save()
        check('partial', 1, 0)
        meeting.end_time = time(10, 15)  # Extra LEC cannot replace LAB.
        meeting.save()
        check('partial', 1, 0)
        item.copied_lab_hours = 0
        item.save()
        check('partial', 1, 0)
        meeting.end_time = time(8, 45)
        meeting.save()
        check('partial', 1, 0)
        split = Meeting.objects.create(curriculum_subject=item, instructor=meeting.instructor, room=meeting.room,
                                       component='LEC', day=meeting.day, start_time=time(8, 45), end_time=time(9, 15))
        check('complete', 1, 1)
        Meeting.objects.filter(pk=split.pk).update(start_time=time(8, 30), end_time=time(9))
        check('partial', 1, 0)
        Meeting.objects.filter(pk=split.pk).update(start_time=time(12), end_time=time(12, 30))
        check('partial', 1, 0)
        Meeting.objects.filter(pk=split.pk).update(start_time=time(9), end_time=time(9, 30))
        meeting.room.is_active = False
        meeting.room.save()
        check('partial', 1, 0)
        meeting.room.is_active = True
        meeting.room.save()
        meeting.instructor.is_active = False
        meeting.instructor.save()
        check('partial', 1, 0)
        meeting.instructor.is_active = True
        meeting.instructor.save()
        extra = CurriculumSubject.objects.create(curriculum=section, subject=self.draft.curriculum_subjects.get().subject,
                                                  copied_lab_hours=1)
        check('partial', 2, 1)
        extra.copied_lab_hours = 0
        extra.save()
        check('complete', 2, 1)
        item.meetings.all().delete()
        check('empty', 2, 0)
        item.delete()
        check('empty', 1, 0)
        extra.delete()
        check('empty', 0, 0)

    def test_readiness_query_count_is_bounded(self):
        client = APIClient()
        client.force_authenticate(self.director)
        path = f'/api/management/semesters/{self.first.pk}/curricula/'
        for size in (1, 9):
            with self.assertNumQueries(5):
                rows = client.get(path).json()
            self.assertEqual(len(rows), size)
            with self.assertNumQueries(5):
                years = client.get('/api/management/school-years/').json()
            self.assertEqual(years[-1]['needs_schedule_count'], 3 + size - 1)
            if size == 1:
                for n in range(8):
                    section = Curriculum.objects.create(name=f'Extra {n}', semester=self.first, class_type=self.day,
                                                        adviser=self.teacher, student_count=10)
                    CurriculumSubject.objects.create(curriculum=section, subject=self.draft.curriculum_subjects.get().subject,
                                                     copied_lec_hours=1)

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

    def test_availability_scope_and_edit_exclusion(self):
        client = APIClient()
        item = self.draft.curriculum_subjects.get()
        booking = item.meetings.get()
        url = f'/api/management/curriculum-subjects/{item.pk}/availability/'
        self.assertEqual(client.get(url).status_code, 403)
        client.force_authenticate(self.director)
        params = {'instructor': booking.instructor_id}
        rows = client.get(url, params).json()['bookings']
        self.assertCountEqual([row['section'] for row in rows], [self.public.pk, self.draft.pk])
        self.assertEqual((rows[0]['start'], rows[0]['end']), (495, 555))
        params['room'] = booking.room_id
        rows = client.get(url, params).json()['bookings']
        self.assertEqual(len(rows), 3)
        self.assertEqual(len({row['id'] for row in rows}), 3)
        params['editing'] = booking.pk
        self.assertNotIn(booking.pk, [r['id'] for r in client.get(url, params).json()['bookings']])
        params['editing'] = self.public.curriculum_subjects.get().meetings.get().pk
        self.assertEqual(client.get(url, params).status_code, 404)

    def test_checklist_detail(self):
        client = APIClient()
        client.force_authenticate(self.director)
        section = self.first.curricula.get()
        item = section.curriculum_subjects.get()
        url = f'/api/management/curricula/{section.pk}/'

        def detail(state, ready=False):
            with self.assertNumQueries(5):
                response = client.get(url).json()
            self.assertEqual(response['schedule_ready'], ready)
            self.assertEqual(response['adviser_name'], str(section.adviser))
            row = response['curriculum_subjects'][0]
            self.assertEqual(row['schedule_state'], state)
            return row

        detail('complete', True)
        item.copied_lab_hours = 3
        item.save()
        room = item.meetings.get().room
        for start, end in [(15, 16), (13, 15)]:
            Meeting.objects.create(curriculum_subject=item, instructor=self.other, room=room,
                                   day='Monday', component='LAB', start_time=time(start), end_time=time(end))
            if start == 15:
                self.assertEqual(detail('partial')['lab_remaining'], 2)
        rows = detail('complete', True)['meetings']
        self.assertEqual([r['start_time'] for r in rows], ['13:00:00', '15:00:00', '08:15:00'])
        self.assertEqual([r['instructor_name'] for r in rows], [str(self.other), str(self.other), str(self.teacher)])
        self.assertEqual(rows[0]['room_name'], room.name)
        item.copied_lab_hours = 1
        item.save()
        self.assertIn('exceeds', detail('invalid')['schedule_error'])
        item.meetings.all().delete()
        self.assertEqual(detail('empty')['meetings'], [])
        item.copied_lec_hours = item.copied_lab_hours = 0
        item.save()
        self.assertIn('No required', detail('invalid')['schedule_error'])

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
