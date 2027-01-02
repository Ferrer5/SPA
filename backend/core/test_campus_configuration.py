import json
from datetime import time
from decimal import Decimal
from tempfile import TemporaryDirectory

from django.contrib.auth import get_user_model
from django.core.files.uploadedfile import SimpleUploadedFile
from django.db import connection
from django.test import TestCase
from django.test.utils import CaptureQueriesContext
from rest_framework.test import APIClient

from .test_support import ReviewedClient, reviewed

from .models import (
    BreakPeriod, ClassType, Curriculum, CurriculumSubject, Meeting,
    Program, Room, SchedulingSettings, SchoolSettings, SchoolYear, Semester,
    Subject, Teacher,
)


class CampusConfigurationTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.director = get_user_model().objects.create_user(
            username='campus-test-director', password='test-only', is_staff=True, is_superuser=True)
        cls.year = SchoolYear.objects.create(name='2026-2027')
        cls.term = Semester.objects.create(school_year=cls.year, term='1')
        cls.day = ClassType.objects.create(name='Day', starts_at=time(7), ends_at=time(19))
        cls.night = ClassType.objects.create(name='Night', starts_at=time(16), ends_at=time(21))
        cls.teacher = Teacher.objects.create(first_name='Test', last_name='Instructor')
        cls.room = Room.objects.create(name='Test Room')
        cls.section = Curriculum.objects.create(
            semester=cls.term, class_type=cls.day, adviser=cls.teacher,
            name='Test section', student_count=12)
        cls.subject = Subject.objects.create(code='QA101', title='Test subject', lec_units=1, lab_units=1)
        cls.old = CurriculumSubject.objects.create(
            curriculum=cls.section, subject=cls.subject, lec_instructor=cls.teacher,
            copied_lec_units=1, copied_lab_units=1, copied_lec_hours=1, copied_lab_hours=3,
            copied_subject_code=cls.subject.code, copied_subject_title=cls.subject.title)

    def setUp(self):
        self.client = ReviewedClient()
        self.client.force_authenticate(self.director)

    def test_admin_cannot_deactivate_booked_resources(self):
        Meeting.objects.create(curriculum_subject=self.old, instructor=self.teacher, room=self.room,
                               component='LEC', day='Monday', start_time=time(8), end_time=time(9))
        self.client.force_login(self.director)
        for record, fields in [(self.teacher, {'first_name':'Test', 'last_name':'Instructor'}),
                               (self.room, {'name':'Test Room'})]:
            path = f'/admin/core/{record._meta.model_name}/{record.pk}/change/'
            result = self.client.post(path, {**fields, '_save': 'Save'})
            self.assertContains(result, 'scheduled class meetings')
            record.refresh_from_db()
            self.assertTrue(record.is_active)
            self.assertEqual(self.client.post(path, {**fields, 'is_active':'on', '_save':'Save'}).status_code, 302)

    def test_admin_subject_hours_use_one_rate_lookup_per_page(self):
        self.client.force_login(self.director)
        SchedulingSettings.objects.update_or_create(pk=1, defaults=dict(lec_minutes_per_unit=90, lab_minutes_per_unit=120))
        Subject.objects.bulk_create([Subject(code=f'B{i}', title='Test', lec_units=1, lab_units=1) for i in range(99)])
        with CaptureQueriesContext(connection) as queries:
            result = self.client.get('/admin/core/subject/')
        self.assertContains(result, 'class="field-weekly_hours">3.5', count=100)
        reads = [q for q in queries if 'core_schedulingsettings' in q['sql'].lower()]
        self.assertEqual(len(reads), 1)

    def path(self, resource):
        return '/api/management/' + resource + '/'

    def payload(self, resource, data):
        if resource.startswith(('curricula/', 'curriculum-subjects/')):
            return reviewed(self.client, self.section.pk, data)
        return data

    def post(self, resource, data):
        return self.client.post(self.path(resource), self.payload(resource, data), format='json')

    def patch(self, resource, data):
        return self.client.patch(self.path(resource), self.payload(resource, data), format='json')

    def print_data(self):
        response = self.client.get(self.path(f'curricula/{self.section.pk}/print'))
        self.assertEqual(response.status_code, 200)
        return json.loads(response.content.decode().split('id="spa-print-data" type="application/json">')[1].split('</script>')[0])

    def test_school_profile_singleton_and_prints(self):
        public = APIClient()
        fields = dict(campus_name='QA Campus', school_address='Test address')
        self.assertEqual(public.patch(self.path('settings'), fields, format='json').status_code, 403)
        response = self.patch('settings', {**fields, 'school_name': 'Other University', 'school_acronym': 'OTHER'})
        self.assertEqual(response.status_code, 200)
        self.assertNotIn('school_name', response.data)
        self.assertNotIn('school_acronym', response.data)
        self.assertEqual(SchoolSettings.objects.count(), 1)
        self.assertEqual(public.get('/api/public/school-info/').json(), {'id': 1, **fields})
        dto = self.print_data()
        self.assertEqual((dto['schoolName'], dto['campus'], dto['location']),
                         ('CEBU TECHNOLOGICAL UNIVERSITY', fields['campus_name'], fields['school_address']))
        self.assertTrue(all(value.startswith('data:image/') for value in dto['assets'].values()))
        self.section.status = 'Published'
        self.section.save(update_fields=['status'])
        Meeting.objects.create(curriculum_subject=self.old, instructor=self.teacher, room=self.room,
                               component='LEC', day='Monday', start_time=time(7), end_time=time(8))
        teacher_print = public.get(f'/api/public/teachers/{self.teacher.pk}/print/?semester={self.term.pk}')
        self.assertContains(teacher_print, 'CEBU TECHNOLOGICAL UNIVERSITY')
        self.assertContains(teacher_print, 'QA Campus')
        self.assertContains(teacher_print, 'Test address')

    def test_school_profile_put_and_patch_preserve_legacy_values(self):
        legacy_values = {
            'header_text': 'Stored campus heading',
            'logo_files': ['stored-header.png'],
            'footer_logo_files': ['stored-footer.png'],
            'print_options': {'stored': True},
            'header_logo': 'school-branding/stored-header.png',
            'footer_logo': 'school-branding/stored-footer.png',
        }
        settings, _ = SchoolSettings.objects.update_or_create(pk=1, defaults=legacy_values)
        url = self.path('settings')
        original = self.client.get(url).json()

        with TemporaryDirectory() as media_root, self.settings(MEDIA_ROOT=media_root):
            for method in ('put', 'patch'):
                with self.subTest(method=method):
                    profile = {'campus_name': f'{method} campus', 'school_address': f'{method} address'}
                    response = getattr(self.client, method)(url, {
                        **profile,
                        'id': 2,
                        'header_text': 'Replacement campus heading',
                        'logo_files': json.dumps(['replacement-header.png']),
                        'footer_logo_files': json.dumps(['replacement-footer.png']),
                        'print_options': json.dumps({'replacement': True}),
                        'header_logo': SimpleUploadedFile('replacement-header.png', b'new header'),
                        'footer_logo': SimpleUploadedFile('replacement-footer.png', b'new footer'),
                    }, format='multipart')
                    self.assertEqual(response.status_code, 200, response.data)
                    self.assertEqual(response.json(), {**original, **profile})
                    fields = [*legacy_values, *profile]
                    saved = SchoolSettings.objects.values(*fields).get(pk=settings.pk)
                    self.assertEqual(saved, {**legacy_values, **profile})

    def test_school_profile_legacy_header_cannot_set_campus_name(self):
        original = {
            'campus_name': 'Stored campus name', 'school_address':'Stored address',
            'header_text': 'Stored campus heading',
            'print_options': {'stored': True},
        }
        settings, _ = SchoolSettings.objects.update_or_create(pk=1, defaults=original)
        url = self.path('settings')
        for method in ('put', 'patch'):
            with self.subTest(method=method):
                response = getattr(self.client, method)(url, {
                    'header_text': 'Attempted campus name',
                    'print_options': {'replacement': True},
                    'school_address': settings.school_address,
                }, format='json')
                self.assertEqual(response.status_code, 200, response.data)
                self.assertEqual(SchoolSettings.objects.values(*original).get(pk=settings.pk), original)

    def test_rate_settings_new_assignments_only_and_import(self):
        public = APIClient()
        self.assertEqual(public.get(self.path('scheduling-settings')).status_code, 403)
        self.assertEqual(self.client.get(self.path('scheduling-settings')).json()['lab_minutes_per_unit'], 180)
        self.assertEqual(self.patch('scheduling-settings', {'lec_minutes_per_unit': 0}).status_code, 400)
        self.assertEqual(self.patch('scheduling-settings', {'lec_minutes_per_unit': 90, 'lab_minutes_per_unit': 61}).status_code, 200)
        self.assertEqual(SchedulingSettings.objects.count(), 1)
        self.assertAlmostEqual(self.client.get(self.path(f'subjects/{self.subject.pk}')).json()['hours_per_week'], 151/60, places=5)
        preview = self.client.post(self.path('import/subjectcodes/preview'),
                    {'file': SimpleUploadedFile('qa.csv', b'Code,Title,LEC,LAB\nQA2,New subject,1,1\n')},
                    format='multipart')
        self.assertEqual(preview.status_code, 200, preview.data)
        self.assertAlmostEqual(preview.data['rows'][0]['calculated_hours'], 151/60, places=5)
        subject = Subject.objects.create(code='QA102', title='Second test', lec_units=1, lab_units=1)
        response = self.post(f'curricula/{self.section.pk}/subjects', {'subject': subject.pk})
        self.assertEqual(response.status_code, 201, response.data)
        item = CurriculumSubject.objects.get(pk=response.data['id'])
        self.assertEqual(item.required_minutes('LEC'), 90)
        self.assertEqual(item.required_minutes('LAB'), 61)
        self.old.refresh_from_db()
        self.assertEqual((self.old.copied_lec_hours, self.old.copied_lab_hours), (Decimal(1), Decimal(3)))
        url = f'curriculum-subjects/{item.pk}/meetings'
        booking = {'component':'LAB', 'day':'Monday', 'start_time':'08:00',
                   'duration_minutes':62, 'instructor':self.teacher.pk,'room':self.room.pk}
        self.assertEqual(self.post(url, booking).status_code, 400)
        self.assertEqual(self.patch(f'curriculum-subjects/{item.pk}', {'lab_instructor':self.teacher.pk}).status_code, 200)
        self.assertEqual(self.post(url, booking).status_code, 400)
        booking['duration_minutes'] = 61
        self.assertEqual(self.post(url, booking).status_code, 201)
        detail = self.client.get(self.path(f'curricula/{self.section.pk}')).json()
        self.assertAlmostEqual(detail['hours_per_week'], 391/60, places=5)
        self.assertEqual(self.print_data()['hoursPerWeek'], '6h 31m')

    def test_terms_and_protection(self):
        for n, label in [(10, 'Final block'), (3, 'Summer')]:
            response = self.post('semesters', {'school_year':self.year.pk, 'term':str(n), 'name':label})
            self.assertEqual(response.status_code, 201, response.data)
        terms = self.client.get(self.path('semesters')).json()
        self.assertEqual([row['sequence'] for row in terms], [1,3,10])
        self.assertEqual(terms[1]['label'], 'Summer')
        self.assertEqual(self.patch(f'semesters/{terms[1]["id"]}', {'name':'Summer session'}).status_code, 200)
        self.assertEqual(self.post('semesters', {'school_year':self.year.pk, 'term':'03'}).status_code, 400)
        self.assertEqual(self.client.delete(self.path(f'semesters/{self.term.pk}')).status_code, 409)
        self.assertEqual(self.client.delete(self.path(f'semesters/{terms[2]["id"]}')).status_code, 204)

    def test_programs_need_only_code_and_title(self):
        fields = {'program_code':'QAP', 'program_title':'Test Program'}
        self.assertEqual(APIClient().post(self.path('programs'), fields, format='json').status_code, 403)
        for key in fields:
            self.assertEqual(self.post('programs', {**fields, key:' '}).status_code, 400)
        program = self.post('programs', fields)
        self.assertEqual(program.status_code, 201, program.data)
        self.assertEqual(program.data, {'id':program.data['id'], **fields})
        self.assertEqual(self.client.get(self.path('programs')).data, [program.data])
        self.assertEqual(self.post('programs', fields).status_code, 400)
        self.assertEqual(self.patch(f'programs/{program.data["id"]}', {'program_title':'Updated Program'}).status_code, 200)
        self.assertEqual(self.patch(f'curricula/{self.section.pk}', {'program':program.data['id']}).status_code, 200)
        self.assertEqual(self.client.delete(self.path(f'programs/{program.data["id"]}')).status_code, 409)
        self.assertEqual(self.patch(f'curricula/{self.section.pk}', {'program':None}).status_code, 200)
        self.assertEqual(self.client.delete(self.path(f'programs/{program.data["id"]}')).status_code, 204)

    def test_retired_department_routes_are_unavailable(self):
        for path in ['departments', 'departments/1']:
            self.assertEqual(self.client.get(self.path(path)).status_code, 404)
        for report in ['actions/departments', 'actions/removal']:
            response = self.client.get(self.path(report), {'resource':'departments', 'id':1})
            self.assertEqual(response.status_code, 400)

    def test_configured_breaks_class_bounds_and_availability(self):
        self.assertEqual(self.post('class-types', {'name':'Afternoon', 'starts_at':'12:00','ends_at':'17:00'}).status_code,400)
        lunch = BreakPeriod.objects.get(class_type=self.day)
        self.assertEqual(self.patch(f'break-periods/{lunch.pk}', {'start_time':'11:30','end_time':'12:30'}).status_code,200)
        extra = self.post('break-periods', {'class_type':self.day.pk,'break_name':'Recess','start_time':'09:00','end_time':'09:30'})
        self.assertEqual(extra.status_code,201,extra.data)
        self.assertEqual(self.post('break-periods', {'class_type':self.day.pk, 'break_name':'Overlap','start_time':'09:20','end_time':'10:00'}).status_code,400)
        self.assertEqual(self.post('break-periods', {'class_type':self.night.pk, 'break_name':'Outside','start_time':'13:00','end_time':'14:00'}).status_code,400)
        availability = self.client.get(self.path(f'curriculum-subjects/{self.old.pk}/availability'),
                                       {'instructor':self.teacher.pk,'room':self.room.pk})
        self.assertEqual(availability.status_code,200,availability.data)
        self.assertEqual(availability.data['breaks'], [{'name':'Recess','start':540,'end':570},{'name':'Lunch break','start':690,'end':750}])
        url = f'curriculum-subjects/{self.old.pk}/meetings'
        row = {'component':'LEC','day':'Monday','start_time':'08:45','duration_minutes':60,
               'instructor':self.teacher.pk,'room':self.room.pk}
        blocked = self.post(url,row)
        self.assertEqual(blocked.status_code,400)
        self.assertIn('Recess',blocked.data['detail'])
        row['start_time']='09:30'
        self.assertEqual(self.post(url,row).status_code,201)
        self.assertEqual(self.patch(f'break-periods/{extra.data["id"]}',{'end_time':'09:45'}).status_code,400)
        self.assertEqual(self.patch(f'class-types/{self.day.pk}',{'starts_at':'10:00'}).status_code,400)
        self.assertEqual(self.client.delete(self.path(f'break-periods/{extra.data["id"]}')).status_code,204)
        self.assertEqual(self.print_data()['breakPeriods'], [{'start':690,'end':750}])
        self.assertEqual(self.patch(f'class-types/{self.day.pk}', {'starts_at':'08:00'}).status_code,200)
        self.assertEqual(self.print_data()['startsAt'],480)
