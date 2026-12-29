"""Only CR-T15. Use a migrated isolated spa_test and a current frontend build."""
import json
import re
from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.db import connection
from django.test import TestCase
from rest_framework.test import APIClient

from .models import (
    ClassType, Curriculum, CurriculumSubject, Meeting, Room, SchoolYear, Semester,
    SharedSessionAuthorization, SharedTeachingSession, Subject, Teacher,
)
from .serializers import CurriculumSubjectSerializer
from .stage_c_browser import MeetingEditorFixture
from .views import _authorized_shared_overlap


class SharedBrowser(MeetingEditorFixture):
    def test_cr_t15_director_workflow(self):
        subject = self.fixture(Subject, code='ART15', title='Studio practice', lec_units=5)
        items = []
        for name in ('Studio A', 'Studio B'):
            section = self.fixture(Curriculum, semester=self.curriculum.semester,
                                   class_type=self.curriculum.class_type, adviser=self.other, name=name, student_count=20)
            items.append(self.fixture(CurriculumSubject, curriculum=section, subject=subject, copied_lec_hours=5,
                                      copied_lec_units=5, copied_subject_code=subject.code, copied_subject_title=subject.title))
        self.fixture(Meeting, curriculum_subject=items[1], instructor=self.meeting.instructor, room=self.meeting.room,
                     component='LEC', day='Monday', start_time='07:00', end_time='11:30')
        director = get_user_model().objects.get(username='stage-c-director')
        events = SharedSessionAuthorization.objects.filter(director=director)
        self.addCleanup(events.delete)
        # Remove newly created test groups first if a browser assertion fails midway.
        def cleanup():
            groups = list(SharedTeachingSession.objects.filter(participants__curriculum_subject__in=items).distinct())
            for group in groups:
                group.meetings.all().delete()
                group.delete()
        self.addCleanup(cleanup)
        self.browser('15')
        self.assertEqual(list(events.order_by('pk').values_list('action', flat=True)),
                         ['convert', 'edit', 'delete', 'create', 'delete'])


