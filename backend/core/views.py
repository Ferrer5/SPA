from django.contrib.auth import authenticate, login, logout
from django.middleware.csrf import get_token
from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response

from .models import Curriculum, SchoolYear, Semester, Teacher
from .serializers import (
    PublicCurriculumSerializer,
    SchoolYearSerializer,
    SemesterSerializer,
    TeacherSerializer,
)


@api_view(['GET'])
@permission_classes([AllowAny])
def csrf_view(request):
    get_token(request)
    return Response({'detail': 'CSRF cookie set.'})


@api_view(['POST'])
@permission_classes([AllowAny])
def login_view(request):
    username = request.data.get('username', '')
    password = request.data.get('password', '')
    user = authenticate(request, username=username, password=password)
    if user is None:
        return Response({'detail': 'Login failed.'}, status=400)
    login(request, user)
    return Response({'detail': 'Logged in.', 'username': user.username})


@api_view(['POST'])
@permission_classes([IsAuthenticated])
def logout_view(request):
    logout(request)
    return Response({'detail': 'Logged out.'})


@api_view(['GET'])
@permission_classes([IsAuthenticated])
def management_status(request):
    return Response({'authenticated': True, 'username': request.user.username})


@api_view(['GET', 'POST'])
@permission_classes([IsAuthenticated])
def school_year_list_create(request):
    if request.method == 'POST':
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
@permission_classes([IsAuthenticated])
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
