from django import forms
from django.contrib import admin
from django.contrib.auth import get_user_model
from django.db import transaction
from django.db.models import Case, F, Prefetch, When

from .director import Conflict, protect_bookings, protect_signed_print
from .models import (
    CTU_SCHOOL_NAME, Approver, BreakPeriod, Checker, ClassType, Curriculum, CurriculumSubject, Maker, Meeting, Program, SchedulingSettings,
    Room, SchoolSettings, SchoolYear, Semester, SharedSessionAuthorization,
    SharedTeachingSession, SharedTeachingSessionParticipant, Signatory, Subject, Teacher, hours_from_minutes,
)


class SchedulingReadOnlyAdmin(admin.ModelAdmin):
    """Keep writes in the management API, including for admin superusers."""

    actions = None

    def has_add_permission(self, request):
        return False

    def has_change_permission(self, request, obj=None):
        return False

    def has_delete_permission(self, request, obj=None):
        return False


@admin.register(SchoolYear)
class SchoolYearAdmin(SchedulingReadOnlyAdmin):
    list_display = ('name',)
    search_fields = ('name',)
    ordering = ('-name',)


@admin.register(Semester)
class SemesterAdmin(SchedulingReadOnlyAdmin):
    list_display = ('school_year', 'term', 'name')
    list_select_related = ('school_year',)
    search_fields = ('school_year__name', 'term', 'name')
    list_filter = ('term',)
    ordering = ('-school_year__name', 'term')


@admin.register(ClassType)
class ClassTypeAdmin(SchedulingReadOnlyAdmin):
    list_display = ('name', 'starts_at', 'ends_at')
    search_fields = ('name',)
    ordering = ('starts_at', 'name')


class ScheduleReferenceForm(forms.ModelForm):
    def clean(self):
        values = super().clean()
        model = type(self.instance)
        try:
            if getattr(self.instance, 'is_active', False) and values.get('is_active') is False and self.instance.pk:
                protect_bookings(model, [self.instance.pk])
            protect_signed_print(model, self.instance if self.instance.pk else None, values)
        except Conflict as error:
            raise forms.ValidationError(str(error.detail)) from error
        return values


class ScheduleReferenceAdmin(admin.ModelAdmin):
    form = ScheduleReferenceForm

    def changeform_view(self, request, object_id=None, form_url='', extra_context=None):
        # Django wraps POST in a transaction inside changeform_view. Lock before
        # fetching the instance so validation sees any completed publication.
        if request.method == 'POST':
            with transaction.atomic():
                get_user_model().objects.select_for_update().get(pk=request.user.pk)
                return super().changeform_view(request, object_id, form_url, extra_context)
        return super().changeform_view(request, object_id, form_url, extra_context)


@admin.register(Teacher)
class TeacherAdmin(ScheduleReferenceAdmin):
    list_display = ('last_name', 'first_name', 'middle_initial', 'is_active')
    search_fields = ('first_name', 'middle_initial', 'last_name')
    list_filter = ('is_active',)
    ordering = ('last_name', 'first_name', 'pk')


@admin.register(Room)
class RoomAdmin(ScheduleReferenceAdmin):
    list_display = ('name', 'is_active')
    search_fields = ('name',)
    list_filter = ('is_active',)
    ordering = ('name',)


@admin.register(Subject)
class SubjectAdmin(ScheduleReferenceAdmin):
    list_display = ('code', 'title', 'lec_units', 'lab_units', 'total_units', 'weekly_hours', 'is_active')
    search_fields = ('code', 'title')
    list_filter = ('is_active', 'lec_units', 'lab_units')
    ordering = ('code',)

    def get_queryset(self, request):
        # The changelist and both unit filters each ask for a queryset.
        if not hasattr(request, '_spa_subject_rates'):
            request._spa_subject_rates = SchedulingSettings.load()
        rates = request._spa_subject_rates
        return super().get_queryset(request).annotate(
            weekly_minutes=F('lec_units') * rates.lec_minutes_per_unit + F('lab_units') * rates.lab_minutes_per_unit,
        )

    @admin.display(description='Hours per week', ordering='weekly_minutes')
    def weekly_hours(self, obj):
        return hours_from_minutes(obj.weekly_minutes)


