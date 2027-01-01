from rest_framework import serializers
from django.utils.functional import cached_property

from .models import (
    break_overlap_error,
    ClassType, BreakPeriod, Program, SchedulingSettings, hours_from_minutes,
    Curriculum,
    CurriculumSubject,
    Meeting,
    Room,
    SchoolSettings,
    SchoolYear,
    Semester,
    Signatory,
    SharedTeachingSessionParticipant,
    Subject,
    Teacher,
)


class SchoolYearSerializer(serializers.ModelSerializer):
    needs_schedule_count = serializers.IntegerField(read_only=True)
    semester_count = serializers.IntegerField(read_only=True)
    curriculum_count = serializers.IntegerField(read_only=True)

    class Meta:
        model = SchoolYear
        read_only_fields = ['is_current', 'archived', 'locked']
        fields = ['id', 'name', 'semester_count', 'curriculum_count', 'needs_schedule_count', *read_only_fields]

    def validate_name(self, name):
        if not name.isascii() or len(name) != 9 or name[4] != '-' or not (name[:4] + name[5:]).isdigit():
            raise serializers.ValidationError('Use YYYY-YYYY format.')
        if int(name[5:]) != int(name[:4]) + 1:
            raise serializers.ValidationError('The end year must be one year after the start year.')
        return name


class SemesterSerializer(serializers.ModelSerializer):
    label = serializers.CharField(source='get_term_display', read_only=True)
    sequence = serializers.IntegerField(read_only=True)

    class Meta:
        model = Semester
        fields = ['id', 'school_year', 'term', 'name', 'label', 'sequence']

    def validate_term(self, value):
        if not value.isascii() or not value.isdecimal() or int(value) < 1 or str(int(value)) != value:
            raise serializers.ValidationError('Use a positive whole-number term sequence.')
        return value


class ProgramSerializer(serializers.ModelSerializer):
    class Meta:
        model = Program
        fields = ['id', 'program_code', 'program_title']


class BreakPeriodSerializer(serializers.ModelSerializer):
    class Meta:
        model = BreakPeriod
        fields = ['id', 'class_type', 'break_name', 'start_time', 'end_time']

    def validate(self, attrs):
        start = attrs.get('start_time', getattr(self.instance, 'start_time', None))
        end = attrs.get('end_time', getattr(self.instance, 'end_time', None))
        shift = attrs.get('class_type', getattr(self.instance, 'class_type', None))
        if start is None or end is None or start >= end:
            raise serializers.ValidationError({'end_time': 'End time must be after start time.'})
        if start.second or end.second or start.microsecond or end.microsecond:
            raise serializers.ValidationError('Use whole minutes for break times.')
        shift = ClassType.objects.select_for_update().get(pk=shift.pk)
        if start < shift.starts_at or end > shift.ends_at:
            raise serializers.ValidationError('Breaks must be within the selected class type hours.')
        periods = BreakPeriod.objects.filter(class_type=shift, start_time__lt=end, end_time__gt=start)
        if self.instance:
            periods = periods.exclude(pk=self.instance.pk)
        if periods.exists():
            raise serializers.ValidationError('This interval overlaps another break period.')
        if Meeting.objects.filter(curriculum_subject__curriculum__class_type=shift,
                                  start_time__lt=end, end_time__gt=start).exists():
            raise serializers.ValidationError('This break overlaps existing meetings. Move those meetings first.')
        return attrs


class SchedulingSettingsSerializer(serializers.ModelSerializer):
    class Meta:
        model = SchedulingSettings
        fields = ['id', 'lec_minutes_per_unit', 'lab_minutes_per_unit']


class PublicSchoolInfoSerializer(serializers.ModelSerializer):
    class Meta:
        model = SchoolSettings
        fields = ['id', 'campus_name', 'school_address']


class TeacherSerializer(serializers.ModelSerializer):
    class Meta:
        model = Teacher
        fields = ['id', 'first_name', 'middle_initial', 'last_name', 'is_active']
        extra_kwargs = {
            'first_name': {'required': True},
            'last_name': {'required': True},
        }


class DirectorTeacherSerializer(TeacherSerializer):
    # Keep subject suggestions private, even when a teacher has a public timetable.
    catalog_subject_ids = serializers.SerializerMethodField()

    class Meta(TeacherSerializer.Meta):
        fields = TeacherSerializer.Meta.fields + ['catalog_subject_ids']

    def get_catalog_subject_ids(self, teacher):
        return sorted(link.subject_id for link in teacher.catalog_links.all())