class SharedAPI(TestCase):
    url = '/api/management/shared-sessions/'

    def setUp(self):
        self.assertEqual(connection.settings_dict['NAME'], 'spa_test')
        self.client = APIClient()
        self.director = get_user_model().objects.create_superuser(username='cr15')
        self.client.force_authenticate(self.director)
        self.teacher = Teacher.objects.create(first_name='Test', last_name='Instructor')
        self.other = Teacher.objects.create(first_name='Other', last_name='Teacher')
        self.rooms = [Room.objects.create(name='Studio ' + letter) for letter in 'ABC']
        self.term = Semester.objects.create(school_year=SchoolYear.objects.create(name='2026-2027'), term='1')
        day = ClassType.objects.create(name='Day', starts_at='07:00', ends_at='19:00')
        subject = Subject.objects.create(code='ART15', title='Studio practice', lec_units=5)
        self.items = []
        for letter in 'ABCD':
            section = Curriculum.objects.create(name='Section ' + letter, class_type=day, semester=self.term,
                                                student_count=20, adviser=self.teacher,
                                                maker_full_name='Maker', maker_position='Director',
                                                checker_full_name='Checker', checker_position='Dean',
                                                approver_full_name='Approver', approver_position='Director')
            self.items.append(CurriculumSubject.objects.create(
                curriculum=section, subject=subject, lec_instructor=self.teacher, copied_subject_code=subject.code,
                copied_subject_title=subject.title, copied_lec_hours=5, copied_lec_units=5))
        self.data = dict(session_type='rotating', instructor=self.teacher.pk, day='Monday', start_time='07:00',
                         duration_minutes=270, component='LEC',
                         participants=[dict(curriculum_subject=i.pk, room=r.pk)
                                       for i, r in zip(self.items, self.rooms)])

    def preview(self, data, expected=200):
        response = self.client.post(self.url + 'preview/', data, format='json')
        self.assertEqual(response.status_code, expected, response.data)
        return response.data.get('confirmation')

    def confirm(self, token, session=None, delete=False, status=200):
        url = self.url + (f'{session}/' if session else '')
        method = self.client.delete if delete else self.client.patch if session else self.client.post
        response = method(url, {'confirmation': token}, format='json')
        self.assertEqual(response.status_code, status, response.data)
        return response.data

    def test_private_preview_and_conditional_publication(self):
        self.confirm(self.preview(dict(self.data, duration_minutes=300)), status=201)
        section = self.items[0].curriculum
        url = f'/api/management/curricula/{section.pk}/'
        preview = url + 'print/?preview=1'
        self.assertIn(APIClient().get(preview).status_code, [401, 403])
        self.assertEqual(APIClient().get(f'/api/public/curricula/{section.pk}/print/').status_code, 404)
        self.assertEqual(self.client.get(url + 'print/')['X-Frame-Options'], 'DENY')
        digest = self.client.get(url).json()['schedule_digest']
        response = self.client.get(preview)
        self.assertEqual(response['X-Frame-Options'], 'SAMEORIGIN')
        self.assertEqual(response['Content-Security-Policy'], "frame-ancestors 'self'")
        self.assertIn('no-store', response['Cache-Control'])
        self.assertContains(response, f'data-schedule="{digest}"')
        self.assertContains(response, 'renderSectionPrint(printData)')
        section.student_count += 1
        section.save()
        publish = url + 'publish/'
        self.assertEqual(self.client.post(publish, HTTP_IF_MATCH=f'"{digest}"').status_code, 412)
        section.refresh_from_db()
        self.assertEqual(section.status, 'Draft')
        fresh = self.client.get(url).json()['schedule_digest']
        self.assertEqual(self.client.post(publish, HTTP_IF_MATCH=f'"{fresh}"').status_code, 200)
        self.assertEqual(self.client.post(publish, HTTP_IF_MATCH=f'"{fresh}"').status_code, 412)
        SharedTeachingSession.objects.update(authorization_status='Invalid')
        self.assertEqual(self.client.post(publish).status_code, 400)

    def test_review_and_confirmation_are_read_only(self):
        preview = self.client.post(self.url + 'preview/', self.data, format='json').json()
        self.assertEqual(preview['review']['after'][0]['title'], 'Studio practice')
        self.assertFalse(SharedSessionAuthorization.objects.exists())
        self.assertFalse(Meeting.objects.exists())
        data = dict(self.data, duration_minutes=300)
        sid = self.confirm(self.preview(data), status=201)['id']
        section = self.items[0].curriculum
        path = f'/api/management/curricula/{section.pk}/'
        for status in ['Draft', 'Published']:
            section.status = status
            section.save()
            before = list(Meeting.objects.order_by('pk').values())
            detail = self.client.get(path).json()
            self.assertTrue(detail['schedule_ready'])
            self.assertEqual(detail['school_year_name'], '2026-2027')
            self.assertEqual(detail['class_type_name'], 'Day')
            self.assertEqual(detail['status'], status)
            row = detail['curriculum_subjects'][0]['meetings'][0]
            self.assertEqual(row['shared_session'], sid)
            self.assertEqual([p['section'] for p in row['shared_participants']],
                             ['Section A', 'Section B', 'Section C'])
            self.assertEqual(detail, self.client.get(path).json())
            self.assertEqual(before, list(Meeting.objects.order_by('pk').values()))
            self.assertEqual(SharedSessionAuthorization.objects.count(), 1)
            section.refresh_from_db()
            self.assertEqual(section.status, status)
        SharedTeachingSession.objects.filter(pk=sid).update(authorization_status='Invalid')
        stale = self.client.get(path).json()
        self.assertFalse(stale['schedule_ready'])
        self.assertIn('authorization', stale['curriculum_subjects'][0]['schedule_error'])

    def test_shared_subject_sync(self):
        self.confirm(self.preview(self.data), status=201)
        item = self.items[0]
        url = f'/api/management/curricula/{item.curriculum_id}/subjects/sync/'
        extra = Subject.objects.create(code='New', title='New', lec_units=1)
        data = {'assignments': [[item.pk, item.subject_id]], 'subject_ids': [extra.pk]}
        before = list(Meeting.objects.values())
        response = self.client.put(url, data, format='json')
        self.assertEqual(response.status_code, 409)
        self.assertIn('shared session', response.data['detail'])
        data['subject_ids'].append(item.subject_id)
        self.assertEqual(self.client.put(url, data, format='json').status_code, 200)
        self.assertEqual(list(Meeting.objects.values()), before)

    def test_shared_details_change(self):
        self.confirm(self.preview(self.data), status=201)
        path = f'/api/management/curricula/{self.items[0].curriculum_id}/'
        night = ClassType.objects.create(name='Night', starts_at='18:00', ends_at='22:00')
        before = list(Meeting.objects.values())
        response = self.client.patch(path, {'class_type': night.pk}, format='json')
        self.assertEqual(response.status_code, 400, response.data)
        self.assertIn('class_type', response.data)
        self.assertEqual(self.client.patch(path, {'name': 'Renamed'}, format='json').status_code, 200)
        self.assertEqual(list(Meeting.objects.values()), before)

    def test_availability_excludes_authorized_partners_only(self):
        self.confirm(self.preview(self.data), status=201)
        item = self.items[0]
        meeting = item.meetings.get()
        url = f'/api/management/curriculum-subjects/{item.pk}/availability/'
        params = {'instructor': self.teacher.pk, 'editing': meeting.pk}
        self.assertEqual(self.client.get(url, params).json()['bookings'], [])
        group = meeting.shared_session
        group.authorization_status = 'Invalid'
        group.save()
        rows = self.client.get(url, params).json()['bookings']
        self.assertEqual(len(rows), 2)
        self.assertNotIn(meeting.pk, [row['id'] for row in rows])

    def test_shared_folder_readiness(self):
        path = f'/api/management/semesters/{self.term.pk}/curricula/'
        # One batched break lookup in each view, plus signature state on detail.
        for session_type in ['rotating', 'combined']:
            data = dict(self.data, session_type=session_type, duration_minutes=300)
            if session_type == 'combined':
                data['room'] = self.rooms[0].pk
                data['participants'] = [{'curriculum_subject': i.pk} for i in self.items[:3]]
            session = self.confirm(self.preview(data), status=201)
            with self.assertNumQueries(6):
                rows = self.client.get(path).json()
            self.assertCountEqual([(r['schedule_state'], r['scheduled_subject_count']) for r in rows],
                                  [('complete', 1)] * 3 + [('empty', 0)])
            with self.assertNumQueries(6):
                year = self.client.get('/api/management/school-years/').json()[0]
            self.assertEqual(year['needs_schedule_count'], 1)
            detail_url = f'/api/management/curricula/{self.items[0].curriculum_id}/'
            with self.assertNumQueries(7):
                detail = self.client.get(detail_url).json()
            self.assertTrue(detail['schedule_ready'])
            meeting = detail['curriculum_subjects'][0]['meetings'][0]
            self.assertEqual(meeting['shared_session'], session['id'])
            self.assertEqual(meeting['session_type'], session_type)
            group = SharedTeachingSession.objects.get(pk=session['id'])
            group.authorization_status = 'Invalid'
            group.save()
            self.assertCountEqual([r['schedule_state'] for r in self.client.get(path).json()],
                                  ['partial'] * 3 + ['empty'])
            group.authorization_status = 'Authorized'
            group.save()
            self.confirm(self.preview({'session_id': group.pk, 'delete': True}), group.pk, delete=True, status=204)

    def test_shared_query_counts_stay_flat_at_one_hundred_sections(self):
        section = self.items[0].curriculum
        Curriculum.objects.bulk_create([
            Curriculum(name=f'Additional {index}', semester=self.term, adviser=self.teacher,
                       class_type=section.class_type, student_count=20) for index in range(96)
        ])
        self.confirm(self.preview(dict(self.data, duration_minutes=300)), status=201)
        with self.assertNumQueries(6):
            rows = self.client.get(f'/api/management/semesters/{self.term.pk}/curricula/').json()
        self.assertEqual(len(rows), 100)
        with self.assertNumQueries(6):
            year = self.client.get('/api/management/school-years/').json()[0]
        self.assertEqual(year['needs_schedule_count'], 97)
        with self.assertNumQueries(7):
            self.assertTrue(self.client.get(f'/api/management/curricula/{section.pk}/').data['schedule_ready'])

    def test_minimum_individual_and_conversion(self):
        url = f'/api/management/curriculum-subjects/{self.items[0].pk}/meetings/'
        data = dict(instructor=self.teacher.pk, room=self.rooms[0].pk, component='LEC',
                    day='Monday', start_time='07:40')
        for change in ({'duration_minutes': 29}, {'length_hours': 0.25}):
            result = self.client.post(url, dict(data, **change))
            self.assertEqual(result.status_code, 400)
            self.assertIn('30 minutes', result.data['detail'])
        self.assertEqual(self.client.post(url, dict(data, duration_minutes=30)).status_code, 201)
        source = Meeting.objects.get()
        detail = f'/api/management/meetings/{source.pk}/'
        self.assertEqual(self.client.patch(detail, {'duration_minutes': 29}).status_code, 400)
        source.refresh_from_db()
        self.assertEqual(str(source.end_time), '08:10:00')
        for length in (31, 30):
            self.assertEqual(self.client.patch(detail, {'duration_minutes': length}).status_code, 200)
        self.data['participants'][0]['meeting'] = source.pk
        request = dict(self.data, start_time='07:40', duration_minutes=30)
        self.preview(dict(request, duration_minutes=29), 400)
        self.assertFalse(SharedTeachingSession.objects.exists())
        sid = self.confirm(self.preview(request), status=201)['id']
        source.refresh_from_db()
        self.assertEqual(source.shared_session_id, sid)

    def test_minimum_shared_create_and_edit(self):
        for kind, day in [('combined', 'Monday'), ('rotating', 'Tuesday')]:
            request = dict(self.data, session_type=kind, day=day, start_time='07:40', duration_minutes=30)
            if kind == 'combined':
                request.update(room=self.rooms[0].pk, participants=[
                    dict(p, room=self.rooms[0].pk) for p in self.data['participants']])
            self.preview(dict(request, duration_minutes=29), 400)
            sid = self.confirm(self.preview(request), status=201)['id']
            change = dict(request, session_id=sid)
            self.preview(dict(change, duration_minutes=29), 400)
            self.assertEqual(Meeting.objects.filter(shared_session_id=sid, end_time='08:10').count(), 3)
            self.confirm(self.preview(dict(change, start_time='07:41')), sid)
            self.assertEqual(Meeting.objects.filter(shared_session_id=sid, end_time='08:11').count(), 3)

    def test_cr_t15_rotation_workload_and_print(self):
        sid = self.confirm(self.preview(self.data), status=201)['id']
        meetings = list(Meeting.objects.order_by('pk'))
        self.assertEqual(len(meetings), 3)
        self.assertTrue(_authorized_shared_overlap(*meetings[:2]))
        self.items[3].lec_instructor = self.other
        self.items[3].save(update_fields=['lec_instructor'])
        for meeting, item, room in zip(meetings, self.items, self.rooms):
            self.assertEqual(meeting.room_id, room.pk)
            self.assertEqual(CurriculumSubjectSerializer(item).data['lec_remaining'], .5)
            for verb in ('patch', 'delete'):
                response = getattr(self.client, verb)(f'/api/management/meetings/{meeting.pk}/', {}, format='json')
                self.assertEqual(response.status_code, 409)
            clash = dict(instructor=self.other.pk, room=room.pk, component='LEC', day='Monday',
                         start_time='11:29', duration_minutes=30)
            response = self.client.post(f'/api/management/curriculum-subjects/{self.items[3].pk}/meetings/', clash)
            self.assertEqual(response.status_code, 400)
            self.assertIn('Room conflict', response.data['detail'])
        public = APIClient()
        base = f'/api/public/teachers/{self.teacher.pk}/'
        query = f'?semester={self.term.pk}'
        for item, room in zip(self.items, self.rooms):
            Meeting.objects.create(curriculum_subject=item, room=room, instructor=self.teacher, component='LEC',
                                   day=['Tuesday', 'Wednesday', 'Thursday'][self.rooms.index(room)],
                                   start_time='07:00', end_time='07:30')
            publish = self.client.post(f'/api/management/curricula/{item.curriculum_id}/publish/')
            self.assertEqual(publish.status_code, 200, publish.data)
            html = public.get(f'/api/public/curricula/{item.curriculum_id}/print/' + query).content.decode()
            dto = json.loads(re.search(r'<script id="spa-print-data" type="application/json">(.*?)</script>', html)[1])
            slot = next(row for row in dto['meetings'] if row['day'] == 'Monday')
            self.assertEqual((slot['room'], slot['start'], slot['end']), (room.name, '07:00', '11:30'))
            if item == self.items[0]:
                self.assertNotIn('Section B', public.get(base + 'print/' + query).content.decode())
        schedule = public.get(base + 'schedule/' + query).data
        # Count the 270-minute rotation once, plus three 30-minute meetings.
        self.assertEqual(schedule['workload_minutes'], 360)
        self.assertEqual(len(schedule['meetings']), 4)
        html = public.get(base + 'print/' + query).content.decode()
        self.assertEqual(html.count('Rotating Instructor'), 1)
        for label in ('Section A', 'Section B', 'Section C', 'Studio A', 'Studio B', 'Studio C', '07:00', '11:30'):
            self.assertIn(label, html)
        combined = dict(self.data, session_id=sid, session_type='combined', room=self.rooms[0].pk,
                        participants=[{'curriculum_subject': i.pk} for i in self.items[:3]])
        ids = [item.curriculum_id for item in self.items[:3]]

        def unpublish():
            for pk in ids:
                result = self.client.post('/api/management/actions/curricula/',
                                          dict(action='unpublish', ids=[pk]), format='json')
                self.assertEqual(result.status_code, 200, result.data)

        self.preview(combined, 409)
        unpublish()
        self.confirm(self.preview(combined), sid)
        for pk in ids:
            self.assertEqual(self.client.post(f'/api/management/curricula/{pk}/publish/').status_code, 200)
        self.assertEqual(public.get(base + 'schedule/' + query).data['workload_minutes'], 360)
        self.assertContains(public.get(base + 'print/' + query), 'Combined Class', count=1)
        unpublish()
        token = self.preview(dict(self.data, session_id=sid, participants=self.data['participants'][:1]))
        self.confirm(token, sid)
        self.assertFalse(SharedTeachingSession.objects.exists())
        self.assertIsNone(Meeting.objects.get(pk=meetings[0].pk).shared_session_id)
        for pk, expected in zip(ids, [200, 400, 400]):
            self.assertEqual(self.client.post(f'/api/management/curricula/{pk}/publish/').status_code, expected)
        self.assertEqual(Curriculum.objects.filter(status='Published').count(), 1)
        self.assertEqual(SharedSessionAuthorization.objects.filter(session_id=sid).count(), 3)

    def test_recheck_published_participants_including_removed_section(self):
        token = self.preview(self.data)
        section = self.items[2].curriculum
        section.status = 'Published'
        section.save(update_fields=['status'])
        self.confirm(token, status=409)
        self.preview(self.data, 409)
        self.assertFalse(Meeting.objects.exists())
        section.status = 'Draft'
        section.save(update_fields=['status'])
        sid = self.confirm(token, status=201)['id']
        shrink = dict(self.data, session_id=sid, participants=self.data['participants'][:2])
        remove = dict(session_id=sid, delete=True)
        edit_token, delete_token = self.preview(shrink), self.preview(remove)
        section.status = 'Published'
        section.save(update_fields=['status'])
        self.preview(shrink, 409)
        self.preview(remove, 409)
        self.confirm(edit_token, sid, status=409)
        self.confirm(delete_token, sid, delete=True, status=409)
        self.assertEqual(Meeting.objects.filter(shared_session_id=sid).count(), 3)
        self.assertEqual(SharedSessionAuthorization.objects.count(), 1)

    def test_cr_t15_specific_confirmation_and_atomicity(self):
        self.assertEqual(APIClient().post(self.url + 'preview/', self.data, format='json').status_code, 403)
        self.assertEqual(self.client.post(self.url, self.data, format='json').status_code, 400)
        for change in [dict(start_time='08:00'), dict(start_time='06:30'), dict(duration_minutes=301),
                       dict(component='LAB'), dict(participants=self.data['participants'] * 2),
                       dict(session_type='combined', room=self.rooms[0].pk),
                       dict(participants=[dict(p, room=self.rooms[0].pk) for p in self.data['participants']])]:
            self.preview(dict(self.data, **change), 400)
        token = self.preview(self.data)
        self.confirm(token + 'x', status=400)
        self.assertFalse(Meeting.objects.exists())
        clash = Meeting.objects.create(curriculum_subject=self.items[3], room=self.rooms[2],
                                       instructor=self.other, component='LEC', day='Monday',
                                       start_time='11:29', end_time='12:00')
        self.confirm(token, status=400)
        self.assertEqual(Meeting.objects.count(), 1)
        clash.delete()
        with patch('core.views.SharedSessionAuthorization.objects.create', side_effect=RuntimeError):
            with self.assertRaises(RuntimeError):
                self.confirm(token, status=201)
        self.assertFalse(SharedTeachingSession.objects.exists())
        self.assertFalse(Meeting.objects.exists())
        self.assertFalse(SharedSessionAuthorization.objects.exists())
        sid = self.confirm(token, status=201)['id']
        self.confirm(token, status=400)
        stale = self.preview(dict(session_id=sid, delete=True))
        self.confirm(self.preview(dict(self.data, session_id=sid, day='Sunday')), sid)
        self.confirm(stale, sid, delete=True, status=400)
        self.assertEqual(Meeting.objects.filter(day='Sunday').count(), 3)

    def test_cr_t15_conversion_boundaries(self):
        source = Meeting.objects.create(curriculum_subject=self.items[0], room=self.rooms[0],
                                        instructor=self.teacher, component='LEC', day='Monday',
                                        start_time='07:00', end_time='11:30')
        self.data['participants'][0]['meeting'] = source.pk
        self.preview(dict(self.data, duration_minutes=269), 400)
        self.preview(dict(self.data, instructor=self.other.pk), 400)
        self.preview(dict(self.data, component='LAB'), 400)
        self.preview(dict(self.data, start_time='07:01'), 400)
        term = Semester.objects.create(school_year=self.term.school_year, term='2')
        Curriculum.objects.filter(pk=self.items[2].curriculum_id).update(semester=term)
        self.preview(self.data, 400)
        Curriculum.objects.filter(pk=self.items[2].curriculum_id).update(semester=self.term)
        token = self.preview(self.data)
        self.assertIsNone(Meeting.objects.get(pk=source.pk).shared_session_id)
        sid = self.confirm(token, status=201)['id']
        source.refresh_from_db()
        self.assertEqual(source.shared_session_id, sid)
        event = SharedSessionAuthorization.objects.get()
        self.assertEqual(event.director_id, self.director.pk)
        self.assertIsNotNone(event.authorized_at)
        self.assertEqual(event.details['before'][0]['meeting'], source.pk)

    def test_cr_t15_move_into_exact_booking(self):
        stationary = Meeting.objects.create(curriculum_subject=self.items[0], room=self.rooms[0],
                                            instructor=self.teacher, component='LEC', day='Monday',
                                            start_time='07:00', end_time='11:30')
        moving = Meeting.objects.create(curriculum_subject=self.items[1], room=self.rooms[1],
                                       instructor=self.teacher, component='LEC', day='Tuesday',
                                       start_time='08:00', end_time='09:00')
        rows = self.data['participants'][:2]
        rows[0]['meeting'] = stationary.pk
        rows[1]['editing'] = moving.pk
        proposal = dict(self.data, participants=rows)
        token = self.preview(proposal)
        moving.day = 'Wednesday'
        moving.save()
        self.confirm(token, status=400)
        sid = self.confirm(self.preview(proposal), status=201)['id']
        moving.refresh_from_db()
        self.assertEqual((moving.shared_session_id, moving.day, str(moving.end_time)), (sid, 'Monday', '11:30:00'))
        self.assertEqual(Meeting.objects.count(), 2)
