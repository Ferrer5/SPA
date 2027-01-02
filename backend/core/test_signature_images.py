import base64
from datetime import time
from io import BytesIO
import json

from django.contrib.auth import get_user_model
from django.test import TestCase
from PIL import Image
from rest_framework.test import APIClient

from .test_support import ReviewedClient, reviewed

from .models import (BreakPeriod, ClassType, Curriculum, CurriculumSubject, DirectorActivity, Meeting, Official, Program,
                     Room, SchoolYear, Semester, SignatureAsset, SignatoryAssignment, SignatorySnapshot,
                     Subject, Teacher)


def sample(fmt='PNG', color='blue', blank=False):
    image = Image.new('RGB' if fmt == 'JPEG' else 'RGBA', (70, 20), 'white' if fmt == 'JPEG' else (0, 0, 0, 0))
    if not blank:
        image.paste(color, (2, 3, 36, 12))
    stream = BytesIO()
    image.save(stream, fmt)
    return base64.b64encode(stream.getvalue()).decode()


def print_data(response):
    html = response.content.decode()
    return json.loads(html.split('id="spa-print-data" type="application/json">')[1].split('</script>')[0])


class SignatureTests(TestCase):
    path = '/api/management/schedule-signatories/'
    actions = '/api/management/actions/curricula/'

    def setUp(self):
        self.director = get_user_model().objects.create_user('director', is_staff=True, is_superuser=True)
        self.client = ReviewedClient()
        self.client.force_authenticate(self.director)
        self.year = SchoolYear.objects.create(name='2026-2027')
        self.term = Semester.objects.create(school_year=self.year, term='1')
        self.day = ClassType.objects.create(name='Day', starts_at=time(7), ends_at=time(19))
        self.teacher = Teacher.objects.create(first_name='Demo', last_name='Teacher')
        self.room = Room.objects.create(name='Room')
        self.subject = Subject.objects.create(code='TEST', title='Example', lec_units=1)

    def configure(self, role, status=200, **changes):
        body = dict(role=role, mode='upload', full_name='Sample Official', position='Director', authorized=True,
                    image=sample(), revision=self.client.get(self.path).data['revision'])
        result = self.client.put(self.path, {**body, **changes}, format='json')
        self.assertEqual(result.status_code, status, result.data)
        return result.data

    def prepare(self):
        self.configure('maker', offset_x=-12, scale=70)
        self.configure('checker', position='Dean', full_name='Another Person', image=sample('JPEG'))
        self.configure('approver', mode='reuse', source_role='maker')

    def section(self, name='Section A', **extras):
        create = self.client.post(f'/api/management/semesters/{self.term.pk}/curricula/', {
            'class_type': self.day.pk, 'adviser': self.teacher.pk, 'student_count': 12, 'name': name,
            **extras,
        }, format='json')
        self.assertEqual(create.status_code, 201, create.data)
        section = Curriculum.objects.get(pk=create.data['id'])
        item = CurriculumSubject.objects.create(curriculum=section, subject=self.subject, lec_instructor=self.teacher,
                                                copied_subject_code='TEST', copied_subject_title='Example',
                                                copied_lec_units=1, copied_lec_hours=1)
        Meeting.objects.create(curriculum_subject=item, instructor=self.teacher, room=self.room,
                               component='LEC', day='Tuesday', start_time=time(8), end_time=time(9))
        return f'/api/management/curricula/{section.pk}/'

    def publish(self, path, status=200, authorize=True, **headers):
        if not authorize and status == 200:
            headers.setdefault('HTTP_IF_MATCH', self.version(path))
        result = self.client.post(path+'publish/', {'authorize_signatures': authorize}, format='json', **headers)
        self.assertEqual(result.status_code, status, result.data)

    def version(self, path):
        return '"'+self.client.get(path).data['schedule_digest']+'"'

    def test_private_endpoints_and_upload_validation(self):
        for change in [dict(authorized=False), dict(image='abc'), dict(offset_x=-51), dict(scale=110),
                       dict(image=base64.b64encode(b'not a PNG').decode()), dict(image=sample(blank=True))]:
            self.configure('maker', 400, **change)
        self.assertFalse(Official.objects.exists())
        self.assertFalse(SignatureAsset.objects.exists())
        self.configure('maker')
        asset = SignatureAsset.objects.get()
        url = self.path+f'maker/{asset.pk}/'
        self.assertEqual(self.client.get(url).content, bytes(asset.png))
        self.assertIn('no-store', self.client.get(url)['Cache-Control'])
        self.assertIn('no-store', self.client.get(self.path)['Cache-Control'])
        self.assertNotIn(sample(), str(self.client.get(self.path).data))
        self.assertEqual(self.client.get(self.path+f'checker/{asset.pk}/').status_code, 404)
        outsider = APIClient()
        for user in (None, get_user_model().objects.create_user('staff', is_staff=True)):
            if user:
                outsider.force_authenticate(user)
            self.assertEqual(outsider.get(self.path).status_code, 403)
            self.assertEqual(outsider.put(self.path, {}, format='json').status_code, 403)
            self.assertEqual(outsider.get(url).status_code, 403)

    def test_exact_identity_role_permission_and_stale_edit(self):
        old = self.configure('maker')
        self.configure('approver', 400, mode='reuse', source_role='maker', authorized=False)
        self.configure('approver', 409, mode='reuse', source_role='maker', full_name='Different Official')
        self.configure('maker', 409, mode='keep', position='Different Position')
        self.configure('maker', 400, mode='none')
        self.configure('approver', mode='reuse', source_role='maker')
        self.configure('checker', 409, revision=old['revision'])
        self.assertEqual(Official.objects.count(), 1)
        self.assertEqual(SignatureAsset.objects.count(), 1)
        self.assertEqual(SignatoryAssignment.objects.count(), 2)

    def test_signed_copy_is_private_and_snapshots_are_frozen(self):
        self.prepare()
        path = self.section()
        self.assertEqual(self.client.get(path+'print/?signed=1').status_code, 409)
        self.publish(path, 409)
        self.publish(path, HTTP_IF_MATCH=self.version(path))
        self.assertEqual(SignatorySnapshot.objects.filter(authorized_by=self.director).count(), 3)
        url = path+'print/?signed=1&preview=1'
        signed = self.client.get(url)
        self.assertEqual(signed.status_code, 200)
        self.assertIn('no-store', signed['Cache-Control'])
        people = print_data(signed)['signatories']
        ink = people['Prepared by']['signature']
        self.assertEqual((ink['scale'], ink['offset_x']), (70, -12))
        self.assertEqual(ink['src'], people['Approved']['signature']['src'])
        self.assertTrue(people['Certified True & Correct']['signature']['src'].startswith('data:image/png;base64,'))
        self.assertTrue(DirectorActivity.objects.filter(action='Authorized signed copy').exists())
        self.assertTrue(DirectorActivity.objects.filter(action='Opened signed copy').exists())
        self.assertEqual(APIClient().get(url).status_code, 403)
        public = url.replace('/management/', '/public/')
        for response in (APIClient().get(public), self.client.get(public), self.client.get(path+'print/')):
            self.assertNotIn(ink['src'].encode(), response.content)
            self.assertTrue(all('signature' not in person for person in print_data(response)['signatories'].values()))
        self.configure('maker', full_name='Next Director', image=sample(color='black'))
        self.configure('approver', mode='none', confirm_remove=True)
        self.assertEqual(print_data(self.client.get(url))['signatories'], people)
        self.publish(path, 409, authorize=False)
        Curriculum.objects.update(student_count=16)
        self.assertEqual(self.client.get(url).status_code, 409)
        images = self.client.get(path).data['signature_images']
        self.assertTrue(images['invalid'])
        self.assertEqual(images['available'], [])
        self.assertNotContains(self.client.get(path+'print/?preview=1'), 'data-authorized="yes"')

    def test_migration_preserves_authorized_copies(self):
        from importlib import import_module
        from types import SimpleNamespace
        from django.apps import apps
        from django.db import connection

        self.prepare()
        path = self.section()
        self.publish(path, HTTP_IF_MATCH=self.version(path))
        url = path+'print/?signed=1'
        signed = print_data(self.client.get(url))
        migrate = import_module('core.migrations.0018_published_context')
        migrate.freeze_existing(apps, SimpleNamespace(connection=connection))
        context = Curriculum.objects.get().published_context
        self.assertTrue(context['signed'])
        self.assertNotIn('rooms', context)
        self.assertEqual(print_data(self.client.get(url)), signed)

    def test_protect_printed_references_until_explicit_unpublish(self):
        self.prepare()
        program = Program.objects.create(program_code='QA', program_title='Test program')
        break_period = BreakPeriod.objects.create(class_type=self.day, break_name='Pause',
                                                   start_time=time(10), end_time=time(11))
        path = self.section(program=program.pk)
        adviser = Teacher.objects.create(first_name='Other', last_name='Adviser')
        Curriculum.objects.update(adviser=adviser)
        self.publish(path, HTTP_IF_MATCH=self.version(path))
        signed = path+'print/?signed=1'
        original = print_data(self.client.get(signed))
        for resource, changes in [
            (f'teachers/{self.teacher.pk}', {'last_name': 'Changed'}),
            (f'teachers/{adviser.pk}', {'first_name': 'New'}),
            (f'rooms/{self.room.pk}', {'name': 'Moved'}),
            (f'programs/{program.pk}', {'program_title': 'New title'}),
            (f'class-types/{self.day.pk}', {'ends_at': '18:00'}),
            (f'break-periods/{break_period.pk}', {'start_time': '10:10'}),
            ('settings', {'school_address': 'New address'}),
            ('settings', {'campus_name': 'New campus'}),
        ]:
            with self.subTest(resource=resource):
                response = self.client.patch('/api/management/'+resource+'/', changes, format='json')
                self.assertEqual(response.status_code, 409, response.data)
                self.assertIn('Section A', response.data['detail'])
        base = '/api/management/break-periods/'
        self.assertEqual(self.client.delete(f'{base}{break_period.pk}/').status_code, 409)
        self.assertEqual(self.client.post(base, dict(class_type=self.day.pk, break_name='Rest',
                                                      start_time='14:00', end_time='14:15')).status_code, 409)
        # A different shift and non-printed names remain editable.
        night = ClassType.objects.create(name='Night', starts_at=time(16), ends_at=time(22))
        result = self.client.post(base, dict(class_type=night.pk, break_name='Evening',
                                             start_time='17:00', end_time='17:15'))
        self.assertEqual(result.status_code, 201, result.data)
        self.assertEqual(self.client.patch(f"{base}{result.data['id']}/", {'class_type': self.day.pk}).status_code, 409)
        self.assertEqual(self.client.patch(f'{base}{break_period.pk}/', {'break_name':'Tea'}).status_code, 200)
        public = self.client.get(path.replace('/management/', '/public/')).data
        self.assertIn('Pause', [row['break_name'] for row in public['breaks']])
        self.assertEqual(self.client.patch(f'/api/management/teachers/{self.teacher.pk}/',
                                           {'last_name': self.teacher.last_name}).status_code, 200)
        self.client.force_login(self.director)
        admin = self.client.post(f'/admin/core/teacher/{self.teacher.pk}/change/',
                                 dict(first_name='Demo', last_name='Renamed', is_active='on', _save='Save'))
        self.assertContains(admin, 'signed schedule')
        self.assertEqual(print_data(self.client.get(signed)), original)
        section = Curriculum.objects.get()
        self.assertEqual(self.client.post(self.actions, dict(action='unpublish', ids=[section.pk], **reviewed(self.client, section.pk)),
                                          format='json').status_code, 200)
        self.assertEqual(self.client.patch(f'/api/management/teachers/{self.teacher.pk}/',
                                           {'last_name': 'Renamed'}).status_code, 200)
        self.assertEqual(self.client.get(signed).status_code, 409)
        self.publish(path, HTTP_IF_MATCH=self.version(path))
        self.assertEqual(print_data(self.client.get(signed))['meetings'][0]['instructor'], 'Demo Renamed')

    def test_live_subject_codes_are_protected_only_for_legacy_prints(self):
        self.prepare()
        path = self.section()
        CurriculumSubject.objects.update(copied_subject_code='')
        self.publish(path, HTTP_IF_MATCH=self.version(path))
        subject_url = f'/api/management/subjects/{self.subject.pk}/'
        self.assertEqual(self.client.patch(subject_url, {'code': 'RENAME'}).status_code, 409)
        self.assertEqual(self.client.get(path+'print/?signed=1').status_code, 200)
        self.assertEqual(self.client.post(self.actions, dict(action='unpublish', ids=[Curriculum.objects.get().pk], **reviewed(self.client, Curriculum.objects.get().pk)),
                                          format='json').status_code, 200)
        CurriculumSubject.objects.update(copied_subject_code=self.subject.code)
        self.publish(path, HTTP_IF_MATCH=self.version(path))
        self.assertEqual(self.client.patch(subject_url, {'code': 'RENAME'}).status_code, 200)
        self.assertEqual(self.client.get(path+'print/?signed=1').status_code, 200)

    def test_signed_program_title_must_match_the_reviewed_title(self):
        self.prepare()
        program = Program.objects.create(program_code='BIT-CT', program_title='Computer Technology')
        path = self.section(program=program.pk, major='Computing', assignment='Hall & Studio')
        section = Curriculum.objects.get()
        self.assertEqual((section.major, section.assignment), ('Computing', 'Hall & Studio'))
        self.publish(path, HTTP_IF_MATCH=self.version(path))
        url = path+'print/?signed=1'
        data = print_data(self.client.get(url))
        self.assertEqual(data['programTitle'], program.program_title)
        self.assertEqual((data['major'], data['assignment']), (section.major, section.assignment))
        self.assertEqual(data['layoutVersion'], 2)
        prefix, image = data['assets']['bagong'].split(',')
        self.assertEqual(prefix, 'data:image/webp;base64')
        with Image.open(BytesIO(base64.b64decode(image))) as logo:
            self.assertEqual(logo.size, (1280, 1194))
            self.assertEqual(logo.convert('RGBA').getpixel((0, 0))[3], 0)
        for key in ('major', 'assignment'):
            Curriculum.objects.update(**{key: 'Edited'})
            self.assertEqual(self.client.get(url).status_code, 409)
            Curriculum.objects.update(**{key: getattr(section, key)})
        Program.objects.update(program_title='A different title')
        self.assertEqual(self.client.get(url).status_code, 409)

    def test_original_signed_reprint_keeps_only_the_previously_approved_details(self):
        from .print_assets import print_assets
        from .signature_images import digest
        from .views import _curriculum_print_data
        self.prepare()
        path = self.section()
        self.publish(path, HTTP_IF_MATCH=self.version(path))
        Curriculum.objects.update(major='Original <title>', assignment='Original duty')
        section = Curriculum.objects.get()
        old = _curriculum_print_data(section)
        del old['layoutVersion']
        old['assets'] = print_assets(original=True)
        previous = old.copy()
        del previous['major'], previous['assignment']
        SignatorySnapshot.objects.update(print_digest=digest(previous))
        url = path+'print/?signed=1'
        reprint = self.client.get(url)
        self.assertNotContains(reprint, 'Original duty')
        self.assertEqual(print_data(reprint)['assets'], old['assets'])
        self.assertNotIn('layoutVersion', print_data(reprint))
        del old['programTitle']
        SignatorySnapshot.objects.update(print_digest=digest(old))
        response = self.client.get(url)
        self.assertContains(response, 'Original &lt;title&gt;')
        self.assertContains(response, 'Original duty')
        self.assertNotIn('programTitle', print_data(response))
        for unsigned in (self.client.get(path+'print/'), APIClient().get(path.replace('/management/', '/public/')+'print/')):
            self.assertContains(unsigned, 'Original duty')
            self.assertContains(unsigned, 'Original &lt;title&gt;')
            self.assertNotContains(unsigned, 'Original <title>')
            self.assertEqual(print_data(unsigned)['layoutVersion'], 2)
            self.assertFalse(any('signature' in row for row in print_data(unsigned)['signatories'].values()))
        Curriculum.objects.update(student_count=50)
        self.assertEqual(self.client.get(url).status_code, 409)

    def test_section_override_requires_physical_signing_and_does_not_change_defaults(self):
        self.prepare()
        before = self.client.get(self.path).data
        path = self.section(approver_full_name='Section Only')
        data = self.client.get(path).data
        self.assertEqual(data['signature_images']['available'], ['checker', 'maker'])
        self.assertEqual(self.client.get(self.path).data, before)
        self.publish(path, 409, HTTP_IF_MATCH=self.version(path))
        self.publish(path, authorize=False)
        self.assertEqual(self.client.get(path+'print/?signed=1').status_code, 409)
        self.assertEqual(SignatorySnapshot.objects.filter(asset=None).count(), 3)
        self.assertEqual(print_data(self.client.get(path+'print/'))['signatories']['Approved']['name'], 'Section Only')

    def test_stale_upload_cannot_be_signed_and_bulk_publish_is_atomic(self):
        self.prepare()
        path = self.section()
        old = self.version(path)
        self.configure('checker', full_name='Another Person', position='Dean', image=sample(color='black'))
        self.publish(path, 412, HTTP_IF_MATCH=old)
        second = self.section('Section B', checker_full_name='Different Person')
        Meeting.objects.filter(curriculum_subject__curriculum__name='Section B').update(day='Thursday')
        digests = {str(self.client.get(p).data['id']): self.version(p).strip('"') for p in (path, second)}
        body = {'action':'publish', 'ids':list(map(int, digests)), 'digests':digests, 'authorize_signatures':True}
        self.assertEqual(self.client.post(self.actions, body, format='json').status_code, 409)
        self.assertFalse(SignatorySnapshot.objects.exists())
        self.assertFalse(Curriculum.objects.filter(status='Published').exists())
        self.assertFalse(DirectorActivity.objects.filter(action='Authorized signed copy').exists())

    def test_unpublish_and_republish_require_fresh_authorization(self):
        self.prepare()
        path = self.section()
        self.publish(path, HTTP_IF_MATCH=self.version(path))
        pk = Curriculum.objects.get().pk
        self.assertEqual(self.client.post(self.actions, dict(action='unpublish', ids=[pk], **reviewed(self.client, pk)), format='json').status_code, 200)
        self.assertEqual(self.client.get(path+'print/?signed=1').status_code, 409)
        self.publish(path, authorize=False)
        self.assertEqual(self.client.get(path+'print/?signed=1').status_code, 409)