class CatalogSelectionSerializer(serializers.Serializer):
    previous_ids = serializers.ListField(child=serializers.IntegerField(min_value=1, max_value=2**63 - 1))
    subject_ids = serializers.ListField(child=serializers.IntegerField(min_value=1, max_value=2**63 - 1))

    def validate(self, attrs):
        for key, ids in attrs.items():
            if len(ids) != len(set(ids)):
                raise serializers.ValidationError({key: 'Choose each subject only once.'})
        return attrs


class RoomSerializer(serializers.ModelSerializer):
    class Meta:
        model = Room
        fields = ['id', 'name', 'is_active']


class SubjectSerializer(serializers.ModelSerializer):
    total_units = serializers.IntegerField(read_only=True)
    hours_per_week = serializers.SerializerMethodField()

    @cached_property
    def rates(self):
        return SchedulingSettings.load()

    def get_hours_per_week(self, obj):
        return hours_from_minutes(self.rates.minutes(obj.lec_units, obj.lab_units))

    def validate_code(self, code):
        existing = Subject.objects.filter(code__iexact=code)
        if self.instance:
            existing = existing.exclude(pk=self.instance.pk)
        if existing.exists():
            raise serializers.ValidationError('This subject code already exists.')
        return code

    def update(self, instance, validated_data):
        # Only mirrored codes follow a rename. Preserve distinct imported identifiers.
        if instance.subcode == instance.code and 'code' in validated_data:
            validated_data['subcode'] = validated_data['code']
        return super().update(instance, validated_data)

    class Meta:
        model = Subject
        fields = ['id', 'code', 'title', 'lec_units', 'lab_units', 'total_units', 'hours_per_week', 'is_active']


class ClassTypeSerializer(serializers.ModelSerializer):
    class Meta:
        model = ClassType
        fields = ['id', 'name', 'starts_at', 'ends_at']

    def validate_name(self, value):
        if value not in ('Day', 'Night'):
            raise serializers.ValidationError('Choose Day or Night.')
        if self.instance and self.instance.name != value:
            raise serializers.ValidationError('Class type names cannot be changed.')
        return value

    def validate(self, attrs):
        start = attrs.get('starts_at', getattr(self.instance, 'starts_at', None))
        end = attrs.get('ends_at', getattr(self.instance, 'ends_at', None))
        if start >= end:
            raise serializers.ValidationError({'ends_at': 'End time must be later than start time on the same day.'})
        if start.second or end.second or start.microsecond or end.microsecond:
            raise serializers.ValidationError('Use whole minutes for class hours.')
        if self.instance and Meeting.objects.filter(
            curriculum_subject__curriculum__class_type=self.instance,
        ).exclude(start_time__gte=start, end_time__lte=end).exists():
            raise serializers.ValidationError({'ends_at': 'These hours would exclude existing meetings.'})
        if self.instance and BreakPeriod.objects.filter(class_type=self.instance).exclude(
                start_time__gte=start, end_time__lte=end).exists():
            raise serializers.ValidationError({'ends_at': 'Move or remove breaks outside the proposed hours first.'})
        return attrs


class SignatorySerializer(serializers.ModelSerializer):
    class Meta:
        model = Signatory
        fields = ['id', 'role', 'full_name', 'position']


class SchoolSettingsSerializer(serializers.ModelSerializer):
    class Meta:
        model = SchoolSettings
        fields = [
            'id',
            'campus_name', 'school_address',
            'header_text',
            'logo_files',
            'footer_logo_files',
            'print_options',
            'header_logo',
            'footer_logo',
        ]
        read_only_fields = [
            'id',
            'header_text',
            'logo_files',
            'footer_logo_files',
            'print_options',
            'header_logo',
            'footer_logo',
        ]


class CurriculumProgramSerializer(serializers.ModelSerializer):
    def to_representation(self, instance):
        data = super().to_representation(instance)
        for key in ('program_code', 'program_title'):
            if key in instance.published_context:
                data[key] = instance.published_context[key]
        return data

    program_code = serializers.CharField(source='program.program_code', read_only=True, default='')
    program_title = serializers.CharField(source='program.program_title', read_only=True, default='')


class PublicCurriculumSerializer(CurriculumProgramSerializer):
    class_type_name = serializers.CharField(source='class_type.name', read_only=True)

    class Meta:
        model = Curriculum
        fields = ['id', 'name', 'program_code', 'program_title', 'major', 'student_count', 'status',
                  'class_type', 'class_type_name', 'semester']


