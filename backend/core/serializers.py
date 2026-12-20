from rest_framework import serializers

from .models import (
    MIN_DURATION_ERROR, MIN_MEETING_MINUTES,
    ClassType,
    Curriculum,
    CurriculumSubject,
    Meeting,
    Room,
    SchoolSettings,
    SchoolYear,
    Semester,
    Signatory,
    SharedTeachingSession,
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
        fields = ['id', 'name', 'semester_count', 'curriculum_count', 'needs_schedule_count']


class SemesterSerializer(serializers.ModelSerializer):
    class Meta:
        model = Semester
        fields = ['id', 'school_year', 'term']


class TeacherSerializer(serializers.ModelSerializer):
    class Meta:
        model = Teacher
        fields = ['id', 'first_name', 'middle_initial', 'last_name', 'is_active']
        extra_kwargs = {
            'first_name': {'required': True},
            'last_name': {'required': True},
        }


class RoomSerializer(serializers.ModelSerializer):
    class Meta:
        model = Room
        fields = ['id', 'name', 'is_active']


class SubjectSerializer(serializers.ModelSerializer):
    total_units = serializers.IntegerField(read_only=True)
    hours_per_week = serializers.IntegerField(read_only=True)

    class Meta:
        model = Subject
        fields = ['id', 'code', 'title', 'lec_units', 'lab_units', 'total_units', 'hours_per_week', 'is_active']


class ClassTypeSerializer(serializers.ModelSerializer):
    class Meta:
        model = ClassType
        fields = ['id', 'name', 'starts_at', 'ends_at']

    def validate(self, attrs):
        start = attrs.get('starts_at', getattr(self.instance, 'starts_at', None))
        end = attrs.get('ends_at', getattr(self.instance, 'ends_at', None))
        if start >= end:
            raise serializers.ValidationError({'ends_at': 'End time must be later than start time on the same day.'})
        if self.instance and Meeting.objects.filter(
            curriculum_subject__curriculum__class_type=self.instance,
        ).exclude(start_time__gte=start, end_time__lte=end).exists():
            raise serializers.ValidationError({'ends_at': 'These hours would exclude existing meetings.'})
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
            'header_text',
            'logo_files',
            'footer_logo_files',
            'print_options',
            'header_logo',
            'footer_logo',
        ]


class PublicCurriculumSerializer(serializers.ModelSerializer):
    class_type_name = serializers.CharField(source='class_type.name', read_only=True)

    class Meta:
        model = Curriculum
        fields = ['id', 'name', 'major', 'student_count', 'assignment', 'status', 'class_type', 'class_type_name', 'semester']


def effective_code(item):
    return item.copied_subject_code or item.subject.code


def preparation_count(items):
    return len({effective_code(item) for item in items})


class CurriculumSubjectSerializer(serializers.ModelSerializer):
    subject_code = serializers.SerializerMethodField()
    subject_title = serializers.SerializerMethodField()
    get_subject_code = staticmethod(effective_code)

    def get_subject_title(self, item):
        return item.copied_subject_title or item.subject.title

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
            'copied_lec_units',
            'copied_lab_units',
            'copied_lec_hours',
            'copied_lab_hours',
            'lec_remaining',
            'lab_remaining',
        ]

    @staticmethod
    def _remaining_hours(obj, component, required_hours):
        scheduled = sum(
            (m.end_time.hour - m.start_time.hour) * 60 + m.end_time.minute - m.start_time.minute
            for m in obj.meetings.all() if m.component == component
        )
        return max(required_hours * 60 - scheduled, 0) / 60

    def get_lec_remaining(self, obj):
        return self._remaining_hours(obj, 'LEC', obj.copied_lec_hours)

    def get_lab_remaining(self, obj):
        return self._remaining_hours(obj, 'LAB', obj.copied_lab_hours)


class CurriculumSerializer(serializers.ModelSerializer):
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
            'class_type',
            'adviser',
            'name',
            'major',
            'student_count',
            'assignment',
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
        participants = SharedTeachingSessionParticipant.objects.filter(curriculum=self.instance)
        if meetings.exclude(start_time__gte=value.starts_at, end_time__lte=value.ends_at).exists() or (
            participants.exclude(shared_session__start_time__gte=value.starts_at,
                                 shared_session__end_time__lte=value.ends_at).exists()
        ):
            raise serializers.ValidationError('Existing meetings or shared sessions fall outside these class hours.')
        return value

    def get_total_units(self, obj):
        return sum(item.copied_lec_units + item.copied_lab_units for item in obj.curriculum_subjects.all())

    def get_hours_per_week(self, obj):
        return sum(item.copied_lec_hours + item.copied_lab_hours for item in obj.curriculum_subjects.all())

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
    instructor_name = serializers.StringRelatedField(source='instructor')
    room_name = serializers.StringRelatedField(source='room')

    class Meta(MeetingSerializer.Meta):
        fields = MeetingSerializer.Meta.fields + ['instructor_name', 'room_name']


class ParticipantInput(serializers.Serializer):
    curriculum_subject = serializers.IntegerField(min_value=1)
    room = serializers.IntegerField(min_value=1, required=False)
    meeting = serializers.IntegerField(min_value=1, required=False)
    editing = serializers.IntegerField(min_value=1, required=False)
    component = serializers.ChoiceField(choices=Meeting.COMPONENT_CHOICES, required=False)


class SharedSessionInput(serializers.Serializer):
    session_type = serializers.ChoiceField(choices=SharedTeachingSession.TYPES)
    instructor = serializers.IntegerField(min_value=1)
    room = serializers.IntegerField(min_value=1, required=False, allow_null=True)
    component = serializers.ChoiceField(choices=Meeting.COMPONENT_CHOICES)
    day = serializers.ChoiceField(choices=Meeting.DAY_CHOICES)
    start_time = serializers.TimeField(input_formats=['%H:%M', '%H:%M:%S'])
    duration_minutes = serializers.IntegerField(
        min_value=MIN_MEETING_MINUTES, error_messages={'min_value': MIN_DURATION_ERROR},
    )
    participants = ParticipantInput(many=True, allow_empty=False)

    def validate_start_time(self, value):
        if value.second or value.microsecond:
            raise serializers.ValidationError('Use whole minutes.')
        return value


class SharedTeachingSessionParticipantSerializer(serializers.ModelSerializer):
    class Meta:
        model = SharedTeachingSessionParticipant
        fields = ['id', 'shared_session', 'curriculum', 'curriculum_subject', 'component', 'assigned_room']
        read_only_fields = ['shared_session']


class SharedTeachingSessionSerializer(serializers.ModelSerializer):
    participants = SharedTeachingSessionParticipantSerializer(many=True, read_only=True)

    class Meta:
        model = SharedTeachingSession
        fields = [
            'id',
            'session_type',
            'instructor',
            'room',
            'component',
            'day',
            'start_time',
            'end_time',
            'authorization_status',
            'participants',
        ]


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
