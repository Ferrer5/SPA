from collections import Counter, defaultdict

from django.contrib.auth import authenticate, login, logout, get_user_model
from django.core.cache import cache
from django.core import signing
from django.db import transaction, IntegrityError
from django.db.models import Count, Q
from django.db.models.deletion import ProtectedError
from django.db.models.functions import Cast
from django.db import models
from datetime import datetime, timedelta
from decimal import Decimal, DecimalException
from django.middleware.csrf import get_token
from django.views.decorators.csrf import ensure_csrf_cookie, csrf_protect
from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import AllowAny, BasePermission
from rest_framework.response import Response
import re
import csv
import io
import base64
import json
import hashlib
from pathlib import Path
from html import escape
from openpyxl import load_workbook
from openpyxl import Workbook as ExcelWorkbook
from django.http import HttpResponse
from django.shortcuts import get_object_or_404, render
from rest_framework.exceptions import NotFound, ValidationError

from .director import editable, managed_write, protect_bookings
from .signatories import defaults_for, select_signatories, snapshots
from .models import (
    CTU_SCHOOL_NAME, MIN_DURATION_ERROR, MIN_MEETING_MINUTES,
    BreakPeriod, Department, Program, RecycledRecord, SchedulingSettings, UnavailablePeriod,
    break_overlap_error, hours_from_minutes, format_hours,
    ClassType,
    Curriculum,
    CurriculumSubject,
    Room,
    SchoolSettings,
    SchoolYear,
    Semester,
    Signatory,
    SharedTeachingSession,
    SharedTeachingSessionParticipant,
    SharedSessionAuthorization,
    Meeting,
    Subject,
    Teacher,
)
from .serializers import (
    ChecklistMeetingSerializer, effective_code, preparation_count,
    BreakPeriodSerializer, DepartmentSerializer, ProgramSerializer,
    SchedulingSettingsSerializer, PublicSchoolInfoSerializer,
    PublicCurriculumSerializer,
    ClassTypeSerializer,
    RoomSerializer,
    SchoolSettingsSerializer,
    SignatorySerializer,
    SubjectSerializer,
    CurriculumCreateSerializer,
    CurriculumSerializer,
    CurriculumSubjectSerializer,
    MeetingSerializer,
    SharedTeachingSessionSerializer,
    SharedSessionInput,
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
@managed_write
def school_year_list_create(request):
    years = SchoolYear.objects.annotate(
        semester_count=Count('semesters', distinct=True),
        curriculum_count=Count('semesters__curricula', distinct=True),
    ).order_by('-name')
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
            Semester(school_year=school_year, term='1', name='1st Semester'),
            Semester(school_year=school_year, term='2', name='2nd Semester'),
        ])
        school_year = years.get(pk=school_year.pk)
        school_year.needs_schedule_count = _needs_schedule_counts(semester__school_year=school_year)[school_year.pk]
        return Response(SchoolYearSerializer(school_year).data, status=201)
    needs = _needs_schedule_counts()
    for year in years:
        year.needs_schedule_count = needs[year.pk]
    return Response(SchoolYearSerializer(years, many=True).data)


@api_view(['GET', 'POST'])
@permission_classes([IsCampusDirector])
@managed_write
def semester_list_create(request):
    if request.method == 'POST':
        serializer = SemesterSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        semester = serializer.save()
        return Response(SemesterSerializer(semester).data, status=201)
    return Response(SemesterSerializer(Semester.objects.select_related('school_year').order_by(
        '-school_year__name', Cast('term', models.IntegerField())), many=True).data)


@api_view(['GET', 'PATCH', 'DELETE'])
@permission_classes([IsCampusDirector])
@managed_write
def semester_detail(request, item_id):
    if request.method == 'PATCH' and 'school_year' in request.data:
        return Response({'detail': 'An academic term cannot change school years.'}, status=400)
    return _crud_item(request, Semester, SemesterSerializer, item_id)


@api_view(['GET'])
@permission_classes([AllowAny])
def public_school_info(request):
    return Response(PublicSchoolInfoSerializer(SchoolSettings.load()).data)


def _semester_filter(request, *, required=False):
    value = request.query_params.get('semester')
    if value is None and not required:
        return {}
    if not value or not re.fullmatch(r'[0-9]{1,19}', value) or not 0 < int(value) < 2**63:
        raise ValidationError({'detail': 'Select a valid semester.'})
    return {'semester_id': int(value)}


@api_view(['GET'])
@permission_classes([AllowAny])
def public_semesters(request):
    terms = Semester.objects.filter(curricula__status='Published').select_related(
        'school_year',
    ).distinct().annotate(term_order=Cast('term', models.IntegerField())).order_by('-school_year__name', '-term_order')
    return Response([{'id': term.pk, 'label': str(term)} for term in terms])


@api_view(['GET'])
@permission_classes([AllowAny])
def public_curriculum_list(request):
    search = request.query_params.get('search', '').strip()
    curricula = Curriculum.objects.filter(status='Published').select_related(
        'class_type',
        'semester',
        'semester__school_year',
    ).prefetch_related(
        'curriculum_subjects',
        'curriculum_subjects__meetings',
    )
    curricula = curricula.filter(**_semester_filter(request))
    if search:
        curricula = curricula.filter(Q(name__icontains=search) | Q(major__icontains=search))
    return Response(PublicCurriculumSerializer(curricula, many=True).data)


@api_view(['GET'])
@permission_classes([AllowAny])
def public_teacher_list(request):
    teachers = Teacher.objects.filter(is_active=True).order_by('last_name', 'first_name')
    filters = _semester_filter(request)
    teachers = teachers.filter(meeting__in=_published_meetings(filters)).distinct()
    return Response(TeacherSerializer(teachers, many=True).data)


@api_view(['GET'])
@permission_classes([AllowAny])
def public_curriculum_detail(request, curriculum_id):
    try:
        curriculum = Curriculum.objects.select_related(
            'semester',
            'semester__school_year',
            'class_type',
            'adviser',
        ).prefetch_related(
            'curriculum_subjects',
            'curriculum_subjects__meetings',
            'curriculum_subjects__meetings__instructor',
            'curriculum_subjects__meetings__room',
        ).get(pk=curriculum_id, status='Published', **_semester_filter(request))
    except Curriculum.DoesNotExist:
        return Response({'detail': 'Published curriculum not found.'}, status=404)
    data = CurriculumSerializer(curriculum).data
    data['meetings'] = MeetingSerializer(
        Meeting.objects.filter(
            curriculum_subject__curriculum=curriculum,
        ).select_related(
            'curriculum_subject',
            'instructor',
            'room',
        ).order_by('day', 'start_time'),
        many=True,
    ).data
    data['school_year'] = curriculum.semester.school_year.name
    data['term'] = curriculum.semester.term
    data['term_label'] = curriculum.semester.get_term_display()
    data['class_type_name'] = curriculum.class_type.name
    data['adviser_name'] = str(curriculum.adviser)
    return Response(data)


def _published_meetings(filters):
    published = Curriculum.objects.filter(status='Published', **filters)
    return Meeting.objects.filter(curriculum_subject__curriculum__in=published)


def _teacher_rows(request, teacher_id, *, printing=False):
    filters = _semester_filter(request, required=printing)
    teacher = get_object_or_404(Teacher, pk=teacher_id, is_active=True)
    meetings = _published_meetings(filters).filter(instructor=teacher).select_related(
        'curriculum_subject__curriculum__semester__school_year', 'room', 'shared_session',
    ).prefetch_related('shared_session__participants')
    weekdays = dict((name, index) for index, (name, _) in enumerate(Meeting.DAY_CHOICES))
    rows = sorted(meetings, key=lambda m: (weekdays.get(m.day, 7), m.start_time, m.pk))
    if not rows:
        raise NotFound('No published meetings for this teacher in the requested schedules.')
    # Group only the already publication-filtered meetings. A hidden section
    # must never enter the output through a reverse participant lookup.
    groups = {}
    for meeting in rows:
        item = meeting.curriculum_subject
        session = meeting.shared_session
        key = ('meeting', meeting.pk)
        if session:
            participant = next((p for p in session.participants.all() if p.curriculum_subject_id == item.pk), None)
            if _matches_session(meeting, session, participant):
                key = ('session', session.pk, item.curriculum.semester_id)
        groups.setdefault(key, []).append(meeting)
    result = []
    for group in groups.values():
        first = group[0]
        row = dict(MeetingSerializer(first).data)
        row.update(
            section=' / '.join(m.curriculum_subject.curriculum.name for m in group),
            code=' / '.join(dict.fromkeys(m.curriculum_subject.copied_subject_code for m in group)),
            title=' / '.join(dict.fromkeys(m.curriculum_subject.copied_subject_title for m in group)),
            room_name=' / '.join(dict.fromkeys(m.room.name for m in group)),
            arrangement=first.shared_session.get_session_type_display() if first.shared_session_id else '',
            semester=first.curriculum_subject.curriculum.semester_id,
            minutes=_time_to_minutes(first.end_time) - _time_to_minutes(first.start_time),
            assignments=[{'section': m.curriculum_subject.curriculum.name, 'room': m.room.name,
                          'code': m.curriculum_subject.copied_subject_code} for m in group],
        )
        result.append(row)
    return teacher, result, rows[0].curriculum_subject.curriculum.semester if rows else None


@api_view(['GET'])
@permission_classes([AllowAny])
def public_teacher_schedule(request, teacher_id):
    teacher, rows, _ = _teacher_rows(request, teacher_id)
    return Response({'teacher': TeacherSerializer(teacher).data, 'meetings': rows,
                     'workload_minutes': sum(row['minutes'] for row in rows)})


@api_view(['GET'])
@permission_classes([AllowAny])
def public_teacher_print(request, teacher_id):
    teacher, meetings, term = _teacher_rows(request, teacher_id, printing=True)
    settings = SchoolSettings.load()
    return render(request, 'core/teacher_schedule.html', {
        'teacher': teacher,
        'term': term,
        'meetings': meetings,
        'school_name': CTU_SCHOOL_NAME.upper(),
        'campus': settings.campus_name,
        'school_address': settings.school_address,
        'ctu': _print_asset_data_uri('ctu_logo.png'),
        'bagong': _print_asset_data_uri('Bagong_Pilipinas.png'),
        'footer': _print_asset_data_uri('report_footer.png'),
    })


@transaction.atomic
def _crud_item(request, model, serializer, item_id=None):
    if item_id is not None:
        try:
            items = model.objects if request.method == 'GET' else model.objects.select_for_update()
            item = items.get(pk=item_id)
        except model.DoesNotExist:
            return Response({'detail': 'Not found.'}, status=404)
    else:
        item = None

    if request.method == 'GET':
        return Response(serializer(item).data if item else serializer(model.objects.all(), many=True).data)

    if request.method in ('POST', 'PUT', 'PATCH'):
        item_serializer = serializer(item, data=request.data, partial=(request.method == 'PATCH'))
        item_serializer.is_valid(raise_exception=True)
        if item and getattr(item, 'is_active', False) and item_serializer.validated_data.get('is_active') is False:
            protect_bookings(model, [item.pk])
        saved = item_serializer.save()
        return Response(serializer(saved).data, status=200 if item else 201)

    if item is None:
        return Response({'detail': 'Not found.'}, status=404)
    if model in (Semester, ClassType, Program):
        field = {Semester: 'semester_id', ClassType: 'class_type_id', Program: 'program_id'}[model]
        if RecycledRecord.objects.filter(kind='draft', **{'snapshot__section__' + field: item.pk}).exists():
            return Response({'detail': 'A draft in the recycle bin still uses this record. Restore the draft first.'},
                            status=409)
    if hasattr(item, 'is_active'):
        protect_bookings(model, [item.pk])
        item.is_active = False
        item.save(update_fields=['is_active'])
        return Response(serializer(item).data)
    try:
        item.delete()
    except ProtectedError:
        return Response({'detail': 'This record is still used by another record.'}, status=409)
    return Response(status=204)