def effective_code(item):
    return item.copied_subject_code or item.subject.code


def preparation_count(items):
    return len({effective_code(item) for item in items})


class CurriculumSubjectSerializer(serializers.ModelSerializer):
    lec_instructor = serializers.PrimaryKeyRelatedField(
        queryset=Teacher.objects.filter(is_active=True), required=False, allow_null=True)
    lab_instructor = serializers.PrimaryKeyRelatedField(
        queryset=Teacher.objects.filter(is_active=True), required=False, allow_null=True)
    lec_instructors = serializers.SerializerMethodField()
    lab_instructors = serializers.SerializerMethodField()

    def get_fields(self):
        fields = super().get_fields()
        if self.context.get('public_schedule'):
            # Public timetable entries identify the actual instructor of each meeting.
            for field in ('lec_instructors', 'lab_instructors', 'lec_instructor', 'lab_instructor'):
                fields.pop(field)
        return fields

    def validate(self, attrs):
        if any(field in self.initial_data for field in ('lec_instructors', 'lab_instructors')):
            raise serializers.ValidationError({'detail': 'Update instructor teams in the Instructors step.'})
        return attrs

    def get_lec_instructors(self, obj):
        return obj.instructor_ids('LEC')

    def get_lab_instructors(self, obj):
        return obj.instructor_ids('LAB')

    subject_code = serializers.SerializerMethodField()
    subject_title = serializers.SerializerMethodField()
    get_subject_code = staticmethod(effective_code)

    def get_subject_title(self, item):
        return item.copied_subject_title or item.subject.title

    copied_lec_hours = serializers.SerializerMethodField()
    copied_lab_hours = serializers.SerializerMethodField()

    def get_copied_lec_hours(self, obj):
        return hours_from_minutes(obj.required_minutes('LEC'))

    def get_copied_lab_hours(self, obj):
        return hours_from_minutes(obj.required_minutes('LAB'))

    scheduled_minutes = serializers.SerializerMethodField()

    def get_scheduled_minutes(self, obj):
        if hasattr(obj, 'balances'):
            return {key: obj.required_minutes(key) - left for key, left in obj.balances.items()}
        totals = {'LEC': 0, 'LAB': 0}
        for m in obj.meetings.all():
            if m.component in totals:
                totals[m.component] += ((m.end_time.hour - m.start_time.hour) * 60
                                        + m.end_time.minute - m.start_time.minute)
        return totals

    lec_remaining = serializers.SerializerMethodField()
    lab_remaining = serializers.SerializerMethodField()

    class Meta:
        model = CurriculumSubject
        read_only_fields = ('subject', 'copied_lec_units', 'copied_lab_units', 'copied_lec_hours', 'copied_lab_hours')
        fields = [
            'id',
            'subject',
            'subject_code',
            'subject_title',
            'lec_instructor',
            'lab_instructor',
            'lec_instructors', 'lab_instructors',
            'copied_lec_units',
            'copied_lab_units',
            'copied_lec_hours',
            'copied_lab_hours',
            'scheduled_minutes', 'lec_remaining',
            'lab_remaining',
        ]

    def _remaining_hours(self, obj, component, required_minutes):
        scheduled = self.get_scheduled_minutes(obj)[component]
        return hours_from_minutes(max(required_minutes - scheduled, 0))

    def get_lec_remaining(self, obj):
        return self._remaining_hours(obj, 'LEC', obj.required_minutes('LEC'))

    def get_lab_remaining(self, obj):
        return self._remaining_hours(obj, 'LAB', obj.required_minutes('LAB'))


