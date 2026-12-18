from django.contrib.auth import get_user_model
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

    def test_management_route_requires_login(self):
        response = self.client.get('/api/management/status/')
        self.assertEqual(response.status_code, 403)

    def test_school_year_creates_two_semesters(self):
        self.client.force_authenticate(self.director)
        response = self.client.post('/api/management/school-years/', {'name': '2026-2027'})
        self.assertEqual(response.status_code, 201)
        school_year = SchoolYear.objects.get(name='2026-2027')
        self.assertEqual(Semester.objects.filter(school_year=school_year).count(), 2)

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