@api_view(['GET', 'POST'])
@permission_classes([IsCampusDirector])
@managed_write
def teacher_list_create(request):
    return _crud_item(request, Teacher, TeacherSerializer)


@api_view(['GET', 'PUT', 'PATCH', 'DELETE'])
@permission_classes([IsCampusDirector])
@managed_write
def teacher_detail(request, item_id):
    return _crud_item(request, Teacher, TeacherSerializer, item_id)


@api_view(['GET', 'POST'])
@permission_classes([IsCampusDirector])
@managed_write
def room_list_create(request):
    return _crud_item(request, Room, RoomSerializer)


@api_view(['GET', 'PUT', 'PATCH', 'DELETE'])
@permission_classes([IsCampusDirector])
@managed_write
def room_detail(request, item_id):
    return _crud_item(request, Room, RoomSerializer, item_id)


@api_view(['GET', 'POST'])
@permission_classes([IsCampusDirector])
@managed_write
def subject_list_create(request):
    return _crud_item(request, Subject, SubjectSerializer)


@api_view(['GET', 'PUT', 'PATCH', 'DELETE'])
@permission_classes([IsCampusDirector])
@managed_write
def subject_detail(request, item_id):
    return _crud_item(request, Subject, SubjectSerializer, item_id)


@api_view(['GET', 'POST'])
@permission_classes([IsCampusDirector])
@managed_write
def class_type_list_create(request):
    return _crud_item(request, ClassType, ClassTypeSerializer)


@api_view(['GET', 'PUT', 'PATCH', 'DELETE'])
@permission_classes([IsCampusDirector])
@managed_write
def class_type_detail(request, item_id):
    return _crud_item(request, ClassType, ClassTypeSerializer, item_id)


@api_view(['GET', 'POST'])
@permission_classes([IsCampusDirector])
@managed_write
def signatory_list_create(request):
    return _crud_item(request, Signatory, SignatorySerializer)


@api_view(['GET', 'PUT', 'PATCH', 'DELETE'])
@permission_classes([IsCampusDirector])
@managed_write
def signatory_detail(request, item_id):
    return _crud_item(request, Signatory, SignatorySerializer, item_id)


@api_view(['GET', 'POST'])
@permission_classes([IsCampusDirector])
@managed_write
def department_list_create(request):
    return _crud_item(request, Department, DepartmentSerializer)


@api_view(['GET', 'PATCH', 'DELETE'])
@permission_classes([IsCampusDirector])
@managed_write
def department_detail(request, item_id):
    return _crud_item(request, Department, DepartmentSerializer, item_id)


@api_view(['GET', 'POST'])
@permission_classes([IsCampusDirector])
@managed_write
def program_list_create(request):
    return _crud_item(request, Program, ProgramSerializer)


@api_view(['GET', 'PATCH', 'DELETE'])
@permission_classes([IsCampusDirector])
@managed_write
def program_detail(request, item_id):
    return _crud_item(request, Program, ProgramSerializer, item_id)


@api_view(['GET', 'POST'])
@permission_classes([IsCampusDirector])
@managed_write
def break_period_list_create(request):
    return _crud_item(request, BreakPeriod, BreakPeriodSerializer)


@api_view(['GET', 'PATCH', 'DELETE'])
@permission_classes([IsCampusDirector])
@managed_write
def break_period_detail(request, item_id):
    return _crud_item(request, BreakPeriod, BreakPeriodSerializer, item_id)


@api_view(['GET', 'PATCH'])
@permission_classes([IsCampusDirector])
@transaction.atomic
@managed_write
def scheduling_settings(request):
    settings = SchedulingSettings.load()
    if request.method == 'GET':
        return Response(SchedulingSettingsSerializer(settings).data)
    settings = SchedulingSettings.objects.select_for_update().filter(pk=1).first() or settings
    serializer = SchedulingSettingsSerializer(settings, data=request.data, partial=True)
    serializer.is_valid(raise_exception=True)
    return Response(SchedulingSettingsSerializer(serializer.save()).data)


@api_view(['GET', 'PUT', 'PATCH'])
@permission_classes([IsCampusDirector])
@managed_write
def school_settings(request):
    settings = SchoolSettings.load()
    if request.method == 'GET':
        return Response(SchoolSettingsSerializer(settings).data)
    serializer = SchoolSettingsSerializer(settings, data=request.data, partial=(request.method == 'PATCH'))
    serializer.is_valid(raise_exception=True)
    saved = serializer.save()
    return Response(SchoolSettingsSerializer(saved).data)


def _normalize_header(value):
    return re.sub(r'[^a-z0-9]+', '', str(value or '').lower())


def _suggest_mapping(headers):
    normalized = [_normalize_header(header) for header in headers]
    suggested = {}
    patterns = {
        'code': ('subjectcode', 'subcode', 'code'),
        'title': ('descriptivetitle', 'subjecttitle', 'subjectname', 'title', 'description'),
        'lec_units': ('lecunits', 'lectureunits', 'lec', 'lecture'),
        'lab_units': ('labunits', 'laboratoryunits', 'lab', 'laboratory'),
    }
    for field, names in patterns.items():
        exact_index = None
        for name in names:
            normalized_name = _normalize_header(name)
            if normalized_name in normalized:
                exact_index = normalized.index(normalized_name)
                break
        if exact_index is not None:
            suggested[field] = headers[exact_index]
            continue
        for index, header in enumerate(normalized):
            if any(_normalize_header(name) in header or header in _normalize_header(name) for name in names):
                suggested[field] = headers[index]
                break
    return suggested


def _resolve_mapping(headers, mapping):
    resolved = {}
    for field in ('code', 'title', 'lec_units', 'lab_units'):
        value = mapping.get(field) if isinstance(mapping, dict) else None
        if value in (None, ''):
            continue
        if isinstance(value, int):
            index = value
        else:
            text = str(value).strip()
            if text.isdigit():
                index = int(text)
            else:
                try:
                    index = headers.index(text)
                except ValueError:
                    continue
        if 0 <= index < len(headers):
            resolved[field] = index
    return resolved


def _read_subject_file(upload, worksheet=None):
    name = str(getattr(upload, 'name', '')).lower()
    if name.endswith('.xlsx'):
        workbook = load_workbook(upload, data_only=True, read_only=True)
        worksheets = workbook.sheetnames
        selected = worksheet if worksheet in worksheets else (worksheets[0] if worksheets else None)
        if selected is None:
            return [], [], [], 'xlsx'
        sheet = workbook[selected]
        headers = [str(sheet.cell(1, column).value).strip() if sheet.cell(1, column).value is not None else '' for column in range(1, sheet.max_column + 1)]
        rows = [
            [sheet.cell(row, column).value for column in range(1, sheet.max_column + 1)]
            for row in range(2, sheet.max_row + 1)
        ]
        return headers, rows, worksheets, 'xlsx'
    if name.endswith('.csv'):
        upload.seek(0)
        text = upload.read().decode('utf-8-sig')
        sample = text[:4096]
        try:
            dialect = csv.Sniffer().sniff(sample)
        except csv.Error:
            dialect = csv.excel
        reader = csv.reader(io.StringIO(text), dialect)
        all_rows = [row for row in reader if any(str(value).strip() for value in row)]
        if not all_rows:
            return [], [], [], 'csv'
        headers = [str(value).strip() for value in all_rows[0]]
        return headers, all_rows[1:], [], 'csv'
    raise ValueError('Only .xlsx and .csv files are supported.')


def _parse_subjectcodes(upload, worksheet=None, mapping=None):
    headers, source_rows, worksheets, file_format = _read_subject_file(upload, worksheet)
    if not any(headers):
        return {
            'headers': [], 'worksheets': worksheets, 'format': file_format,
            'suggested_mapping': {}, 'mapping': {}, 'rows': [],
            'errors': ['A header row is required. Choose a file or worksheet with column names.'],
        }

    suggested = _suggest_mapping(headers)
    resolved = _resolve_mapping(headers, mapping or suggested)
    errors = []
    missing_fields = [field for field in ('code', 'title', 'lec_units', 'lab_units') if field not in resolved]
    if missing_fields:
        errors.append('Unmapped required fields: ' + ', '.join(missing_fields))

    rows = []
    seen = set()
    if missing_fields:
        return {
            'headers': headers,
            'worksheets': worksheets,
            'format': file_format,
            'suggested_mapping': suggested,
            'mapping': resolved,
            'rows': rows,
            'errors': errors,
        }

    code_index = resolved['code']
    title_index = resolved['title']
    lec_index = resolved['lec_units']
    lab_index = resolved['lab_units']
    rates = SchedulingSettings.load()
    for row_number, values in enumerate(source_rows, start=2):
        if not any(value not in (None, '') for value in values):
            continue
        def value_at(index):
            return values[index] if 0 <= index < len(values) else None

        code = str(value_at(code_index) or '').strip()
        title = str(value_at(title_index) or '').strip()
        lec_raw = value_at(lec_index)
        lab_raw = value_at(lab_index)
        try:
            lec_units = int(lec_raw or 0)
            lab_units = int(lab_raw or 0)
        except (TypeError, ValueError):
            rows.append({
                'row': row_number,
                'code': code,
                'title': title,
                'lec_units': lec_raw,
                'lab_units': lab_raw,
                'calculated_hours': None,
                'duplicate_in_file': code in seen,
                'database_duplicate': False,
                'valid': False,
            })
            errors.append(f'Row {row_number}: LEC/LAB units must be whole numbers.')
            continue
        if lec_units < 0 or lab_units < 0:
            rows.append({
                'row': row_number,
                'code': code,
                'title': title,
                'lec_units': lec_units,
                'lab_units': lab_units,
                'calculated_hours': hours_from_minutes(rates.minutes(lec_units, lab_units)) if lec_units >= 0 and lab_units >= 0 else None,
                'duplicate_in_file': code in seen,
                'database_duplicate': False,
                'valid': False,
            })
            errors.append(f'Row {row_number}: LEC/LAB units cannot be negative.')
            continue
        if not code:
            errors.append(f'Row {row_number}: Subject code is required.')
        if not title:
            errors.append(f'Row {row_number}: Subject title is required.')
        duplicate_in_file = bool(code) and code in seen
        if code:
            seen.add(code)
        if duplicate_in_file:
            errors.append(f'Row {row_number}: Duplicate code {code} in file.')
        database_duplicate = Subject.objects.filter(code=code).exists()
        if database_duplicate:
            errors.append(f"Row {row_number}: Code {code} already exists.")
        valid = bool(code and title) and not duplicate_in_file and not database_duplicate
        rows.append({
            'row': row_number,
            'code': code,
            'title': title,
            'lec_units': lec_units,
            'lab_units': lab_units,
            'calculated_hours': hours_from_minutes(rates.minutes(lec_units, lab_units)),
            'duplicate_in_file': duplicate_in_file,
            'database_duplicate': database_duplicate,
            'valid': valid,
        })

    if not rows:
        errors.append('Add at least one subject below the header row.')
    return {
        'headers': headers,
        'worksheets': worksheets,
        'format': file_format,
        'suggested_mapping': suggested,
        'mapping': resolved,
        'rows': rows,
        'errors': errors,
    }