@admin.register(SchoolSettings)
class SchoolSettingsAdmin(ScheduleReferenceAdmin):
    list_display = ('institution', 'campus')
    search_fields = ('campus_name', 'school_address')
    ordering = ('pk',)
    fields = ('campus_name', 'school_address')
    actions = None

    def has_add_permission(self, request):
        return super().has_add_permission(request) and not SchoolSettings.objects.exists()

    def has_delete_permission(self, request, obj=None):
        return False

    @admin.display(description='Institution')
    def institution(self, obj):
        return CTU_SCHOOL_NAME

    @admin.display(description='Campus / configured heading')
    def campus(self, obj):
        return obj.campus_name


@admin.register(Program, BreakPeriod, SchedulingSettings)
class CampusConfigurationAdmin(SchedulingReadOnlyAdmin):
    pass


@admin.register(Curriculum)
class CurriculumAdmin(SchedulingReadOnlyAdmin):
    list_display = ('section', 'semester', 'class_type', 'status', 'adviser_name', 'student_count')
    list_select_related = ('semester__school_year', 'class_type', 'adviser')
    search_fields = ('name', 'major', 'program__program_title', 'program__program_code', 'adviser__first_name', 'adviser__last_name')
    list_filter = ('semester__school_year', 'semester__term', 'class_type', 'status')
    ordering = ('-semester__school_year__name', 'semester__term', 'name')

    @admin.display(description='Adviser')
    def adviser_name(self, obj):
        return obj.teacher_name(obj.adviser)

    @admin.display(ordering='name')
    def section(self, obj):
        return obj.name


@admin.register(CurriculumSubject)
class CurriculumSubjectAdmin(SchedulingReadOnlyAdmin):
    list_display = ('section', 'subject_label', 'lecture', 'laboratory', 'lecture_team', 'laboratory_team')
    list_select_related = ('curriculum', 'subject', 'lec_instructor', 'lab_instructor')
    search_fields = ('curriculum__name', 'copied_subject_code', 'copied_subject_title', 'subject__code')
    list_filter = ('curriculum__semester__school_year', 'curriculum__semester__term', 'curriculum__status')
    ordering = ('curriculum__name', 'copied_subject_code')

    @admin.display(ordering='curriculum__name')
    def section(self, obj):
        return obj.curriculum.name

    @admin.display(description='Subject', ordering='copied_subject_code')
    def subject_label(self, obj):
        return f'{obj.copied_subject_code} · {obj.copied_subject_title}' if obj.copied_subject_code else obj.subject

    def get_queryset(self, request):
        return super().get_queryset(request).prefetch_related('additional_assignments__teacher')

    @admin.display(description='LEC instructors')
    def lecture_team(self, obj):
        return ', '.join(map(obj.curriculum.teacher_name, obj.instructors_for('LEC'))) or None

    @admin.display(description='LAB instructors')
    def laboratory_team(self, obj):
        return ', '.join(map(obj.curriculum.teacher_name, obj.instructors_for('LAB'))) or None

    @admin.display(description='LEC hours', ordering='copied_lec_hours')
    def lecture(self, obj):
        return obj.copied_lec_hours

    @admin.display(description='LAB hours', ordering='copied_lab_hours')
    def laboratory(self, obj):
        return obj.copied_lab_hours


class BookingAdmin(SchedulingReadOnlyAdmin):
    ordering = (
        Case(*(When(day=day, then=index) for index, (day, _) in enumerate(Meeting.DAY_CHOICES)), default=7),
        'start_time', 'pk',
    )


@admin.register(Meeting)
class MeetingAdmin(BookingAdmin):
    list_display = ('subject', 'section', 'instructor_name', 'room', 'component', 'day', 'start_time', 'end_time')
    list_select_related = ('curriculum_subject__curriculum', 'curriculum_subject__subject', 'room', 'instructor')
    search_fields = ('curriculum_subject__copied_subject_code', 'curriculum_subject__copied_subject_title',
                     'curriculum_subject__curriculum__name', 'instructor__first_name', 'instructor__last_name', 'room__name')
    list_filter = ('day', 'component', 'curriculum_subject__curriculum__semester__school_year',
                   'curriculum_subject__curriculum__semester__term', 'shared_session__session_type')

    @admin.display(description='Instructor')
    def instructor_name(self, obj):
        return obj.curriculum_subject.curriculum.teacher_name(obj.instructor)

    @admin.display(ordering='curriculum_subject__copied_subject_code')
    def subject(self, obj):
        return obj.curriculum_subject.copied_subject_code or obj.curriculum_subject.subject.code

    @admin.display(ordering='curriculum_subject__curriculum__name')
    def section(self, obj):
        return obj.curriculum_subject.curriculum.name


