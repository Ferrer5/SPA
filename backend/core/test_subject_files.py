from io import BytesIO

from django.contrib.auth import get_user_model
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import TestCase
from openpyxl import load_workbook

from .test_support import ReviewedClient

from .models import SchedulingSettings, Subject


HEADERS = ('SUBCODE', 'SUBJECT CODE', 'DESCRIPTIVE TITLE', 'TOTAL UNITS', 'SUBJECT LAB',
           'LAB UNITS', 'SUBJECT LEC', 'LEC UNITS', 'LEC hours', 'LAB hours')
HEADER = ','.join(HEADERS) + '\n'
BASE = '/api/management/import/subjectcodes/'
SUBJECTS = '/api/management/subjects/'


class SubjectFileTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.director = get_user_model().objects.create_user('director', is_staff=True, is_superuser=True)

    def setUp(self):
        self.client = ReviewedClient()
        self.client.force_authenticate(self.director)

    def upload(self, source, step='preview', **options):
        if isinstance(source, str):
            file = SimpleUploadedFile('subjects.csv', source.encode('utf-8-sig'))
        else:
            file = SimpleUploadedFile('subjects.xlsx', source)
        return self.client.post(BASE + step + '/', {'mode': 'standard', **options, 'file': file}, format='multipart')

    def test_ten_columns_formula_template_uses_campus_settings_without_cached_values(self):
        SchedulingSettings.objects.update_or_create(pk=1, defaults={'lec_minutes_per_unit': 45, 'lab_minutes_per_unit': 150})
        response = self.client.get(BASE + 'template/')
        book = load_workbook(BytesIO(response.content))
        sheet = book.active
        self.assertEqual(tuple(cell.value for cell in sheet[1]), HEADERS)
        self.assertEqual(sheet.freeze_panes, 'C2')
        for column, expr in [('A', 'B2'), ('D', 'F2+H2'), ('E', 'B2&"LAB"'), ('G', 'B2&"LEC"'),
                             ('I', 'H2*45/60'), ('J', 'F2*150/60')]:
            self.assertEqual(sheet[column + '2'].value, f'=IF(B2="","",{expr})')
        sheet['B2'], sheet['C2'], sheet['F2'], sheet['H2'] = 'CC 111', 'Computing', 1, 2
        output = BytesIO()
        book.save(output)
        data = self.upload(output.getvalue()).data
        self.assertTrue(data['can_confirm'])
        self.assertEqual(data['row_count'], 1)
        row = data['rows'][0]
        self.assertEqual((row['total_units'], row['lec_hours'], row['lab_hours'], row['calculated_hours']),
                         (3, 1.5, 2.5, 4))
        self.assertEqual(self.upload(output.getvalue(), 'confirm', review=data['review']).status_code, 200)
        self.assertEqual(Subject.objects.get().subcode, 'CC 111')

    def test_independent_identifiers_and_literal_suffixes_survive_round_trip(self):
        content = (HEADER +
                   'PRIVATE-01,CC 112,Programming (Lec),2,CC 112LAB,0,CC 112LEC,2,2,0\n'
                   'PRIVATE-02,CC 112L,Programming (Lab),3,CC 112LLAB,3,CC 112LLEC,0,0,9\n'
                   'CC 214 L,CC 214 L,Algorithms (Lab),3,CC 214 LLAB,3,CC 214 LLEC,0,0,9\n'
                   'CompTech 111,CompTech 111,Electronics,7,CompTech 111LAB,4,CompTech 111LEC,3,3,12\n')
        preview = self.upload(content)
        self.assertNotContains(preview, 'PRIVATE-')
        self.assertFalse(Subject.objects.exists())
        self.assertTrue(preview.data['can_confirm'])
        rows = preview.data['rows']
        self.assertEqual([r['calculated_hours'] for r in rows], [2, 9, 9, 15])
        self.assertEqual([r['lab_code'] for r in rows], ['CC 112LAB', 'CC 112LLAB', 'CC 214 LLAB', 'CompTech 111LAB'])
        saved = self.upload(content, 'confirm', review=preview.data['review'])
        self.assertEqual(saved.data['imported_count'], 4)
        self.assertNotContains(self.client.get(SUBJECTS), 'PRIVATE-')
        response = self.client.post('/api/management/actions/subjects/', {
            'action': 'export', 'ids': list(Subject.objects.values_list('pk', flat=True))}, format='json')
        exported = list(load_workbook(BytesIO(response.content)).active.values)
        self.assertEqual(exported[0], (*HEADERS, 'STATUS'))
        self.assertEqual(exported[2], ('PRIVATE-02', 'CC 112L', 'Programming (Lab)', 3, 'CC 112LLAB', 3,
                                       'CC 112LLEC', 0, 0, 9, 'Active'))
        Subject.objects.all().delete()
        second = self.upload(response.content).data
        self.assertTrue(second['can_confirm'])
        self.assertEqual(second['rows'], rows)
        self.assertEqual(self.upload(response.content, 'confirm', review=second['review']).status_code, 200)
        self.assertEqual(Subject.objects.get(code='CC 112L').subcode, 'PRIVATE-02')

    def test_manual_create_and_rename_only_mirror_matching_identifiers(self):
        payload = {'code': 'AP 1', 'title': 'Multimedia', 'lab_units': 1, 'lec_units': 2}
        response = self.client.post(SUBJECTS, payload, format='json')
        self.assertEqual(response.status_code, 201)
        self.assertEqual(response.data['hours_per_week'], 5)
        self.assertNotIn('subcode', response.data)
        pk = response.data['id']
        self.assertEqual(Subject.objects.get(pk=pk).subcode, 'AP 1')
        duplicate = self.client.post(SUBJECTS, {**payload, 'code': 'ap 1'}, format='json')
        self.assertEqual(duplicate.status_code, 400)
        self.client.patch(f'{SUBJECTS}{pk}/', {'code': 'AP 2'}, format='json')
        self.assertEqual(Subject.objects.get(pk=pk).subcode, 'AP 2')
        Subject.objects.filter(pk=pk).update(subcode='FILE-01')
        self.client.patch(f'{SUBJECTS}{pk}/', {'code': 'AP 3'}, format='json')
        self.assertEqual(Subject.objects.get(pk=pk).subcode, 'FILE-01')

    def test_warnings_and_changed_inputs_require_new_preview(self):
        content = HEADER + 'SRC,CC 111,Computing,4,wrong,1,CC 111LEC,2,2,5\n'
        preview = self.upload(content).data
        self.assertTrue(preview['can_confirm'])
        self.assertEqual(preview['rows'][0]['lab_hours'], 3)
        self.assertIn('LAB hours will be recalculated as 3.', ' '.join(preview['warnings']))
        self.assertEqual(self.upload(content, 'confirm').status_code, 409)
        changed = self.upload(content.replace('SRC', 'SRC2'), 'confirm', review=preview['review'])
        self.assertEqual(changed.status_code, 409)
        SchedulingSettings.objects.update_or_create(pk=1, defaults={'lab_minutes_per_unit': 120})
        self.assertEqual(self.upload(content, 'confirm', review=preview['review']).status_code, 409)
        self.assertFalse(Subject.objects.exists())

    def test_wrong_order_requires_mapping_and_invalid_rows_cannot_partially_save(self):
        content = HEADER + 'A,A,First,,,1,,2,,\n'
        wrong = content.replace('SUBCODE,SUBJECT CODE', 'SUBJECT CODE,SUBCODE')
        self.assertFalse(self.upload(wrong).data['can_confirm'])
        self.assertTrue(self.upload(wrong, mode='custom').data['can_confirm'])
        mixed = content + 'B,a,Duplicate,,,0,,3,,\nC,C,Fraction,,,1.5,,0,,\nD,D,Missing,,,,,1,,\n'
        preview = self.upload(mixed).data
        self.assertFalse(preview['can_confirm'])
        self.assertTrue(preview['rows'][1]['duplicate_in_file'])
        self.assertEqual(len(preview['errors']), 3)
        self.assertEqual(self.upload(mixed, 'confirm', review=preview['review']).status_code, 400)
        self.assertFalse(Subject.objects.exists())

    def test_duplicate_added_after_preview_blocks_the_entire_upload(self):
        content = HEADER + 'A,A,First,,,1,,2,,\nB,B,Second,,,0,,3,,\n'
        review = self.upload(content).data['review']
        Subject.objects.create(code='b', title='Prior entry', is_active=False)
        self.assertEqual(self.upload(content, 'confirm', review=review).status_code, 400)
        self.assertFalse(Subject.objects.filter(code='A').exists())

    def test_formula_only_rows_are_reported_even_without_cached_results(self):
        from openpyxl import Workbook
        book = Workbook()
        sheet = book.active
        sheet.append(HEADERS)
        sheet.append([None, 'CC111', 'Lecture', None, None, 0, None, 2])
        sheet.append([None, '=B2&"L"', '=C2&" lab"', None, None, '=1', None, '=0'])
        data = BytesIO()
        book.save(data)
        preview = self.upload(data.getvalue()).data
        self.assertFalse(preview['can_confirm'])
        self.assertEqual(preview['row_count'], 2)
        self.assertIn('Row 3: B3 has no calculated value', ' '.join(preview['errors']))
        self.assertEqual(self.upload(data.getvalue(), 'confirm', review=preview['review']).status_code, 400)
        self.assertFalse(Subject.objects.exists())

    def test_export_and_reimport_preserve_active_and_inactive_rows(self):
        records = [Subject.objects.create(code=code, title=code, lec_units=1, is_active=active)
                   for code, active in [('CC111', True), ('CC111L', False)]]
        response = self.client.post('/api/management/actions/subjects/', {
            'action':'export', 'ids':[r.pk for r in records]}, format='json')
        Subject.objects.all().delete()
        preview = self.upload(response.content).data
        self.assertTrue(preview['standard'])
        self.assertEqual([r['is_active'] for r in preview['rows']], [True, False])
        self.assertEqual(self.upload(response.content, 'confirm', review=preview['review']).status_code, 200)
        self.assertFalse(Subject.objects.get(code='CC111L').is_active)
        bad = self.upload(HEADER.rstrip() + ',STATUS\nA,A,Course,,,0,,2,,,maybe\n').data
        self.assertFalse(bad['can_confirm'])
        self.assertIn('STATUS must be Active or Inactive', ' '.join(bad['errors']))