class CurriculumSerializer(CurriculumProgramSerializer):
    subject_count = serializers.IntegerField(read_only=True)
    scheduled_subject_count = serializers.IntegerField(read_only=True)
    schedule_state = serializers.CharField(read_only=True)
    curriculum_subjects = CurriculumSubjectSerializer(many=True, read_only=True)
    total_units = serializers.SerializerMethodField()
    hours_per_week = serializers.SerializerMethodField()
    preparations = serializers.SerializerMethodField()
    semester = serializers.PrimaryKeyRelatedField(read_only=True)
    status = serializers.CharField(read_only=True)

    class Meta:
        model = Curriculum
        fields = [
            'id',
            'semester',
            'program',
            'class_type',
            'adviser',
            'name',
            'program_code',
            'program_title',
            'major',
            'assignment',
            'student_count',
            'status',
            'maker',
            'checker',
            'approver',
            'maker_full_name',
            'maker_position',
            'checker_full_name',
            'checker_position',
            'approver_full_name',
            'approver_position',
            'curriculum_subjects',
            'total_units',
            'hours_per_week',
            'preparations',
            'subject_count', 'scheduled_subject_count', 'schedule_state',
        ]
        read_only_fields = [
            'status',
            'maker',
            'checker',
            'approver',
            'maker_full_name',
            'maker_position',
            'checker_full_name',
            'checker_position',
            'approver_full_name',
            'approver_position',
        ]

    def validate_adviser(self, teacher):
        if not teacher.is_active and teacher.pk != getattr(self.instance, 'adviser_id', None):
            raise serializers.ValidationError('Choose an active adviser.')
        return teacher

    def validate_name(self, name):
        if self.instance and Curriculum.objects.filter(
            semester_id=self.instance.semester_id, name=name,
        ).exclude(pk=self.instance.pk).exists():
            raise serializers.ValidationError('A curriculum with this name already exists in the semester.')
        return name

    def validate_class_type(self, value):
        if not self.instance or value.pk == self.instance.class_type_id:
            return value
        value = ClassType.objects.select_for_update().get(pk=value.pk)
        meetings = Meeting.objects.filter(curriculum_subject__curriculum=self.instance)
        participants = SharedTeachingSessionParticipant.objects.exclude(shared_session__authorization_status='Archived').filter(curriculum=self.instance)
        if meetings.exclude(start_time__gte=value.starts_at, end_time__lte=value.ends_at).exists() or (
            participants.exclude(shared_session__start_time__gte=value.starts_at,
                                 shared_session__end_time__lte=value.ends_at).exists()
        ):
            raise serializers.ValidationError('Existing meetings or shared sessions fall outside these class hours.')
        for meeting in meetings:
            if break_overlap_error(meeting.start_time, meeting.end_time, value.pk):
                raise serializers.ValidationError('Existing meetings overlap a break in the selected class type.')
        return value

    def get_total_units(self, obj):
        return sum(item.copied_lec_units + item.copied_lab_units for item in obj.curriculum_subjects.all())

    def get_hours_per_week(self, obj):
        return hours_from_minutes(sum(item.required_minutes('LEC') + item.required_minutes('LAB') for item in obj.curriculum_subjects.all()))

    def get_preparations(self, obj):
        return preparation_count(obj.curriculum_subjects.all())


class MeetingSerializer(serializers.ModelSerializer):
    session_type = serializers.CharField(source='shared_session.session_type', read_only=True, default=None)
    class Meta:
        model = Meeting
        fields = [
            'id',
            'curriculum_subject',
            'shared_session',
            'session_type',
            'instructor',
            'room',
            'component',
            'day',
            'start_time',
            'end_time',
        ]
        read_only_fields = ['end_time', 'shared_session']


class ChecklistMeetingSerializer(MeetingSerializer):
    instructor_name = serializers.SerializerMethodField()

    def get_instructor_name(self, meeting):
        section = self.context.get('section') or meeting.curriculum_subject.curriculum
        return section.teacher_name(meeting.instructor)

    room_name = serializers.SerializerMethodField()

    def get_room_name(self, meeting):
        section = self.context.get('section') or meeting.curriculum_subject.curriculum
        return section.room_name(meeting.room)

    class Meta(MeetingSerializer.Meta):
        fields = MeetingSerializer.Meta.fields + ['instructor_name', 'room_name']


class SignatoryTextField(serializers.CharField):
    def __init__(self):
        super().__init__(max_length=200, required=True, allow_blank=False)

    def to_internal_value(self, data):
        value = super().to_internal_value(data)
        if not any(char.isalpha() for char in value) or not value.isprintable():
            raise serializers.ValidationError('Enter text containing at least one letter.')
        if len(value.casefold()) > 200:
            raise serializers.ValidationError('This value is too long after normalization.')
        return value


class CurriculumCreateSerializer(CurriculumSerializer):
    # Keep the historical read and edit serializer compatible with blank snapshots.
    maker_full_name = SignatoryTextField()
    maker_position = SignatoryTextField()
    checker_full_name = SignatoryTextField()
    checker_position = SignatoryTextField()
    approver_full_name = SignatoryTextField()
    approver_position = SignatoryTextField()

    class Meta(CurriculumSerializer.Meta):
        read_only_fields = ['status', 'maker', 'checker', 'approver']