@api_view(['POST'])
@permission_classes([IsCampusDirector])
def subjectcodes_preview(request):
    upload = request.FILES.get('file')
    if upload is None:
        return Response({'detail': 'A Subjectcodes workbook file is required.'}, status=400)
    worksheet = request.data.get('worksheet') or None
    mapping = request.data.get('mapping')
    if isinstance(mapping, str):
        try:
            mapping = __import__('json').loads(mapping)
        except Exception:
            mapping = None
    try:
        result = _parse_subjectcodes(upload, worksheet=worksheet, mapping=mapping)
    except Exception:
        return Response({'detail': 'Workbook could not be read. Check the file, worksheet and column mapping.'}, status=400)
    if not result['headers']:
        return Response({'detail': result['errors'][0], 'can_confirm': False}, status=400)
    return Response({
        'sheet': worksheet,
        'worksheets': result['worksheets'],
        'format': result['format'],
        'headers': result['headers'],
        'suggested_mapping': result['suggested_mapping'],
        'mapping': result['mapping'],
        'row_count': len(result['rows']),
        'rows': result['rows'],
        'errors': result['errors'],
        'can_confirm': not result['errors'] and bool(result['rows']),
    })


@api_view(['POST'])
@permission_classes([IsCampusDirector])
def subjectcodes_analyze(request):
    upload = request.FILES.get('file')
    if upload is None:
        return Response({'detail': 'A .xlsx or .csv file is required.'}, status=400)
    try:
        result = _parse_subjectcodes(upload, worksheet=request.data.get('worksheet') or None, mapping=None)
    except Exception:
        return Response({'detail': 'Workbook could not be read. Check the file, worksheet and column mapping.'}, status=400)
    if not result['headers']:
        return Response({'detail': result['errors'][0], 'worksheets': result['worksheets']}, status=400)
    return Response({
        'worksheets': result['worksheets'],
        'format': result['format'],
        'headers': result['headers'],
        'suggested_mapping': result['suggested_mapping'],
    })


