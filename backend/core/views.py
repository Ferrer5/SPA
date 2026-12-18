from django.contrib.auth import authenticate, login, logout
from django.core.cache import cache
from django.middleware.csrf import get_token
from django.views.decorators.csrf import ensure_csrf_cookie, csrf_protect
from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import AllowAny, BasePermission
from rest_framework.response import Response
import re

from .models import Curriculum, SchoolYear, Semester, Teacher
from .serializers import (
    PublicCurriculumSerializer,
    SchoolYearSerializer,
    SemesterSerializer,
    TeacherSerializer,
)


class IsCampusDirector(BasePermission):
    def has_permission(self, request, view):
        user = request.user
        return bool(
            user
            and user.is_authenticated
            and user.is_active
            and user.is_staff
            and user.is_superuser
        )


@api_view(['GET'])
@permission_classes([AllowAny])
@ensure_csrf_cookie
def csrf_view(request):
    get_token(request)
    return Response({'detail': 'CSRF cookie set.'})


@api_view(['POST'])
@permission_classes([AllowAny])
@csrf_protect
def login_view(request):
    username = request.data.get('username', '')
    password = request.data.get('password', '')
    client_ip = request.META.get('REMOTE_ADDR', 'unknown')
    cache_key = f'p1-login-rate:{client_ip}:{username}'
    failed_attempts = cache.get(cache_key, 0)
    if failed_attempts >= 5:
        return Response({'detail': 'Too many login attempts. Try again later.'}, status=429)
    user = authenticate(request, username=username, password=password)
    if user is None:
        cache.set(cache_key, failed_attempts + 1, timeout=900)
        return Response({'detail': 'Login failed.'}, status=400)
    if not user.is_active or not user.is_staff or not user.is_superuser:
        cache.set(cache_key, failed_attempts + 1, timeout=900)
        return Response({'detail': 'Login failed.'}, status=403)
    cache.delete(cache_key)
    login(request, user)
    return Response({'detail': 'Logged in.', 'username': user.username})


@api_view(['POST'])
@permission_classes([IsCampusDirector])
@csrf_protect
def logout_view(request):
    logout(request)
    return Response({'detail': 'Logged out.'})


@api_view(['GET'])
@permission_classes([IsCampusDirector])
def management_status(request):
    return Response({'authenticated': True, 'username': request.user.username})


@api_view(['GET', 'POST'])
@permission_classes([IsCampusDirector])
def school_year_list_create(request):
    if request.method == 'POST':
        name = str(request.data.get('name', '')).strip()
        if not re.fullmatch(r'\d{4}-\d{4}', name):
            return Response({'name': ['Use YYYY-YYYY format.']}, status=400)
        first_year, second_year = (int(part) for part in name.split('-'))
        if second_year != first_year + 1:
            return Response({'name': ['The end year must be one year after the start year.']}, status=400)
        if SchoolYear.objects.filter(name=name).exists():
            return Response({'name': ['This school year already exists.']}, status=400)
        serializer = SchoolYearSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        school_year = serializer.save()
        Semester.objects.bulk_create([
            Semester(school_year=school_year, term='1'),
            Semester(school_year=school_year, term='2'),
        ])
        return Response(SchoolYearSerializer(school_year).data, status=201)
    return Response(SchoolYearSerializer(SchoolYear.objects.all(), many=True).data)


@api_view(['GET', 'POST'])
@permission_classes([IsCampusDirector])
def semester_list_create(request):
    if request.method == 'POST':
        serializer = SemesterSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        semester = serializer.save()
        return Response(SemesterSerializer(semester).data, status=201)
    return Response(SemesterSerializer(Semester.objects.select_related('school_year'), many=True).data)


@api_view(['GET'])
@permission_classes([AllowAny])
def public_curriculum_list(request):
    curricula = Curriculum.objects.filter(status='Published').select_related('class_type', 'semester')
    return Response(PublicCurriculumSerializer(curricula, many=True).data)


@api_view(['GET'])
@permission_classes([AllowAny])
def public_teacher_list(request):
    teachers = Teacher.objects.filter(is_active=True).order_by('last_name', 'first_name')
    return Response(TeacherSerializer(teachers, many=True).data)
