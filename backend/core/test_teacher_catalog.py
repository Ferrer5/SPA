from django.contrib.auth import get_user_model
from django.test import TestCase
from rest_framework.test import APIClient

from . import test_signature_images as fixtures
from .test_support import reviewed
from .models import (AdditionalInstructor, Curriculum, Meeting, SchoolYear, Semester,
                     Subject, Teacher, TeacherSubject)


class TeacherCatalogTests(TestCase):
    setUp = fixtures.SignatureTests.setUp
    publish = fixtures.SignatureTests.publish
    version = fixtures.SignatureTests.version
    actions = fixtures.SignatureTests.actions
    teachers = '/api/management/teachers/'

    def section(self):
        return fixtures.SignatureTests.section(
            self, maker_full_name='Maker', checker_full_name='Checker', approver_full_name='Approver')

    def save(self, selected, previous=(), status=200, teacher=None):
        pk = (teacher or self.teacher).pk
        result = self.client.put(f'{self.teachers}{pk}/subjects/',
                                 dict(subject_ids=selected, previous_ids=previous), format='json')
        self.assertEqual(result.status_code, status, result.data)
        if status == 200:
            self.assertEqual(result.data['catalog_subject_ids'], sorted(selected))

    def test_many_to_many_without_a_term_and_independent_subject_codes(self):
        self.term.delete()
        self.year.delete()
        other = Teacher.objects.create(first_name='Demo', last_name='Teacher')
        lec = Subject.objects.create(code='CC 112', title='Programming', lec_units=2)
        lab = Subject.objects.create(code='CC 112L', title='Programming (Lab)', lab_units=1)
        self.save([lab.pk, lec.pk])
        self.save([lab.pk], teacher=other)
        link = TeacherSubject.objects.get(teacher=self.teacher, subject=lec)
        self.save([lec.pk], [lab.pk, lec.pk])
        self.assertTrue(TeacherSubject.objects.filter(pk=link.pk).exists())
        self.assertEqual(self.client.get(self.teachers).data[1]['catalog_subject_ids'], [lab.pk])
        self.save([], [lec.pk])
        self.assertEqual(TeacherSubject.objects.get().teacher, other)

    def test_only_director_may_change_links_and_only_via_catalog(self):
        path = f'{self.teachers}{self.teacher.pk}/'
        outsider = APIClient()
        self.assertIn(outsider.put(path+'subjects/', {}, format='json').status_code, [401, 403])
        outsider.force_authenticate(get_user_model().objects.create_user('other'))
        self.assertEqual(outsider.put(path+'subjects/', {}, format='json').status_code, 403)
        self.assertEqual(outsider.get(path).status_code, 403)
        self.client.patch(path, {'catalog_subject_ids': [self.subject.pk]}, format='json')
        self.assertFalse(TeacherSubject.objects.exists())

    def test_conflicting_edits_invalid_requests_and_inactive_records(self):
        old = self.subject.pk
        self.save([old])
        self.save([], status=409)
        self.save([old, old], [old], 400)
        self.save([None], [old], 400)
        self.save([99999], [old], 409)
        disabled = Subject.objects.create(code='Old', title='Inactive', is_active=False)
        self.save([disabled.pk], [old], 409)
        self.assertEqual(TeacherSubject.objects.get().subject_id, old)
        self.subject.is_active = False
        self.subject.save()
        self.save([], [old])
        self.save([old], status=409)
        self.teacher.is_active = False
        self.teacher.save()
        self.save([], status=409)

    def test_links_cannot_change_drafts_publications_or_copied_sections(self):
        path = self.section()
        before = self.client.get(path).data
        self.save([self.subject.pk])
        self.assertEqual(self.client.get(path).data, before)
        self.publish(path, authorize=False)
        published = self.client.get(path).data
        year = SchoolYear.objects.create(name='2027-2028')
        term = Semester.objects.create(school_year=year, term='1')
        new = Teacher.objects.create(first_name='Next', last_name='Teacher')
        self.save([self.subject.pk], teacher=new)
        self.save([], [self.subject.pk])
        result = self.client.post(self.actions, dict(action='copy', term=term.pk,
                                  ids=[before['id']], name='Next'), format='json')
        self.assertEqual(result.status_code, 200, result.data)
        copied = Curriculum.objects.get(semester=term)
        self.assertFalse(copied.published_teacher_names)
        self.assertFalse(copied.curriculum_subjects.get().instructor_ids('LEC'))
        self.assertEqual(Meeting.objects.get().instructor_id, self.teacher.pk)
        self.assertEqual(self.client.get(path).data, published)

    def test_published_names_across_renames_and_new_terms(self):
        path = self.section()
        public = path.replace('management', 'public')
        section = Curriculum.objects.get()
        adviser = Teacher.objects.create(first_name='Original', last_name='Adviser')
        section.adviser = adviser
        section.save()
        extra = Teacher.objects.create(first_name='Co', last_name='Teacher')
        AdditionalInstructor.objects.create(curriculum_subject=section.curriculum_subjects.get(),
                                            teacher=extra, component='LEC')
        self.save([self.subject.pk])
        self.publish(path, authorize=False)
        first = fixtures.print_data(self.client.get(public+'print/'))
        for teacher in [adviser, self.teacher, extra]:
            result = self.client.patch(f'{self.teachers}{teacher.pk}/', {'last_name':'Renamed'}, format='json')
            self.assertEqual(result.status_code, 200, result.data)
        saved = self.client.get(path).data['published_teacher_names']
        self.assertEqual(saved[str(extra.pk)]['last_name'], 'Teacher')
        details = APIClient().get(public).data
        self.assertEqual(details['adviser_name'], 'Original Adviser')
        self.assertEqual(details['meetings'][0]['instructor_name'], 'Demo Teacher')
        self.assertNotIn('published_teacher_names', details)
        self.assertEqual(fixtures.print_data(self.client.get(public+'print/')), first)
        self.assertEqual(first['meetings'][0]['instructor'], 'Demo Teacher')
        report = self.client.get('/api/management/actions/teachers/', {
            'action': 'schedule', 'term': self.term.pk, 'id': self.teacher.pk})
        self.assertEqual(report.data['published_teacher']['last_name'], 'Teacher')
        self.assertEqual(report.data['meetings'][0]['instructor'], 'Demo Teacher')
        original_term = self.term
        self.term = Semester.objects.create(school_year=self.year, term='2')
        another = self.section()
        self.publish(another, authorize=False)
        base = '/api/public/teachers/'
        for term, name in [(original_term,'Teacher'), (self.term,'Renamed')]:
            scope = '?semester='+str(term.pk)
            teacher = APIClient().get(base+scope).data[0]
            self.assertNotIn('catalog_subject_ids', teacher)
            self.assertEqual(teacher['last_name'], name)
            schedule = base+str(self.teacher.pk)+'/'
            self.assertEqual(APIClient().get(schedule+'schedule/'+scope).data['teacher'], teacher)
            self.assertContains(APIClient().get(schedule+'print/'+scope), 'Demo '+name)
        self.client.post(self.actions, dict(action='unpublish', ids=[section.pk], **reviewed(self.client, section.pk)), format='json')
        section.refresh_from_db()
        self.assertFalse(section.published_teacher_names)
        self.assertEqual(self.client.get(path).data['adviser_name'], 'Original Renamed')
        self.publish(path, authorize=False)
        self.assertEqual(APIClient().get(public).data['meetings'][0]['instructor_name'], 'Demo Renamed')