@api_view(['GET'])
@permission_classes([IsCampusDirector])
def subjectcodes_template(request):
    workbook = ExcelWorkbook()
    sheet = workbook.active
    sheet.title = 'Subjectcodes'
    sheet.append(['SUBJECT CODE', 'DESCRIPTIVE TITLE', 'LEC UNITS', 'LAB UNITS'])
    output = io.BytesIO()
    workbook.save(output)
    output.seek(0)
    response = HttpResponse(
        output.getvalue(),
        content_type='application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    )
    response['Content-Disposition'] = 'attachment; filename="Subjectcodes_Template.xlsx"'
    return response


@api_view(['POST'])
@permission_classes([IsCampusDirector])
@csrf_protect
@managed_write
def subjectcodes_confirm(request):
    upload = request.FILES.get('file')
    if upload is None:
        return Response({'detail': 'A Subjectcodes workbook file is required.'}, status=400)
    worksheet = request.data.get('worksheet') or None
    mapping = request.data.get('mapping')
    if isinstance(mapping, str):
        try:
            mapping = __import__('json').loads(mapping)
        except Exception:
            mapping = None
    try:
        result = _parse_subjectcodes(upload, worksheet=worksheet, mapping=mapping)
    except Exception:
        return Response({'detail': 'Workbook could not be read. Check the file, worksheet and column mapping.'}, status=400)
    rows = result['rows']
    errors = result['errors']
    if errors:
        return Response({'errors': errors, 'confirmed': False}, status=400)
    try:
        with transaction.atomic():
            for row in rows:
                if Subject.objects.filter(code=row['code']).exists():
                    raise IntegrityError('Duplicate subject code')
                Subject.objects.create(
                    code=row['code'],
                    title=row['title'],
                    lec_units=row['lec_units'],
                    lab_units=row['lab_units'],
                    is_active=True,
                )
    except IntegrityError:
        return Response({'detail': 'Import conflict. Check for duplicate codes.', 'confirmed': False}, status=400)
    except Exception:
        return Response({'detail': 'Import failed. No rows were saved.', 'confirmed': False}, status=400)
    return Response({'confirmed': True, 'imported_count': len(rows)})


@api_view(['GET'])
@permission_classes([IsCampusDirector])
def signatory_defaults(request):
    return Response(defaults_for(request.user))


@api_view(['GET', 'POST'])
@permission_classes([IsCampusDirector])
@managed_write
def semester_curriculum_list_create(request, semester_id):
    try:
        semester = Semester.objects.select_related('school_year').get(pk=semester_id)
    except Semester.DoesNotExist:
        return Response({'detail': 'Semester not found.'}, status=404)
    if request.method == 'GET':
        curricula = _readiness_curricula(semester=semester)
        return Response(CurriculumSerializer(curricula, many=True).data)
    try:
        with transaction.atomic():
            # Serialize the single director's submissions even with empty history.
            director = get_user_model().objects.select_for_update().get(pk=request.user.pk)
            data = request.data.copy()
            for field, value in defaults_for(director).items():
                data.setdefault(field, value)
            serializer = CurriculumCreateSerializer(data=data)
            serializer.is_valid(raise_exception=True)
            if Curriculum.objects.filter(semester=semester, name=serializer.validated_data['name']).exists():
                return Response({'name': ['A curriculum with this name already exists in the semester.']}, status=400)
            selected = select_signatories(serializer.validated_data)
            curriculum = serializer.save(semester=semester, **selected)
    except IntegrityError:
        return Response({'detail': 'Schedule could not be saved. Check for duplicates and retry.'}, status=409)
    return Response(_director_curriculum_data(curriculum), status=201)


@api_view(['GET', 'PUT', 'PATCH'])
@permission_classes([IsCampusDirector])
@managed_write
def curriculum_detail(request, curriculum_id):
    if request.method == 'GET':
        return Response(_director_curriculum_data(get_object_or_404(Curriculum, pk=curriculum_id)),
                        headers={'Cache-Control': 'private, no-store'})
    try:
        with transaction.atomic():
            curriculum = get_object_or_404(Curriculum.objects.select_for_update(), pk=curriculum_id)
            if 'semester' in request.data and str(request.data['semester']) != str(curriculum.semester_id):
                return Response({'semester': ['A curriculum cannot change semesters.']}, status=400)
            serializer = CurriculumSerializer(curriculum, data=request.data, partial=request.method == 'PATCH')
            serializer.is_valid(raise_exception=True)
            saved = serializer.save()
            _update_status_after_edit(saved)
    except IntegrityError:
        if Curriculum.objects.filter(semester_id=curriculum.semester_id, name=serializer.validated_data.get(
                'name', curriculum.name)).exclude(pk=curriculum.pk).exists():
            return Response({'name': ['A curriculum with this name already exists in the semester.']}, status=400)
        raise
    return Response(_director_curriculum_data(saved))


@api_view(['POST'])
@permission_classes([IsCampusDirector])
@managed_write
def curriculum_publish(request, curriculum_id):
    try:
        with transaction.atomic():
            curriculum = Curriculum.objects.select_for_update().select_related(
                'semester',
                'class_type',
                'adviser',
            ).prefetch_related(
                'curriculum_subjects',
                'curriculum_subjects__meetings',
            ).get(pk=curriculum_id)
            if not _curriculum_is_complete(curriculum):
                return Response({
                    'detail': 'Schedule all required LEC and LAB hours on valid days within class hours before publishing.',
                }, status=400)
            current = _director_curriculum_data(curriculum)
            if not current['schedule_ready']:
                return Response({'detail': 'Review schedule conflicts and assignments before publishing.'}, status=400)
            expected = request.headers.get('If-Match')
            if expected is not None and expected != '"' + current['schedule_digest'] + '"':
                return Response({'detail': 'The schedule changed. Review it again before publishing.'}, status=412)
            curriculum.status = 'Published'
            curriculum.save(update_fields=['status'])
    except Curriculum.DoesNotExist:
        return Response({'detail': 'Curriculum not found.'}, status=404)
    return Response(_director_curriculum_data(curriculum))


def _print_asset_data_uri(filename):
    asset = Path(__file__).resolve().parent.parent / 'pdf_assets' / filename.lower()
    if not asset.exists():
        return ''
    data = asset.read_bytes()
    encoded = base64.b64encode(data).decode('ascii')
    if data[:4] == b'\x89PNG':
        mime = 'image/png'
    elif data[:3] == b'\xff\xd8\xff':
        mime = 'image/jpeg'
    else:
        mime = 'application/octet-stream'
    return f'data:{mime};base64,{encoded}'


def _legacy_curriculum_print_html(curriculum):
    settings = SchoolSettings.load()
    signatories = [Signatory(role=role, full_name=item['name'], position=item['position'])
                   for role, item in snapshots(curriculum).items()]
    meetings = list(Meeting.objects.filter(
        curriculum_subject__curriculum=curriculum,
    ).select_related(
        'curriculum_subject',
        'instructor',
        'room',
    ).order_by('day', 'start_time'))

    class_name = curriculum.class_type.name.strip().lower()
    if class_name == 'day':
        range_start = 7 * 60
        range_end = 19 * 60
    elif class_name == 'night':
        range_start = 16 * 60
        range_end = 21 * 60
    else:
        range_start = _time_to_minutes(curriculum.class_type.starts_at)
        range_end = _time_to_minutes(curriculum.class_type.ends_at)

    slots = list(range(range_start, range_end, 60))
    days = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']
    subject_rows = []
    total_units = 0
    total_hours = 0
    assignments = curriculum.curriculum_subjects.select_related('subject').all()
    preparations = preparation_count(assignments)
    for item in assignments:
        total_units += item.copied_lec_units + item.copied_lab_units
        total_hours += item.required_minutes('LEC') + item.required_minutes('LAB')
        subject_rows.append(
            '<tr>'
            f'<td>{escape(effective_code(item))}</td>'
            f'<td>{escape(item.copied_subject_title)}</td>'
            f'<td class="units">{item.copied_lec_units}</td>'
            f'<td class="units">{item.copied_lab_units}</td>'
            '</tr>'
        )

    def meeting_cover(day, slot_start):
        slot_end = slot_start + 30
        for meeting in meetings:
            if meeting.day != day:
                continue
            meeting_start = _time_to_minutes(meeting.start_time)
            meeting_end = _time_to_minutes(meeting.end_time)
            if meeting_start < slot_end and meeting_end > slot_start:
                meeting_first_slot = range_start + (
                    (meeting_start - range_start) // 30
                ) * 30
                if meeting_first_slot == slot_start:
                    return meeting
        return None

    schedule_rows = []
    for slot_start in slots:
        slot_label = (
            f'{slot_start // 60:02d}:{slot_start % 60:02d}'
        )
        schedule_rows.append(f'<tr><th class="time">{escape(slot_label)}</th>')
        for day in days:
            covered = None
            for meeting in meetings:
                if meeting.day != day:
                    continue
                meeting_start = _time_to_minutes(meeting.start_time)
                meeting_end = _time_to_minutes(meeting.end_time)
                if meeting_start < slot_start + 60 and meeting_end > slot_start:
                    covered = meeting
                    first_slot = range_start + ((meeting_start - range_start) // 60) * 60
                    if first_slot == slot_start:
                        span = max(1, (meeting_end - meeting_start + 59) // 60)
                        code = escape(meeting.curriculum_subject.copied_subject_code)
                        title = escape(meeting.curriculum_subject.copied_subject_title)
                        instructor = escape(str(meeting.instructor))
                        component = escape(meeting.component)
                        schedule_rows.append(
                            f'<td class="meeting" rowspan="{span}">'
                            f'<strong>{code}</strong><br>{title}<br>'
                            f'<span>{component} - {instructor}</span>'
                            '</td>'
                        )
                    break
            if covered is None:
                schedule_rows.append('<td class="empty"></td>')
        schedule_rows.append('</tr>')

    signatory_blocks = []
    for signatory in signatories:
        signatory_blocks.append(
            '<div class="signatory">'
            f'<div class="signature-space"></div>'
            f'<strong>{escape(signatory.full_name or "Name pending")}</strong>'
            f'<span>{escape(signatory.position or "Position pending")}</span>'
            f'<small>{escape(signatory.role)}</small>'
            '</div>'
        )
    while len(signatory_blocks) < 3:
        signatory_blocks.append(
            '<div class="signatory">'
            '<div class="signature-space"></div>'
            '<strong>Name pending</strong>'
            '<span>Position pending</span>'
            '<small>Signatory</small>'
            '</div>'
        )

    ctu_logo = _print_asset_data_uri(settings.header_logo.name.split('/')[-1] if settings.header_logo else 'ctu_logo.png')
    if not ctu_logo:
        ctu_logo = _print_asset_data_uri('ctu_logo.png')
    bagong_logo = _print_asset_data_uri('bagong_pilipinas.png')
    footer_logo = _print_asset_data_uri(settings.footer_logo.name.split('/')[-1] if settings.footer_logo else 'report_footer.png')
    if not footer_logo:
        footer_logo = _print_asset_data_uri('report_footer.png')

    ctu_img = f'<img src="{ctu_logo}" alt="Cebu Technological University seal">' if ctu_logo else ''
    bagong_img = f'<img src="{bagong_logo}" alt="Bagong Pilipinas">' if bagong_logo else ''
    footer_img = f'<img class="footer-strip" src="{footer_logo}" alt="CTU footer">' if footer_logo else ''
    header = escape(settings.campus_name or 'CEBU TECHNOLOGICAL UNIVERSITY - ARGAO CAMPUS, GINATILAN EXTENSION')

    html = f'''<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <title>{escape(curriculum.name)} - Program by Section</title>
  <style>
    @page {{ size: 8.5in 14in portrait; margin: 6mm 7mm 6mm 7mm; }}
    * {{ box-sizing: border-box; }}
    body {{ margin: 0; color: #111; font-family: Arial, Helvetica, sans-serif; font-size: 8pt; }}
    .print-actions {{ margin: 0 0 8px; }}
    .print-page {{ width: 100%; }}
    .institution-header {{ display: grid; grid-template-columns: 18mm 1fr 18mm; align-items: center; text-align: center; min-height: 22mm; }}
    .institution-header img {{ width: 16mm; height: 16mm; object-fit: contain; }}
    .institution-header .republic {{ font-size: 7pt; margin-bottom: 1mm; }}
    .institution-header h1 {{ font-size: 10pt; line-height: 1.08; margin: 0; }}
    .institution-header h2 {{ font-size: 11pt; margin: 2mm 0 0; letter-spacing: .2pt; }}
    .institution-header h3 {{ font-size: 8.5pt; margin: 1mm 0 0; }}
    .details {{ display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 1mm 5mm; margin: 2mm 0 2mm; font-size: 7.5pt; }}
    .details span {{ white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }}
    .print-layout {{ display: grid; grid-template-columns: minmax(0, 1fr) 19mm; gap: 2mm; align-items: start; }}
    .schedule-table {{ width: 100%; border-collapse: collapse; table-layout: fixed; }}
    .schedule-table th, .schedule-table td {{ border: 1px solid #111; height: 6.2mm; padding: 0.6mm; vertical-align: middle; overflow-wrap: anywhere; }}
    .schedule-table thead th {{ height: 5mm; font-size: 7pt; text-align: center; }}
    .schedule-table .time {{ width: 17mm; text-align: center; font-size: 7pt; background: #fff; }}
    .schedule-table .meeting {{ text-align: center; line-height: 1.08; font-size: 6.5pt; background: #f8fbff; }}
    .schedule-table .meeting span {{ font-size: 5.8pt; }}
    .schedule-table .empty {{ background: #fff; }}
    .signatory-rail {{ border-left: 1px solid #111; min-height: 205mm; padding-left: 2mm; }}
    .signatory {{ display: grid; min-height: 54mm; align-content: end; text-align: center; font-size: 7pt; margin-bottom: 3mm; }}
    .signatory strong {{ border-top: 1px solid #111; padding-top: 1mm; }}
    .signatory span {{ font-size: 6.5pt; }}
    .signatory small {{ font-size: 6pt; }}
    .signature-space {{ min-height: 15mm; }}
    .subject-summary {{ margin-top: 2mm; }}
    .subject-summary table {{ width: 100%; border-collapse: collapse; table-layout: fixed; font-size: 6.5pt; }}
    .subject-summary th, .subject-summary td {{ border: 1px solid #111; padding: 0.7mm; overflow-wrap: anywhere; }}
    .subject-summary th {{ background: #f2f2f2; }}
    .subject-summary th:nth-child(1) {{ width: 24mm; }}
    .subject-summary th:nth-child(3), .subject-summary th:nth-child(4) {{ width: 16mm; text-align: center; }}
    .units {{ text-align: center; }}
    .totals {{ display: flex; gap: 8mm; margin-top: 1.5mm; font-size: 7pt; }}
    .footer {{ height: 12mm; margin-top: 2mm; border-top: 1px solid #111; display: flex; align-items: end; justify-content: center; }}
    .footer-strip {{ max-width: 100%; max-height: 10mm; object-fit: contain; }}
    @media print {{
      .print-actions {{ display: none; }}
      body {{ -webkit-print-color-adjust: exact; print-color-adjust: exact; }}
    }}
  </style>
</head>
<body>
  <div class="print-actions"><button onclick="window.print()">Print / Save PDF</button></div>
  <main class="print-page">
    <header class="institution-header">
      <div>{ctu_img}</div>
      <div>
        <div class="republic">Republic of the Philippines</div>
        <h1>{header}</h1>
        <h2>PROGRAM BY SECTION</h2>
        <h3>{escape(curriculum.class_type.name.upper())} PROGRAM - {escape(curriculum.semester.school_year.name)}</h3>
      </div>
      <div>{bagong_img}</div>
    </header>
    <section class="details">
      <span><strong>Curriculum and Year:</strong> {escape(curriculum.name)}</span>
      <span><strong>Major:</strong> {escape(curriculum.major or '')}</span>
      <span><strong>Term:</strong> {escape(curriculum.semester.term)} Semester {escape(curriculum.semester.school_year.name)}</span>
      <span><strong>No. of Students:</strong> {curriculum.student_count}</span>
      <span><strong>No. of Preparations:</strong> {preparations}</span>
      <span><strong>Adviser:</strong> {escape(str(curriculum.adviser))}</span>
      <span><strong>Assignment:</strong> {escape(curriculum.assignment or '')}</span>
      <span><strong>Total Units:</strong> {total_units}</span>
      <span><strong>Hours/week:</strong> {format_hours(total_hours)}</span>
    </section>
    <div class="print-layout">
      <div>
        <table class="schedule-table">
          <thead><tr><th>TIME</th>{''.join(f'<th>{day}</th>' for day in days)}</tr></thead>
          <tbody>{''.join(schedule_rows)}</tbody>
        </table>
        <section class="subject-summary">
          <table>
            <thead><tr><th>Subject Code</th><th>Subject Title</th><th>LEC Units</th><th>LAB Units</th></tr></thead>
            <tbody>{''.join(subject_rows)}</tbody>
          </table>
          <div class="totals"><strong>Total Units: {total_units}</strong><strong>Hours/week: {format_hours(total_hours)}</strong><strong>Preparations: {preparations}</strong></div>
        </section>
      </div>
      <aside class="signatory-rail">{''.join(signatory_blocks)}</aside>
    </div>
    <footer class="footer">{footer_img}</footer>
  </main>
</body>
</html>'''
    return html


def _supplied_curriculum_print_html(curriculum):
    settings = SchoolSettings.load()
    signatories = snapshots(curriculum)
    meetings = Meeting.objects.filter(
        curriculum_subject__curriculum=curriculum,
    ).select_related(
        'curriculum_subject',
        'instructor',
        'room',
    ).order_by('day', 'start_time')

    subjects = []
    total_units = 0
    hours_per_week = 0
    assignments = curriculum.curriculum_subjects.select_related('subject').all()
    preparations = preparation_count(assignments)
    for item in assignments:
        lec_units = item.copied_lec_units
        lab_units = item.copied_lab_units
        units = lec_units + lab_units
        total_units += units
        hours_per_week += item.required_minutes('LEC') + item.required_minutes('LAB')
        subjects.append({
            'code': effective_code(item),
            'title': item.copied_subject_title,
            'lecUnits': lec_units,
            'labUnits': lab_units,
            'units': units,
        })

    dto = {
        'schoolName': CTU_SCHOOL_NAME.upper(),
        'campus': settings.campus_name,
        'location': settings.school_address,
        'classType': curriculum.class_type.name,
        'semester': curriculum.semester.get_term_display(),
        'startsAt': _time_to_minutes(curriculum.class_type.starts_at),
        'endsAt': _time_to_minutes(curriculum.class_type.ends_at),
        'breakPeriods': [{'start': _time_to_minutes(b.start_time), 'end': _time_to_minutes(b.end_time)}
                         for b in curriculum.class_type.break_periods.all()],
        'schoolYear': curriculum.semester.school_year.name,
        'curriculum': curriculum.name,
        'major': curriculum.major,
        'students': curriculum.student_count,
        'adviser': str(curriculum.adviser),
        'assignment': curriculum.assignment,
        'subjects': subjects,
        'meetings': [
            {
                'day': meeting.day,
                'start': meeting.start_time.strftime('%H:%M'),
                'end': meeting.end_time.strftime('%H:%M'),
                'code': meeting.curriculum_subject.copied_subject_code,
                'component': meeting.component,
                'instructor': str(meeting.instructor),
                'room': str(meeting.room),
            }
            for meeting in meetings
        ],
        'signatories': signatories,
        'totalUnits': total_units,
        'hoursPerWeek': hours_per_week // 60 if hours_per_week % 60 == 0 else format_hours(hours_per_week),
        'preparations': preparations,
        'assets': {
            'ctu': _print_asset_data_uri('ctu_logo.png'),
            'bagong': _print_asset_data_uri('Bagong_Pilipinas.png'),
            'footer': _print_asset_data_uri('report_footer.png'),
        },
    }
    json_data = (
        json.dumps(dto, ensure_ascii=False)
        .replace('<', '\\u003C')
        .replace('>', '\\u003E')
        .replace('&', '\\u0026')
    )

    design_root = Path(__file__).resolve().parent
    css = (design_root / 'program-by-section.css').read_text(encoding='utf-8')
    css += (Path(__file__).with_name('program-print.css')).read_text(encoding='utf-8')
    js = (design_root / 'program-by-section.js').read_text(encoding='utf-8')
    js = js.split('// Illustrative fixtures for layout only.', 1)[0]
    js += '\n' + Path(__file__).with_name('program-fit.js').read_text(encoding='utf-8')
    html_template = (design_root / 'program-by-section.html').read_text(encoding='utf-8')
    html_template = re.sub(r'<link[^>]+>', '', html_template)
    html_template = re.sub(r'<script[^>]*>', '', html_template)
    html_template = re.sub(r'</script>', '', html_template)
    html_template = re.sub(r'<div class="preview-controls"[\s\S]*?</div>\s*', '', html_template, count=1)
    html_template = html_template.replace('src="assets/ctu_logo.png"', 'src=""')
    html_template = html_template.replace('src="assets/Bagong_Pilipinas.png"', 'src=""')
    html_template = html_template.replace('src="assets/report_footer.png"', 'src=""')
    html_template = html_template.replace('</head>', f'<style>{css}</style></head>')
    html_template = html_template.replace(
        '</body>',
        f'<script id="spa-print-data" type="application/json">{json_data}</script>'
        f'<script>{js}</script>'
        '<script>const printData=JSON.parse(document.getElementById("spa-print-data").textContent);'
        'renderSectionPrint(printData);</script></body>',
    )
    return html_template


@api_view(['GET'])
@permission_classes([IsCampusDirector])
def curriculum_print(request, curriculum_id):
    try:
        curriculum = Curriculum.objects.select_related(
            'semester',
            'semester__school_year',
            'class_type',
            'adviser',
        ).prefetch_related('curriculum_subjects').get(pk=curriculum_id, **_semester_filter(request))
    except Curriculum.DoesNotExist:
        return HttpResponse('Curriculum not found.', status=404, content_type='text/plain')
    preview = request.query_params.get('preview') == '1'
    html = _supplied_curriculum_print_html(curriculum)
    if preview:
        digest = _director_curriculum_data(curriculum)['schedule_digest']
        html = html.replace('<html ', f'<html data-schedule="{digest}" ', 1)
    response = HttpResponse(html, content_type='text/html')
    response['Cache-Control'] = 'private, no-store'
    if preview:
        response['X-Frame-Options'] = 'SAMEORIGIN'
        response['Content-Security-Policy'] = "frame-ancestors 'self'"
    return response


@api_view(['GET'])
@permission_classes([AllowAny])
def public_curriculum_print(request, curriculum_id):
    try:
        curriculum = Curriculum.objects.select_related(
            'semester',
            'semester__school_year',
            'class_type',
            'adviser',
        ).prefetch_related('curriculum_subjects').get(pk=curriculum_id, status='Published', **_semester_filter(request))
    except Curriculum.DoesNotExist:
        return HttpResponse('Published curriculum not found.', status=404, content_type='text/plain')
    return HttpResponse(_supplied_curriculum_print_html(curriculum), content_type='text/html')


def _assign_subject(curriculum, subject, instructors=None):
    instructors = instructors or {}
    rates = SchedulingSettings.load()
    return CurriculumSubject.objects.create(
        curriculum=curriculum, subject=subject,
        lec_instructor_id=instructors.get('lec_instructor') or None,
        lab_instructor_id=instructors.get('lab_instructor') or None,
        copied_lec_units=subject.lec_units, copied_lab_units=subject.lab_units,
        copied_lec_hours=Decimal(subject.lec_units * rates.lec_minutes_per_unit) / 60,
        copied_lab_hours=Decimal(subject.lab_units * rates.lab_minutes_per_unit) / 60,
        copied_subject_code=subject.code, copied_subject_title=subject.title,
    )


REMOVAL_SALT = 'curriculum-subject-removal'


def _review_removals(request, curriculum, selection, baseline, removed):
    ids = [item.pk for item in removed]
    if SharedTeachingSessionParticipant.objects.select_for_update().filter(curriculum_subject_id__in=ids).exists():
        return Response({'detail': 'Update the shared session before removing a participating subject.'}, status=409)
    meetings = list(Meeting.objects.select_for_update().filter(
        curriculum_subject_id__in=ids).order_by('pk'))
    if any(row.shared_session_id for row in meetings):
        return Response({'detail': 'Update the shared session before removing a participating subject.'}, status=409)
    counts = Counter(row.curriculum_subject_id for row in meetings)
    affected = [{
        'code': effective_code(item), 'title': item.copied_subject_title or item.subject.title,
        'meeting_count': counts[item.pk],
        'teacher_count': len({item.lec_instructor_id, item.lab_instructor_id} - {None}),
    } for item in removed]
    # Bind consent to the exact assignments and bookings, including edits that leave counts unchanged.
    review = [request.user.pk, curriculum.pk, curriculum.status, baseline, sorted(selection), affected,
              [[item.pk, item.lec_instructor_id, item.lab_instructor_id] for item in removed],
              [[m.pk, m.curriculum_subject_id, m.instructor_id, m.room_id, m.day, m.component,
                m.start_time.isoformat(), m.end_time.isoformat()] for m in meetings]]
    token = request.data.get('confirmation')
    if token:
        try:
            if isinstance(token, str) and signing.loads(token, salt=REMOVAL_SALT, max_age=600) == review:
                return None
        except signing.BadSignature:
            pass
        return Response({'detail': 'Removal details changed or expired. Confirm subjects again to review.'}, status=409)
    return Response({'detail': 'Review subject removals.', 'removals': affected, 'published': curriculum.status == 'Published',
                     'confirmation': signing.dumps(review, salt=REMOVAL_SALT, compress=True)}, status=409)


@api_view(['PUT'])
@permission_classes([IsCampusDirector])
@managed_write
def curriculum_subject_sync(request, curriculum_id):
    data = request.data
    if not isinstance(data, dict):
        return Response({'detail': 'Expected a subject selection.'}, status=400)
    ids = data.get('subject_ids')
    expected = data.get('assignments')
    if (not isinstance(ids, list) or not ids or any(type(pk) is not int or not 0 < pk < 2**63 for pk in ids)
            or len(set(ids)) != len(ids)):
        return Response({'detail': 'Select one or more distinct, valid subject IDs.'}, status=400)
    if not isinstance(expected, list) or any(
        not isinstance(pair, list) or len(pair) != 2 or any(type(pk) is not int for pk in pair)
        for pair in expected
    ):
        return Response({'detail': 'The original curriculum assignments are required.'}, status=400)
    try:
        with transaction.atomic():
            curriculum = get_object_or_404(Curriculum.objects.select_for_update(), pk=curriculum_id)
            items = list(CurriculumSubject.objects.select_for_update().select_related('subject').filter(
                curriculum=curriculum).order_by('pk'))
            baseline = [[item.pk, item.subject_id] for item in items]
            current = {item.subject_id for item in items}
            selection = set(ids)
            if selection != current:
                if sorted(expected) != baseline:
                    return Response({'detail': 'Assignments changed. Reopen this curriculum before saving.'}, status=409)
                additions = list(Subject.objects.select_for_update().filter(
                    pk__in=selection - current, is_active=True).order_by('pk'))
                if len(additions) != len(selection - current):
                    return Response({'detail': 'A selected subject is inactive or no longer available.'}, status=400)
                removed = [item for item in items if item.subject_id not in selection]
                if curriculum.status == 'Published' and (
                    any(subject.hours_per_week for subject in additions)
                    or any(not _component_hours_match(item, item.meetings.all())
                           for item in items if item.subject_id in selection)
                ):
                    return Response({'detail': 'This selection would leave a published schedule incomplete.'}, status=409)
                if removed:
                    review = _review_removals(request, curriculum, selection, baseline, removed)
                    if review is not None:
                        return review
                    CurriculumSubject.objects.filter(pk__in=[item.pk for item in removed]).delete()
                for subject in additions:
                    _assign_subject(curriculum, subject)
            result = _director_curriculum_data(curriculum)
    except IntegrityError:
        return Response({'detail': 'The selection could not be saved. Reopen the curriculum and retry.'}, status=409)
    return Response(result)


@api_view(['GET', 'POST'])
@permission_classes([IsCampusDirector])
@managed_write
def curriculum_subject_list_create(request, curriculum_id):
    try:
        curriculum = Curriculum.objects.get(pk=curriculum_id)
    except Curriculum.DoesNotExist:
        return Response({'detail': 'Curriculum not found.'}, status=404)
    if request.method == 'GET':
        subjects = CurriculumSubject.objects.filter(curriculum=curriculum).select_related('subject')
        return Response(CurriculumSubjectSerializer(subjects, many=True).data)
    with transaction.atomic():
        curriculum = Curriculum.objects.select_for_update().get(pk=curriculum_id)
        try:
            subject = Subject.objects.select_for_update().get(pk=request.data.get('subject'), is_active=True)
        except (Subject.DoesNotExist, ValueError, TypeError):
            return Response({'subject': ['Active subject not found.']}, status=400)
        if CurriculumSubject.objects.filter(curriculum=curriculum, subject=subject).exists():
            return Response({'subject': ['Subject is already selected for this curriculum.']}, status=400)
        curriculum_subject = _assign_subject(curriculum, subject, request.data)
        _update_status_after_edit(curriculum)
    return Response(CurriculumSubjectSerializer(curriculum_subject).data, status=201)


@api_view(['GET', 'PATCH', 'DELETE'])
@permission_classes([IsCampusDirector])
@transaction.atomic
@managed_write
def curriculum_subject_detail(request, item_id):
    try:
        item = CurriculumSubject.objects.select_for_update().select_related('subject', 'curriculum').get(pk=item_id)
    except CurriculumSubject.DoesNotExist:
        return Response({'detail': 'Curriculum subject not found.'}, status=404)
    if request.method == 'GET':
        return Response(CurriculumSubjectSerializer(item).data)
    changes_snapshot = any(key in request.data for key in CurriculumSubjectSerializer.Meta.read_only_fields)
    if SharedTeachingSessionParticipant.objects.filter(curriculum_subject=item).exists() or item.meetings.filter(shared_session__isnull=False).exists():
        if request.method == 'DELETE' or changes_snapshot:
            return Response({'detail': 'Update the shared session before changing this subject.'}, status=409)
    if request.method == 'DELETE':
        if (item.curriculum.status == 'Published' or item.lec_instructor_id or item.lab_instructor_id
                or item.meetings.exists() or 'confirmation' in request.data):
            assignments = item.curriculum.curriculum_subjects.order_by('pk')
            baseline = [[row.pk, row.subject_id] for row in assignments]
            remaining = [subject_id for pk, subject_id in baseline if pk != item.pk]
            review = _review_removals(request, item.curriculum, remaining, baseline, [item])
            if review is not None:
                return review
        item.delete()
        _update_status_after_edit(item.curriculum)
        return Response(status=204)
    if changes_snapshot:
        return Response({'detail': 'The selected subject and its copied units and hours are read-only.'}, status=400)
    serializer = CurriculumSubjectSerializer(item, data=request.data, partial=True)
    serializer.is_valid(raise_exception=True)
    saved = serializer.save()
    _update_status_after_edit(item.curriculum)
    return Response(CurriculumSubjectSerializer(saved).data)


def _time_to_minutes(value):
    if isinstance(value, str):
        parsed = datetime.strptime(value, '%H:%M').time()
        return parsed.hour * 60 + parsed.minute
    return value.hour * 60 + value.minute


def _minutes_to_time(minutes):
    hour, minute = divmod(minutes, 60)
    return f'{hour:02d}:{minute:02d}:00'


def _overlap(start_a, end_a, start_b, end_b):
    return start_a < end_b and end_a > start_b


def _meeting_minutes(meeting):
    return _time_to_minutes(meeting.end_time) - _time_to_minutes(meeting.start_time)


def _scheduled_minutes(curriculum_subject, component, exclude_id=None):
    meetings = Meeting.objects.filter(
        curriculum_subject=curriculum_subject,
        component=component,
    )
    if exclude_id:
        meetings = meetings.exclude(pk=exclude_id)
    return sum(_meeting_minutes(m) for m in meetings)


def _component_balances(item, rows):
    return {
        component: item.required_minutes(component) - sum(_meeting_minutes(m) for m in rows if m.component == component)
        for component in ('LEC', 'LAB')
    }


def _component_hours_match(item, rows):
    return not any(_component_balances(item, rows).values())


def _curriculum_is_complete(curriculum):
    subjects = curriculum.curriculum_subjects.all()
    if not subjects.exists():
        return False
    shift = curriculum.class_type
    for item in subjects:
        totals = {'LEC': 0, 'LAB': 0}
        for meeting in item.meetings.all():
            if (meeting.day not in dict(Meeting.DAY_CHOICES) or meeting.component not in totals
                    or not shift.starts_at <= meeting.start_time < meeting.end_time <= shift.ends_at):
                return False
            totals[meeting.component] += _time_to_minutes(meeting.end_time) - _time_to_minutes(meeting.start_time)
        if totals != {component: item.required_minutes(component) for component in totals}:
            return False
    return True


def _update_status_after_edit(curriculum):
    if curriculum.status == 'Published' and not _curriculum_is_complete(curriculum):
        curriculum.status = 'Draft'
        curriculum.save(update_fields=['status'])


SESSION_FIELDS = ('instructor_id', 'day', 'component', 'start_time', 'end_time')


def _matches_session(meeting, session, participant):
    return (
        participant is not None
        and session.authorization_status == 'Authorized'
        and meeting.shared_session_id == participant.shared_session_id == session.pk
        and meeting.curriculum_subject_id == participant.curriculum_subject_id
        and meeting.curriculum_subject.curriculum_id == participant.curriculum_id
        and participant.component == session.component
        and ((session.session_type == 'combined' and participant.assigned_room_id is None
              and meeting.room_id == session.room_id)
             or (session.session_type == 'rotating' and session.room_id is None
                 and meeting.room_id == participant.assigned_room_id))
        and all(getattr(meeting, field) == getattr(session, field) for field in SESSION_FIELDS)
    )


def _authorized_shared_overlap(left, right):
    if (not left.shared_session_id or left.shared_session_id != right.shared_session_id
            or left.curriculum_subject_id == right.curriculum_subject_id
            or left.curriculum_subject.curriculum_id == right.curriculum_subject.curriculum_id
            or left.curriculum_subject.curriculum.semester_id != right.curriculum_subject.curriculum.semester_id):
        return False
    session = SharedTeachingSession.objects.filter(pk=left.shared_session_id, authorization_status='Authorized').first()
    if session is None:
        return False
    participants = {p.curriculum_subject_id: p for p in session.participants.all()}
    return all(_matches_session(m, session, participants.get(m.curriculum_subject_id))
               for m in (left, right))


def _booking_error(meeting, periods=None):
    bounds = meeting.curriculum_subject.curriculum.class_type
    start, end = meeting.start_time, meeting.end_time
    if meeting.day not in dict(Meeting.DAY_CHOICES) or meeting.component not in dict(Meeting.COMPONENT_CHOICES):
        return 'Invalid meeting day or component.'
    if getattr(meeting, 'blocked', False):
        return 'The room or instructor is unavailable.'
    if not meeting.instructor.is_active:
        return f'{meeting.instructor} is inactive.'
    if not meeting.room.is_active:
        return f'{meeting.room} is inactive.'
    if start.second or end.second or start.microsecond or end.microsecond:
        return 'Use whole minutes for meeting times.'
    if not bounds.starts_at <= start < end <= bounds.ends_at:
        return f'Meeting must be within {bounds.name} hours.'
    error = break_overlap_error(start, end, bounds.pk, periods)
    if error:
        return error
    if _meeting_minutes(meeting) < MIN_MEETING_MINUTES:
        return MIN_DURATION_ERROR
    return ''


def _invalid_assignments(meetings):
    """Check whole semesters in memory so external bookings also affect a folder."""
    invalid = {}
    groups = defaultdict(list)
    resources = defaultdict(list)
    breaks = defaultdict(list)
    for period in BreakPeriod.objects.all():
        breaks[period.class_type_id].append(period)
    for meeting in meetings:
        section = meeting.curriculum_subject.curriculum
        error = _booking_error(meeting, breaks[section.class_type_id])
        if error:
            invalid[meeting.curriculum_subject_id] = error
        if meeting.shared_session_id:
            groups[meeting.shared_session_id].append(meeting)
        for kind, key in [('teacher', meeting.instructor_id), ('room', meeting.room_id), ('section', section.pk)]:
            resources[section.semester_id, meeting.day, kind, key].append(meeting)

    # A group only exempts its own matching participant meetings from overlaps.
    authorized = set()
    for session_id, rows in groups.items():
        session = rows[0].shared_session
        members = {p.curriculum_subject_id: p for p in session.participants.all()}
        sections = [m.curriculum_subject.curriculum for m in rows]
        if (len(rows) >= 2 and len(rows) == len(members)
                and len({s.pk for s in sections}) == len(rows)
                and len({s.semester_id for s in sections}) == 1
                and (session.session_type != 'rotating' or len({m.room_id for m in rows}) == len(rows))
                and all(_matches_session(m, session, members.get(m.curriculum_subject_id)) for m in rows)):
            authorized.add(session_id)
        else:
            for key in set(members) | {m.curriculum_subject_id for m in rows}:
                invalid[key] = 'Shared session authorization or participant records are invalid.'

    for (_, _, kind, _), bookings in resources.items():
        active = []
        for row in sorted(bookings, key=lambda m: m.start_time):
            active = [m for m in active if m.end_time > row.start_time]
            for other in active:
                if row.shared_session_id in authorized and row.shared_session_id == other.shared_session_id:
                    continue
                if _overlap(row.start_time, row.end_time, other.start_time, other.end_time):
                    for booking in (row, other):
                        invalid.setdefault(booking.curriculum_subject_id, f'{kind.capitalize()} conflict on {row.day}.')
            active.append(row)
    return invalid


def _readiness_curricula(**scope):
    """Load complete semester populations, then attach read-only scheduling metrics."""
    restrictions = UnavailablePeriod.objects.filter(
        Q(teacher_id=models.OuterRef('instructor_id')) | Q(room_id=models.OuterRef('room_id')),
        semester_id=models.OuterRef('curriculum_subject__curriculum__semester_id'),
        day=models.OuterRef('day'), start_time__lt=models.OuterRef('end_time'), end_time__gt=models.OuterRef('start_time'),
    )
    bookings = Meeting.objects.annotate(blocked=models.Exists(restrictions)).select_related(
        'room', 'instructor', 'shared_session').prefetch_related(
        'shared_session__participants')
    curricula = list(Curriculum.objects.filter(**scope).select_related('class_type', 'semester__school_year', 'adviser').prefetch_related(
        models.Prefetch('curriculum_subjects', queryset=CurriculumSubject.objects.select_related('subject')),
        models.Prefetch('curriculum_subjects__meetings', queryset=bookings)))
    invalid = _invalid_assignments(
        meeting for section in curricula for item in section.curriculum_subjects.all()
        for meeting in item.meetings.all()
    )
    for section in curricula:
        items = section.curriculum_subjects.all()
        section.subject_count = len(items)
        section.scheduled_subject_count = 0
        has_meetings = False
        satisfied = bool(items)
        for item in items:
            rows = item.meetings.all()
            has_meetings |= bool(rows)
            balances = _component_balances(item, rows)
            item.schedule_error = ''
            if item.pk in invalid:
                item.schedule_error = invalid[item.pk]
            elif any(value < 0 for value in balances.values()):
                item.schedule_error = 'Scheduled time exceeds the required hours for a component.'
            if item.schedule_error or any(balances.values()):
                satisfied = False
            if not item.copied_lec_hours and not item.copied_lab_hours:
                item.schedule_error = 'No required hours are recorded. Review the subject requirements.'
            if item.schedule_error:
                item.schedule_state = 'invalid'
            elif not rows:
                item.schedule_state = 'empty'
            elif any(balances.values()):
                item.schedule_state = 'partial'
            else:
                item.schedule_state = 'complete'
                section.scheduled_subject_count += 1
        section.schedule_state = 'empty' if not has_meetings else 'complete' if satisfied else 'partial'
    return curricula


def _needs_schedule_counts(**scope):
    return Counter(c.semester.school_year_id for c in _readiness_curricula(**scope)
                   if c.schedule_state in ('empty', 'partial'))


def _director_curriculum_data(curriculum):
    # Include the other sections for teacher and room conflicts.
    sections = _readiness_curricula(semester_id=curriculum.semester_id)
    section = next(row for row in sections if row.pk == curriculum.pk)
    data = CurriculumSerializer(section).data
    data['adviser_name'] = str(section.adviser)
    data['school_year_name'] = section.semester.school_year.name
    data['semester_term'] = section.semester.term
    data['semester_label'] = section.semester.get_term_display()
    data['class_type_name'] = section.class_type.name
    # Reuse the same semester snapshot used for conflict and authorization checks.
    participants = defaultdict(list)
    for other in sections:
        for assignment in other.curriculum_subjects.all():
            for meeting in assignment.meetings.all():
                if meeting.shared_session_id:
                    participants[meeting.shared_session_id].append({
                        'id': assignment.pk, 'section': other.name, 'room': meeting.room.name,
                        'code': effective_code(assignment), 'component': meeting.component,
                    })
    data['schedule_ready'] = (section.schedule_state == 'complete'
                              and section.subject_count == section.scheduled_subject_count)
    days = {day: index for index, (day, _) in enumerate(Meeting.DAY_CHOICES)}
    for item, row in zip(section.curriculum_subjects.all(), data['curriculum_subjects']):
        ordered = sorted(item.meetings.all(), key=lambda m: (days.get(m.day, 7), m.start_time, m.pk))
        row.update(schedule_state=item.schedule_state, schedule_error=item.schedule_error,
                   meetings=ChecklistMeetingSerializer(ordered, many=True).data)
        for booking in row['meetings']:
            if booking['shared_session']:
                booking['shared_participants'] = sorted(
                    participants[booking['shared_session']], key=lambda participant: participant['id'])
    # Bind the preview and conditional publication to the same saved checklist.
    data['schedule_digest'] = hashlib.sha256(json.dumps(data, sort_keys=True).encode()).hexdigest()
    return data


def _requires_group_edit(meeting):
    if meeting.shared_session_id:
        return True
    # Pre-0006 rows have no reliable link. Block possible legacy matches for review,
    # without inferring membership or granting them a conflict exemption.
    return SharedTeachingSessionParticipant.objects.filter(
        curriculum_subject_id=meeting.curriculum_subject_id, component=meeting.component,
        shared_session__instructor_id=meeting.instructor_id, shared_session__room_id=meeting.room_id,
        shared_session__day=meeting.day, shared_session__start_time=meeting.start_time,
        shared_session__end_time=meeting.end_time, shared_session__meetings__isnull=True,
    ).exists()


def _meeting_conflict(meeting_data, exclude_id=None, replacing_session=None, conversions=()):
    semester = meeting_data.curriculum_subject.curriculum.semester
    candidates = Meeting.objects.filter(
        curriculum_subject__curriculum__semester=semester,
        day=meeting_data.day,
    )
    if replacing_session is not None:
        candidates = candidates.exclude(shared_session=replacing_session)
    if conversions:
        candidates = candidates.exclude(pk__in=conversions)
    if exclude_id:
        candidates = candidates.exclude(pk=exclude_id)
    start = _time_to_minutes(meeting_data.start_time)
    end = _time_to_minutes(meeting_data.end_time)
    for existing in candidates:
        existing_start = _time_to_minutes(existing.start_time)
        existing_end = _time_to_minutes(existing.end_time)
        if not _overlap(start, end, existing_start, existing_end):
            continue
        shares_teacher = existing.instructor_id == meeting_data.instructor_id
        shares_room = existing.room_id == meeting_data.room_id
        shares_curriculum = (
            existing.curriculum_subject.curriculum_id
            == meeting_data.curriculum_subject.curriculum_id
        )
        if _authorized_shared_overlap(meeting_data, existing):
            continue
        if shares_teacher or shares_room or shares_curriculum:
            return existing, (
                'Teacher conflict'
                if shares_teacher
                else 'Room conflict'
                if shares_room
                else 'Curriculum conflict'
            )
    return None, None


def _parse_meeting_payload(data, curriculum_subject, meeting=None, *, replacing_session=None, conversions=()):
    room_id = data.get('room', meeting.room_id if meeting else None)
    instructor_id = data.get(
        'instructor',
        meeting.instructor_id if meeting else None,
    )
    component = data.get('component', meeting.component if meeting else None)
    day = data.get('day', meeting.day if meeting else None)
    start_value = data.get(
        'start_time',
        meeting.start_time.strftime('%H:%M') if meeting else None,
    )
    duration_minutes = data.get('duration_minutes')
    in_hours = duration_minutes is None and data.get('length_hours') is not None
    if in_hours:
        duration_minutes = data['length_hours']
    if duration_minutes is None and meeting:
        duration_minutes = (
            _time_to_minutes(meeting.end_time)
            - _time_to_minutes(meeting.start_time)
        )
    if not all([room_id, instructor_id, component, day, start_value]):
        return None, 'room, instructor, component, day and start_time are required.'
    if not isinstance(day, str) or day not in dict(Meeting.DAY_CHOICES):
        return None, 'Choose a day from Monday through Sunday.'
    try:
        minutes = Decimal(str(duration_minutes))
        if in_hours:
            minutes *= 60
        if not minutes.is_finite() or minutes != minutes.to_integral_value():
            return None, 'Duration must be a whole number of minutes.'
        if minutes >= 1440:
            return None, 'Meeting must end within the same day.'
        if minutes < MIN_MEETING_MINUTES:
            return None, MIN_DURATION_ERROR
        duration_minutes = int(minutes)
        start_minutes = _time_to_minutes(str(start_value))
    except (TypeError, ValueError, DecimalException):
        return None, 'duration_minutes and start_time must be valid.'
    start_time = datetime.strptime(str(start_value), '%H:%M').time()
    end_minutes = start_minutes + duration_minutes
    if end_minutes >= 1440:
        return None, 'Meeting must end within the same day.'
    end_time = datetime.strptime(_minutes_to_time(end_minutes), '%H:%M:%S').time()
    try:
        room = Room.objects.select_for_update().get(pk=room_id, is_active=True)
        instructor = Teacher.objects.select_for_update().get(pk=instructor_id, is_active=True)
    except (Room.DoesNotExist, Teacher.DoesNotExist):
        return None, 'Active room or instructor not found.'
    curriculum = Curriculum.objects.select_for_update().select_related('class_type').get(pk=curriculum_subject.curriculum_id)
    class_start = _time_to_minutes(curriculum.class_type.starts_at)
    class_end = _time_to_minutes(curriculum.class_type.ends_at)
    if start_minutes < class_start or end_minutes > class_end:
        return None, f'Meeting must be within {curriculum.class_type.name} hours.'
    error = break_overlap_error(start_time, end_time, curriculum.class_type_id)
    if error:
        return None, error
    if component not in ('LEC', 'LAB'):
        return None, 'component must be LEC or LAB.'
    remaining = curriculum_subject.required_minutes(component)
    scheduled = _scheduled_minutes(
        curriculum_subject,
        component,
        exclude_id=meeting.id if meeting else None,
    )
    if scheduled + duration_minutes > remaining:
        return None, f'Meeting exceeds remaining {component} hours.'
    meeting_data = Meeting(
        pk=meeting.pk if meeting else None,
        curriculum_subject=curriculum_subject,
        instructor=instructor,
        room=room,
        component=component,
        day=day,
        start_time=start_time,
        end_time=end_time,
    )
    if UnavailablePeriod.objects.filter(
        Q(teacher=instructor) | Q(room=room), semester_id=curriculum.semester_id,
        day=day, start_time__lt=end_time, end_time__gt=start_time,
    ).exists():
        return None, 'The room or instructor is marked unavailable at that time.'
    conflict, reason = _meeting_conflict(
        meeting_data, exclude_id=meeting.id if meeting else None, replacing_session=replacing_session,
        conversions=conversions,
    )
    if conflict:
        item = conflict.curriculum_subject
        return None, (
            f'{reason}: {conflict.instructor}, {conflict.room}, {item.curriculum.name}, '
            f'{item.copied_subject_code} ({conflict.component}), {conflict.day} '
            f'{conflict.start_time:%H:%M}–{conflict.end_time:%H:%M}.'
        )
    return meeting_data, None


@api_view(['GET'])
@permission_classes([IsCampusDirector])
def meeting_availability(request, curriculum_subject_id):
    item = get_object_or_404(
        CurriculumSubject.objects.select_related('curriculum__class_type'), pk=curriculum_subject_id,
    )
    section = item.curriculum
    resources = Q(curriculum_subject__curriculum_id=section.pk)
    ids = {}
    for field in ('instructor', 'room', 'editing'):
        value = request.query_params.get(field)
        if value:
            if not re.fullmatch(r'[1-9][0-9]{0,17}', value):
                raise ValidationError({'detail': f'Invalid {field} ID.'})
            ids[field] = int(value)
    if 'instructor' in ids:
        resources |= Q(instructor_id=ids['instructor'])
    if 'room' in ids:
        resources |= Q(room_id=ids['room'])
    meetings = Meeting.objects.filter(
        resources, curriculum_subject__curriculum__semester_id=section.semester_id,
    ).select_related('curriculum_subject__curriculum', 'instructor', 'room', 'shared_session')
    editing = None
    if 'editing' in ids:
        editing = get_object_or_404(meetings, pk=ids['editing'], curriculum_subject=item)
        meetings = meetings.exclude(pk=editing.pk)

    bookings = []
    limits = Q(pk__in=[])
    if 'instructor' in ids:
        limits |= Q(teacher_id=ids['instructor'])
    if 'room' in ids:
        limits |= Q(room_id=ids['room'])
    for period in UnavailablePeriod.objects.filter(limits, semester=section.semester).select_related('teacher', 'room'):
        bookings.append({
            'id': -period.pk, 'unavailable': True, 'instructor': period.teacher_id,
            'teacher': str(period.teacher or ''), 'room': period.room_id, 'room_name': str(period.room or ''),
            'code': 'Unavailable', 'component': '', 'section_name': 'Unavailable', 'day': period.day,
            'title': 'Weekly restriction', 'status': 'Blocked',
            'start': _time_to_minutes(period.start_time), 'end': _time_to_minutes(period.end_time),
        })
    for meeting in meetings.order_by('start_time', 'pk'):
        if editing and _authorized_shared_overlap(editing, meeting):
            continue
        subject = meeting.curriculum_subject
        bookings.append({
            'curriculum_subject': subject.pk, 'shared_session': meeting.shared_session_id,
            'session_type': meeting.shared_session.session_type if meeting.shared_session_id else None,
            'id': meeting.pk, 'instructor': meeting.instructor_id, 'teacher': str(meeting.instructor),
            'room': meeting.room_id, 'room_name': meeting.room.name,
            'section': subject.curriculum_id, 'section_name': subject.curriculum.name,
            'status': subject.curriculum.status, 'code': subject.copied_subject_code,
            'title': subject.copied_subject_title, 'component': meeting.component, 'day': meeting.day,
            'start': _time_to_minutes(meeting.start_time), 'end': _time_to_minutes(meeting.end_time),
        })
    return Response({
        'section': section.pk, 'start': _time_to_minutes(section.class_type.starts_at),
        'end': _time_to_minutes(section.class_type.ends_at), 'bookings': bookings,
        'breaks': [{'name': p.break_name, 'start': _time_to_minutes(p.start_time), 'end': _time_to_minutes(p.end_time)}
                   for p in section.class_type.break_periods.all()],
    }, headers={'Cache-Control': 'private, no-store'})


@api_view(['GET', 'POST'])
@permission_classes([IsCampusDirector])
@managed_write
def curriculum_subject_meeting_list_create(request, curriculum_subject_id):
    try:
        curriculum_subject = CurriculumSubject.objects.select_related(
            'curriculum',
            'subject',
            'curriculum__semester',
            'curriculum__class_type',
        ).get(pk=curriculum_subject_id)
    except CurriculumSubject.DoesNotExist:
        return Response({'detail': 'Curriculum subject not found.'}, status=404)
    if request.method == 'GET':
        meetings = Meeting.objects.filter(curriculum_subject=curriculum_subject).order_by('day', 'start_time')
        return Response(MeetingSerializer(meetings, many=True).data)
    with transaction.atomic():
        curriculum_subject = CurriculumSubject.objects.select_for_update().select_related('curriculum').get(pk=curriculum_subject_id)
        meeting, error = _parse_meeting_payload(request.data, curriculum_subject)
        if error:
            return Response({'detail': error}, status=400)
        meeting.save()
        _update_status_after_edit(curriculum_subject.curriculum)
    return Response(MeetingSerializer(meeting).data, status=201)


@api_view(['GET', 'PATCH', 'DELETE'])
@permission_classes([IsCampusDirector])
@managed_write
def meeting_detail(request, meeting_id):
    try:
        meeting = Meeting.objects.select_related(
            'curriculum_subject',
            'curriculum_subject__curriculum',
            'curriculum_subject__curriculum__semester',
            'curriculum_subject__curriculum__class_type',
        ).get(pk=meeting_id)
    except Meeting.DoesNotExist:
        return Response({'detail': 'Meeting not found.'}, status=404)
    if request.method == 'GET':
        return Response(MeetingSerializer(meeting).data)
    if request.method == 'DELETE':
        with transaction.atomic():
            meeting = Meeting.objects.select_for_update().get(pk=meeting_id)
            if _requires_group_edit(meeting):
                return Response({'detail': 'Use the shared session or review legacy links.'}, status=409)
            curriculum = meeting.curriculum_subject.curriculum
            meeting.delete()
            _update_status_after_edit(curriculum)
        return Response(status=204)
    with transaction.atomic():
        meeting = Meeting.objects.select_for_update().select_related(
            'curriculum_subject',
            'curriculum_subject__curriculum',
            'curriculum_subject__curriculum__semester',
            'curriculum_subject__curriculum__class_type',
        ).get(pk=meeting_id)
        if _requires_group_edit(meeting):
            return Response({'detail': 'Use the shared session or review legacy links.'}, status=409)
        updated, error = _parse_meeting_payload(request.data, meeting.curriculum_subject, meeting=meeting)
        if error:
            return Response({'detail': error}, status=400)
        for field in ('instructor', 'room', 'component', 'day', 'start_time', 'end_time'):
            setattr(meeting, field, getattr(updated, field))
        meeting.save()
        _update_status_after_edit(meeting.curriculum_subject.curriculum)
    return Response(MeetingSerializer(meeting).data)


@api_view(['GET', 'POST'])
@permission_classes([IsCampusDirector])
@managed_write
def shared_teaching_session_list_create(request):
    if request.method == 'GET':
        sessions = SharedTeachingSession.objects.select_related('instructor', 'room').prefetch_related('participants')
        return Response(SharedTeachingSessionSerializer(sessions, many=True).data)
    return _confirm_group(request, None)


def _locked_group(session):
    participants = {p.curriculum_subject_id: p for p in session.participants.select_for_update()}
    meetings = {m.curriculum_subject_id: m for m in session.meetings.select_for_update()
                .select_related('curriculum_subject__curriculum').order_by('curriculum_subject_id')}
    if (not meetings or meetings.keys() != participants.keys()
            or len({m.curriculum_subject.curriculum.semester_id for m in meetings.values()}) != 1
            or any(not _matches_session(m, session, participants[key]) for key, m in meetings.items())):
        raise ValidationError({'detail': 'Unlinked or inconsistent session. Review the records before changing it.'})
    return participants, meetings


@api_view(['GET', 'PATCH', 'DELETE'])
@permission_classes([IsCampusDirector])
@managed_write
def shared_session_detail(request, session_id):
    if request.method == 'GET':
        session = get_object_or_404(SharedTeachingSession, pk=session_id)
        return Response(SharedTeachingSessionSerializer(session).data)
    return _confirm_group(request, session_id)


def _group_error(message):
    raise ValidationError({'detail': message})


def _assignment(meeting):
    item = meeting.curriculum_subject
    return {
        'meeting': meeting.pk, 'curriculum_subject': item.pk, 'section_id': item.curriculum_id,
        'section': item.curriculum.name, 'semester': item.curriculum.semester_id,
        'code': effective_code(item), 'title': item.copied_subject_title or item.subject.title,
        'component': meeting.component, 'status': item.curriculum.status,
        'room': meeting.room_id, 'room_name': meeting.room.name, 'teacher': str(meeting.instructor),
        'instructor': meeting.instructor_id, 'day': meeting.day,
        'start': meeting.start_time.strftime('%H:%M'), 'end': meeting.end_time.strftime('%H:%M'),
    }


def _proposed_group(payload, session, existing):
    serializer = SharedSessionInput(data=payload)
    serializer.is_valid(raise_exception=True)
    values = serializer.validated_data
    rows = values.pop('participants')
    by_subject = {row['curriculum_subject']: row for row in rows}
    if len(by_subject) != len(rows):
        _group_error('Duplicate curriculum subject in shared session.')
    if not session and len(rows) < 2:
        _group_error('Select at least two different sections.')
    if any(row.get('component', values['component']) != values['component'] for row in rows):
        _group_error('Every participant must match the session component.')
    rotating = values['session_type'] == 'rotating'
    if rotating:
        if values.get('room') or len({r.get('room') for r in rows if r.get('room')}) != len(rows):
            _group_error('Assign a different classroom to every rotating section.')
    elif not values.get('room') or any(r.get('room', values['room']) != values['room'] for r in rows):
        _group_error('Combined sections must use the same classroom.')

    subjects = list(CurriculumSubject.objects.select_for_update().select_related(
        'curriculum__class_type', 'curriculum__semester',
    ).filter(pk__in=by_subject).order_by('pk'))
    if len(subjects) != len(rows):
        _group_error('Curriculum subject not found.')
    if len({item.curriculum_id for item in subjects}) != len(rows):
        _group_error('Choose each participating section only once.')
    semesters = {m.curriculum_subject.curriculum.semester_id for m in existing.values()}
    if len(semesters | {item.curriculum.semester_id for item in subjects}) != 1:
        _group_error('Participants must belong to the same semester.')

    # The edited independent row may move to an exact existing booking. All
    # stationary sources must already match. No client conflict exclusion list.
    editing = [row for row in rows if 'editing' in row]
    if editing and (len(editing) != 1 or 'meeting' in editing[0]
                    or not (session or any('meeting' in row for row in rows))):
        _group_error('Select one independent meeting to move into an existing booking.')
    conversions = {}
    for item in subjects:
        row = by_subject[item.pk]
        source = row.get('meeting', row.get('editing'))
        if not source:
            continue
        old = Meeting.objects.select_for_update().filter(pk=source, curriculum_subject=item).first()
        if not old or item.pk in existing or _requires_group_edit(old):
            _group_error('The selected independent meeting is unavailable.')
        if 'editing' in row:
            conversions[item.pk] = old
            continue
        if (old.instructor_id != values['instructor'] or old.day != values['day']
                or old.component != values['component'] or old.start_time != values['start_time']
                or old.room_id != row.get('room', values.get('room'))
                or _time_to_minutes(old.end_time) - _time_to_minutes(old.start_time) != values['duration_minutes']):
            _group_error('Only an exact independent booking can be converted. Refresh the schedule.')
        conversions[item.pk] = old

    values['start_time'] = values['start_time'].strftime('%H:%M')
    conversion_ids = [m.pk for m in conversions.values()]
    proposed = []
    for item in subjects:
        if rotating:
            values['room'] = by_subject[item.pk]['room']
        meeting, error = _parse_meeting_payload(
            values, item, existing.get(item.pk) or conversions.get(item.pk),
            replacing_session=session, conversions=conversion_ids,
        )
        if error:
            _group_error(f'{item.curriculum.name} · {item.copied_subject_code} — {error}')
        proposed.append(meeting)
    return proposed, conversions


def _review_group(payload, session_id, method):
    session, participants, existing = None, {}, {}
    if session_id:
        session = get_object_or_404(SharedTeachingSession.objects.select_for_update(), pk=session_id)
        participants, existing = _locked_group(session)
    proposed, conversions = [], {}
    if method == 'DELETE':
        action = 'delete'
    else:
        proposed, conversions = _proposed_group(payload, session, existing)
        action = ('dissolve' if len(proposed) == 1 else 'edit') if session else (
            'convert' if conversions else 'create')
    review = {
        'action': action, 'session_id': session_id,
        'version': SharedSessionAuthorization.objects.filter(session_id=session_id).count() if session else 0,
        'previous_type': session.session_type if session else None,
        'session_type': payload.get('session_type') if len(proposed) > 1 else None,
        'before': [_assignment(m) for m in [*existing.values(), *conversions.values()]],
        'after': [_assignment(m) for m in proposed],
    }
    return review, session, participants, existing, proposed


GROUP_SALT = 'core.shared-session.review'


@api_view(['POST'])
@permission_classes([IsCampusDirector])
@transaction.atomic
def shared_session_preview(request):
    if not isinstance(request.data, dict):
        _group_error('Expected a proposal.')
    session_id = request.data.get('session_id')
    if session_id is not None and (type(session_id) is not int or session_id <= 0):
        _group_error('Invalid shared session.')
    method = 'PATCH' if session_id else 'POST'
    if request.data.get('delete'):
        if not session_id:
            _group_error('Select a session to delete.')
        method = 'DELETE'
    review, *_ = _review_group(request.data, session_id, method)
    token = signing.dumps([request.user.pk, method, request.data, review], salt=GROUP_SALT, compress=True)
    return Response({'review': review, 'confirmation': token}, headers={'Cache-Control': 'no-store'})


@transaction.atomic
def _confirm_group(request, session_id):
    if (not isinstance(request.data, dict) or set(request.data) != {'confirmation'}
            or not isinstance(request.data.get('confirmation'), str)):
        _group_error('Review the exact proposal and confirm it first.')
    try:
        director, method, payload, expected = signing.loads(
            request.data['confirmation'], salt=GROUP_SALT, max_age=600,
        )
    except signing.BadSignature:
        _group_error('Invalid or expired confirmation. Review the schedule again.')
    if director != request.user.pk or method != request.method or expected['session_id'] != session_id:
        _group_error('Confirmation does not match this operation.')
    review, session, participants, existing, proposed = _review_group(payload, session_id, method)
    if review != expected:
        _group_error('The schedule changed. Review it again before confirming.')

    affected = {m.curriculum_subject.curriculum for m in [*existing.values(), *proposed]}
    for section in affected:
        editable(section.semester.school_year)
    if len(proposed) > 1:
        session = session or SharedTeachingSession()
        session.session_type = review['session_type']
        session.room_id = proposed[0].room_id if session.session_type == 'combined' else None
        for field in SESSION_FIELDS:
            setattr(session, field, getattr(proposed[0], field))
        session.save()
        session_id = session.pk
    retained = {m.curriculum_subject_id for m in proposed}
    if existing:
        session.meetings.exclude(curriculum_subject_id__in=retained).delete()
        session.participants.exclude(curriculum_subject_id__in=retained).delete()
        # Clear overrides before exchanging two occupied rooms inside this transaction.
        session.participants.update(assigned_room=None)
    for meeting in proposed:
        item = meeting.curriculum_subject
        if len(proposed) > 1:
            participant = participants.get(item.pk) or SharedTeachingSessionParticipant(
                shared_session=session, curriculum=item.curriculum, curriculum_subject=item,
            )
            participant.component = meeting.component
            participant.assigned_room_id = meeting.room_id if session.session_type == 'rotating' else None
            participant.save()
            meeting.shared_session = session
        else:
            meeting.shared_session = None
        meeting.save()
    if len(proposed) < 2:
        session.delete()
    for curriculum in affected:
        _update_status_after_edit(curriculum)
    review['after'] = [_assignment(m) for m in proposed]
    SharedSessionAuthorization.objects.create(
        session_id=session_id, director=request.user, action=review['action'], details=review,
    )
    if not proposed:
        return Response(status=204)
    if len(proposed) == 1:
        return Response({'independent': proposed[0].pk})
    return Response(SharedTeachingSessionSerializer(session).data, status=201 if method == 'POST' else 200)