@admin.register(SharedTeachingSession)
class SharedSessionAdmin(BookingAdmin):
    list_display = ('session_type', 'instructor', 'day', 'start_time', 'end_time', 'assignments', 'authorization_status')
    list_select_related = ('instructor', 'room')
    search_fields = ('instructor__first_name', 'instructor__last_name', 'room__name',
                     'participants__curriculum__name', 'participants__assigned_room__name',
                     'participants__curriculum_subject__copied_subject_code')
    list_filter = ('session_type', 'day', 'component', 'authorization_status')

    def get_queryset(self, request):
        members = SharedTeachingSessionParticipant.objects.select_related(
            'curriculum', 'assigned_room',
        ).order_by('curriculum__name')
        return super().get_queryset(request).prefetch_related(Prefetch('participants', queryset=members))

    @admin.display(description='Sections and classrooms')
    def assignments(self, obj):
        return ' · '.join(f'{p.curriculum.name} — {p.assigned_room or obj.room}' for p in obj.participants.all()) or '—'


@admin.register(SharedTeachingSessionParticipant)
class ParticipantAdmin(SchedulingReadOnlyAdmin):
    list_display = ('shared_session', 'section', 'subject', 'component', 'classroom')
    list_select_related = ('shared_session__instructor', 'shared_session__room', 'assigned_room',
                           'curriculum', 'curriculum_subject__subject')
    search_fields = ('curriculum__name', 'curriculum_subject__copied_subject_code', 'assigned_room__name',
                     'shared_session__room__name', 'shared_session__instructor__last_name')
    list_filter = ('shared_session__session_type', 'component', 'shared_session__day', 'curriculum__semester__term')
    ordering = ('shared_session_id', 'curriculum__name')

    @admin.display(ordering='curriculum__name')
    def section(self, obj):
        return obj.curriculum.name

    @admin.display(ordering='curriculum_subject__copied_subject_code')
    def subject(self, obj):
        return obj.curriculum_subject.copied_subject_code or obj.curriculum_subject.subject.code


@admin.register(Signatory)
class SignatoryAdmin(SchedulingReadOnlyAdmin):
    list_display = ('full_name', 'position', 'role')
    search_fields = ('full_name', 'position', 'role')
    list_filter = ('role',)
    ordering = ('role', 'full_name')


@admin.register(Maker, Checker, Approver)
class RoleHistoryAdmin(SchedulingReadOnlyAdmin):
    list_display = ('full_name', 'position', 'latest', 'created_at', 'updated_at')
    search_fields = ('full_name', 'position')
    list_filter = ('status', 'created_at', 'updated_at')
    ordering = ('-status', 'full_name', 'position')
    fields = ('full_name', 'position', 'status', 'created_at', 'updated_at')
    readonly_fields = fields

    @admin.display(ordering='status', boolean=True)
    def latest(self, obj):
        return obj.status == 'latest'


@admin.register(SharedSessionAuthorization)
class AuthorizationAdmin(SchedulingReadOnlyAdmin):
    list_display = ('session_id', 'action', 'arrangement', 'sections', 'director', 'authorized_at')
    list_select_related = ('director',)
    search_fields = ('=session_id', 'director__username', 'director__first_name', 'director__last_name', 'action')
    list_filter = ('action', 'authorized_at')
    ordering = ('-authorized_at', '-pk')
    fields = ('session_id', 'action', 'director', 'authorized_at', 'previous', 'resulting')
    readonly_fields = fields

    @admin.display(description='Session type')
    def arrangement(self, obj):
        kind = obj.details.get('session_type') or obj.details.get('previous_type')
        return dict(SharedTeachingSession.TYPES).get(kind, '—')

    @admin.display(description='Affected sections')
    def sections(self, obj):
        rows = obj.details.get('before', []) + obj.details.get('after', [])
        return ', '.join(dict.fromkeys(row['section'] for row in rows if row.get('section'))) or '—'

    def _assignments(self, obj, key):
        return '\n'.join(
            ' · '.join(str(row.get(field) or '—') for field in
                       ('section', 'code', 'component', 'teacher', 'room_name', 'day', 'start', 'end'))
            for row in obj.details.get(key, [])
        ) or '—'

    @admin.display(description='Before authorization')
    def previous(self, obj):
        return self._assignments(obj, 'before')

    @admin.display(description='After authorization')
    def resulting(self, obj):
        return self._assignments(obj, 'after')
