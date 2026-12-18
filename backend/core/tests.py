from django.contrib.auth import get_user_model
from django.core.cache import cache
from django.test import TestCase
from rest_framework.test import APIClient

from .models import ClassType, Curriculum, SchoolYear, Semester, Teacher


class P1FoundationTests(TestCase):
    def setUp(self):
        self.client = APIClient()
        self.director = get_user_model().objects.create_user(
            username='director',
            password='test-director-password',
            is_staff=True,
            is_superuser=True,
        )

    def test_login_logout_and_management_status(self):
        response = self.client.post('/api/management/auth/login/', {
            'username': 'director',
            'password': 'test-director-password',
        })
        self.assertEqual(response.status_code, 200)
        response = self.client.get('/api/management/status/')
        self.assertEqual(response.status_code, 200)
        response = self.client.post('/api/management/auth/logout/')
        self.assertEqual(response.status_code, 200)

    def test_login_requires_csrf_token(self):
        csrf_client = APIClient(enforce_csrf_checks=True)
        response = csrf_client.post('/api/management/auth/login/', {
            'username': 'director',
            'password': 'test-director-password',
        }, format='json')
        self.assertEqual(response.status_code, 403)

    def test_management_route_requires_login(self):
        response = self.client.get('/api/management/status/')
        self.assertEqual(response.status_code, 403)

    def test_school_year_creates_two_semesters(self):
        self.client.force_authenticate(self.director)
        response = self.client.post('/api/management/school-years/', {'name': '2026-2027'})
        self.assertEqual(response.status_code, 201)
        school_year = SchoolYear.objects.get(name='2026-2027')
        self.assertEqual(Semester.objects.filter(school_year=school_year).count(), 2)

    def test_school_year_format_and_consecutive_years(self):
        self.client.force_authenticate(self.director)
        bad_format = self.client.post('/api/management/school-years/', {'name': '2026/2027'})
        self.assertEqual(bad_format.status_code, 400)
        bad_sequence = self.client.post('/api/management/school-years/', {'name': '2026-2029'})
        self.assertEqual(bad_sequence.status_code, 400)

    def test_duplicate_school_year_is_rejected(self):
        self.client.force_authenticate(self.director)
        first = self.client.post('/api/management/school-years/', {'name': '2026-2027'})
        second = self.client.post('/api/management/school-years/', {'name': '2026-2027'})
        self.assertEqual(first.status_code, 201)
        self.assertEqual(second.status_code, 400)

    def test_login_rate_limit(self):
        cache.clear()
        for _attempt in range(5):
            response = self.client.post('/api/management/auth/login/', {
                'username': 'director',
                'password': 'wrong-password',
            })
        self.assertEqual(response.status_code, 400)
        blocked = self.client.post('/api/management/auth/login/', {
            'username': 'director',
            'password': 'wrong-password',
        })
        self.assertEqual(blocked.status_code, 429)

    def test_non_director_management_user_is_denied(self):
        regular = get_user_model().objects.create_user(
            username='regular',
            password='regular-password',
            is_staff=False,
            is_superuser=False,
        )
        self.client.force_authenticate(regular)
        response = self.client.get('/api/management/status/')
        self.assertEqual(response.status_code, 403)

    def test_public_routes_expose_only_published_curricula(self):
        year = SchoolYear.objects.create(name='2026-2027')
        semester = Semester.objects.create(school_year=year, term='1')
        day = ClassType.objects.create(name='Day', starts_at='07:00', ends_at='19:00')
        adviser = Teacher.objects.create(first_name='Test', last_name='Adviser')
        published = Curriculum.objects.create(
            semester=semester,
            class_type=day,
            adviser=adviser,
            name='Published Curriculum',
            student_count=30,
            status='Published',
        )
        Curriculum.objects.create(
            semester=semester,
            class_type=day,
            adviser=adviser,
            name='Draft Curriculum',
            student_count=30,
            status='Draft',
        )
        response = APIClient().get('/api/public/curricula/')
        self.assertEqual(response.status_code, 200)
        self.assertEqual([item['id'] for item in response.data], [published.id])
