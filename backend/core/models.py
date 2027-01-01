from datetime import time
from decimal import Decimal
from django.core.validators import MinValueValidator

from django.conf import settings
from django.core.exceptions import ValidationError
from django.db import models, transaction


class SchoolYear(models.Model):
    # Only the current year stores True. SQL permits multiple NULL values.
    is_current = models.BooleanField(null=True, unique=True, default=None)
    archived = models.BooleanField(default=False)
    locked = models.BooleanField(default=False)

    name = models.CharField(max_length=20, unique=True)

    def __str__(self):
        return self.name


class Semester(models.Model):
    TERM_CHOICES = [('1', '1st Semester'), ('2', '2nd Semester')]

    school_year = models.ForeignKey(SchoolYear, on_delete=models.PROTECT, related_name='semesters')
    # Retain the existing term code and foreign keys. The code is the term sequence.
    term = models.CharField(max_length=4)
    name = models.CharField(max_length=80, blank=True, default='')

    @property
    def sequence(self):
        return int(self.term)

    def get_term_display(self):
        return self.name or dict(self.TERM_CHOICES).get(self.term, f'Term {self.term}')

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=['school_year', 'term'], name='unique_school_year_term'),
        ]

    def __str__(self):
        return f'{self.school_year.name} - {self.get_term_display()}'


class ClassType(models.Model):
    name = models.CharField(max_length=20, unique=True)
    starts_at = models.TimeField()
    ends_at = models.TimeField()

    def save(self, *args, **kwargs):
        creating = self._state.adding
        with transaction.atomic():
            super().save(*args, **kwargs)
            start = self._meta.get_field('starts_at').to_python(self.starts_at)
            end = self._meta.get_field('ends_at').to_python(self.ends_at)
            if creating and self.name == 'Day' and start <= time(12) and end >= time(13):
                BreakPeriod.objects.get_or_create(class_type=self, break_name='Lunch break',
                                                  defaults={'start_time': time(12), 'end_time': time(13)})

    def __str__(self):
        return self.name


class BreakPeriod(models.Model):
    class_type = models.ForeignKey(ClassType, on_delete=models.CASCADE, related_name='break_periods')
    break_name = models.CharField(max_length=100)
    start_time = models.TimeField()
    end_time = models.TimeField()

    class Meta:
        ordering = ['class_type_id', 'start_time', 'id']
        constraints = [
            models.CheckConstraint(condition=models.Q(end_time__gt=models.F('start_time')),
                                   name='break_end_after_start'),
            models.UniqueConstraint(fields=['class_type', 'break_name'], name='unique_shift_break_name'),
        ]

    def __str__(self):
        return f'{self.class_type} · {self.break_name}'


class Program(models.Model):
    program_code = models.CharField(max_length=50, unique=True)
    program_title = models.CharField(max_length=200)

    def __str__(self):
        return f'{self.program_code} - {self.program_title}'


class SchedulingSettings(models.Model):
    id = models.PositiveSmallIntegerField(primary_key=True, default=1, editable=False)
    lec_minutes_per_unit = models.PositiveIntegerField(default=60, validators=[MinValueValidator(30)])
    lab_minutes_per_unit = models.PositiveIntegerField(default=180, validators=[MinValueValidator(30)])

    class Meta:
        verbose_name_plural = 'scheduling settings'
        constraints = [
            models.CheckConstraint(condition=models.Q(id=1), name='only_one_scheduling_settings'),
            models.CheckConstraint(condition=models.Q(lec_minutes_per_unit__gte=30, lab_minutes_per_unit__gte=30),
                                   name='unit_minutes_at_least_minimum'),
        ]

    def save(self, *args, **kwargs):
        self.pk = 1
        super().save(*args, **kwargs)

    @classmethod
    def load(cls):
        return cls.objects.filter(pk=1).first() or cls(pk=1)

    def minutes(self, lec_units, lab_units):
        return lec_units * self.lec_minutes_per_unit + lab_units * self.lab_minutes_per_unit


def hours_from_minutes(minutes):
    return minutes // 60 if minutes % 60 == 0 else round(minutes / 60, 6)


def minutes_from_hours(hours):
    return round(Decimal(str(hours)) * 60)


def format_hours(minutes):
    return str(minutes // 60) if minutes % 60 == 0 else f'{minutes // 60}h {minutes % 60}m'


class Teacher(models.Model):
    first_name = models.CharField(max_length=100)
    middle_initial = models.CharField(max_length=10, blank=True)
    last_name = models.CharField(max_length=100)
    is_active = models.BooleanField(default=True)

    def __str__(self):
        return ' '.join(part for part in [self.first_name, self.middle_initial, self.last_name] if part)


class Room(models.Model):
    name = models.CharField(max_length=100, unique=True)
    is_active = models.BooleanField(default=True)

    def __str__(self):
        return self.name


class Subject(models.Model):
    # The source workbook carries an independent SUBCODE. Schedules use code.
    subcode = models.CharField(max_length=50, editable=False)
    code = models.CharField(max_length=50, unique=True)
    title = models.CharField(max_length=200)
    lec_units = models.PositiveIntegerField(default=0)
    lab_units = models.PositiveIntegerField(default=0)
    is_active = models.BooleanField(default=True)

    def save(self, *args, **kwargs):
        if not self.subcode:
            self.subcode = self.code
        return super().save(*args, **kwargs)

    @property
    def total_units(self):
        return self.lec_units + self.lab_units

    @property
    def hours_per_week(self):
        return hours_from_minutes(SchedulingSettings.load().minutes(self.lec_units, self.lab_units))

    def __str__(self):
        return f'{self.code} - {self.title}'


class TeacherSubject(models.Model):
    """Reusable suggestions only. Section teams and scheduled meetings have their own records."""
    teacher = models.ForeignKey(Teacher, on_delete=models.CASCADE, related_name='catalog_links')
    subject = models.ForeignKey(Subject, on_delete=models.CASCADE, related_name='teacher_links')
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=['teacher', 'subject'], name='unique_teacher_catalog_subject'),
        ]


class Curriculum(models.Model):
    STATUS_CHOICES = [('Draft', 'Draft'), ('Published', 'Published')]

    semester = models.ForeignKey(Semester, on_delete=models.PROTECT, related_name='curricula')
    # Existing sections are kept without inventing a program assignment.
    program = models.ForeignKey(Program, on_delete=models.PROTECT, null=True, blank=True, related_name='curricula')
    # A preference for new meetings, never a reservation or a substitute for Meeting.room.
    default_room = models.ForeignKey(Room, on_delete=models.SET_NULL, null=True, blank=True,
                                     related_name='+', editable=False)
    class_type = models.ForeignKey(ClassType, on_delete=models.PROTECT)
    adviser = models.ForeignKey(Teacher, on_delete=models.PROTECT)
    name = models.CharField(max_length=100)
    major = models.CharField(max_length=200, blank=True)
    student_count = models.PositiveIntegerField()
    assignment = models.CharField(max_length=200, blank=True)
    status = models.CharField(max_length=10, choices=STATUS_CHOICES, default='Draft')
    published_teacher_names = models.JSONField(default=dict, editable=False, blank=True)
    published_context = models.JSONField(default=dict, editable=False, blank=True)

    maker = models.ForeignKey(
        'Maker', on_delete=models.PROTECT, null=True, blank=True, related_name='curricula',
    )
    checker = models.ForeignKey(
        'Checker', on_delete=models.PROTECT, null=True, blank=True, related_name='curricula',
    )
    approver = models.ForeignKey(
        'Approver', on_delete=models.PROTECT, null=True, blank=True, related_name='curricula',
    )
    maker_full_name = models.CharField(max_length=200, blank=True)
    maker_position = models.CharField(max_length=200, blank=True)
    checker_full_name = models.CharField(max_length=200, blank=True)
    checker_position = models.CharField(max_length=200, blank=True)
    approver_full_name = models.CharField(max_length=200, blank=True)
    approver_position = models.CharField(max_length=200, blank=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=['semester', 'name'], name='unique_curriculum_name_per_semester'),
        ]

    def room_name(self, room):
        return self.published_context.get('rooms', {}).get(str(room.pk), room.name)

    def capture_teacher_names(self):
        ids = {self.adviser_id}
        for item in self.curriculum_subjects.prefetch_related('additional_assignments', 'meetings'):
            ids.update((item.lec_instructor_id, item.lab_instructor_id))
            ids.update(link.teacher_id for link in item.additional_assignments.all())
            ids.update(meeting.instructor_id for meeting in item.meetings.all())
        names = Teacher.objects.filter(pk__in=ids).values('pk', 'first_name', 'middle_initial', 'last_name')
        self.published_teacher_names = {str(row.pop('pk')): row for row in names}

    def teacher_name(self, teacher):
        if self.status == 'Published':
            saved = self.published_teacher_names.get(str(teacher.pk))
            if saved:
                return ' '.join(saved[field] for field in ('first_name', 'middle_initial', 'last_name') if saved[field])
        return str(teacher)

    def __str__(self):
        return self.name


class CurriculumSubject(models.Model):
    curriculum = models.ForeignKey(Curriculum, on_delete=models.CASCADE, related_name='curriculum_subjects')
    subject = models.ForeignKey(Subject, on_delete=models.PROTECT)
    lec_instructor = models.ForeignKey(
        Teacher,
        on_delete=models.PROTECT,
        related_name='lec_curriculum_subjects',
        null=True,
        blank=True,
    )
    lab_instructor = models.ForeignKey(
        Teacher,
        on_delete=models.PROTECT,
        related_name='lab_curriculum_subjects',
        null=True,
        blank=True,
    )
    copied_lec_units = models.PositiveIntegerField(default=0)
    copied_lab_units = models.PositiveIntegerField(default=0)
    copied_lec_hours = models.DecimalField(max_digits=15, decimal_places=6, default=0)
    copied_lab_hours = models.DecimalField(max_digits=15, decimal_places=6, default=0)
    copied_subject_code = models.CharField(max_length=50, blank=True)
    copied_subject_title = models.CharField(max_length=200, blank=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=['curriculum', 'subject'], name='unique_curriculum_subject'),
        ]

    def instructors_for(self, component):
        # The original FK remains the first choice for existing schedules and clients.
        first = getattr(self, component.lower() + '_instructor')
        others = [] if getattr(self, 'has_additional', True) is False else [
            link.teacher for link in self.additional_assignments.all() if link.component == component]
        return ([first] if first else []) + sorted(others, key=lambda t: t.pk)

    def instructor_ids(self, component):
        return [t.pk for t in self.instructors_for(component)]

    def required_minutes(self, component):
        return minutes_from_hours(self.copied_lec_hours if component == 'LEC' else self.copied_lab_hours)

    def __str__(self):
        return f'{self.curriculum.name} · {self.copied_subject_code or self.subject.code}'


def _interval(start, end):
    return f'{str(start)[:5]}–{str(end)[:5]}'


LUNCH_ERROR = 'Meetings cannot overlap the lunch break (12:00-13:00).'


def break_overlap_error(start, end, class_type_id, periods=None):
    if periods is None:
        periods = BreakPeriod.objects.filter(class_type_id=class_type_id)
    for period in periods:
        if start < period.end_time and end > period.start_time:
            if period.break_name == 'Lunch break' and period.start_time == time(12) and period.end_time == time(13):
                return LUNCH_ERROR
            return f'Meetings cannot overlap {period.break_name} ({period.start_time:%H:%M}-{period.end_time:%H:%M}).'
    return ''


MIN_MEETING_MINUTES = 30
MIN_DURATION_ERROR = f'Meetings must last at least {MIN_MEETING_MINUTES} minutes.'


class MeetingIntervalMixin:
    """Protect admin forms and direct model saves as well as scheduling requests."""

    def _validate_interval(self):
        start = self._meta.get_field('start_time').to_python(self.start_time)
        end = self._meta.get_field('end_time').to_python(self.end_time)
        if start is None or end is None:
            return
        if isinstance(self, Meeting) and self.curriculum_subject_id:
            error = break_overlap_error(start, end, self.curriculum_subject.curriculum.class_type_id)
        elif isinstance(self, SharedTeachingSession):
            # A shared session can span shifts. Each participant is checked separately,
            # including when converting or editing. Reject an interval forbidden in all eligible shifts.
            shifts = ClassType.objects.filter(starts_at__lt=end, ends_at__gt=start)
            errors = [break_overlap_error(start, end, shift.pk) for shift in shifts]
            error = errors[0] if errors and all(errors) else ''
        else:
            error = ''
        if error:
            raise ValidationError(error)
        seconds = ((end.hour - start.hour) * 3600 + (end.minute - start.minute) * 60
                   + end.second - start.second)
        if seconds < MIN_MEETING_MINUTES * 60:
            raise ValidationError(MIN_DURATION_ERROR)

    def clean(self):
        super().clean()
        self._validate_interval()

    def save(self, *args, **kwargs):
        self._validate_interval()
        return super().save(*args, **kwargs)


class Meeting(MeetingIntervalMixin, models.Model):
    COMPONENT_CHOICES = [('LEC', 'LEC'), ('LAB', 'LAB')]
    DAY_CHOICES = [
        ('Monday', 'Monday'),
        ('Tuesday', 'Tuesday'),
        ('Wednesday', 'Wednesday'),
        ('Thursday', 'Thursday'),
        ('Friday', 'Friday'),
        ('Saturday', 'Saturday'),
        ('Sunday', 'Sunday'),
    ]

    curriculum_subject = models.ForeignKey(CurriculumSubject, on_delete=models.CASCADE, related_name='meetings')
    shared_session = models.ForeignKey(
        'SharedTeachingSession', null=True, blank=True, on_delete=models.PROTECT,
        related_name='meetings', editable=False,
    )
    instructor = models.ForeignKey(Teacher, on_delete=models.PROTECT)
    room = models.ForeignKey(Room, on_delete=models.PROTECT)
    component = models.CharField(max_length=3, choices=COMPONENT_CHOICES)
    day = models.CharField(max_length=9, choices=DAY_CHOICES)
    start_time = models.TimeField()
    end_time = models.TimeField()

    def __str__(self):
        return f'{self.curriculum_subject} · {self.component} · {self.day} {_interval(self.start_time, self.end_time)} · {self.room}'

    class Meta:
        constraints = [
            models.CheckConstraint(condition=models.Q(end_time__gt=models.F('start_time')), name='meeting_end_after_start'),
            models.UniqueConstraint(fields=['shared_session', 'curriculum_subject'],
                                    name='unique_session_meeting_subject'),
        ]


class AdditionalInstructor(models.Model):
    curriculum_subject = models.ForeignKey(CurriculumSubject, on_delete=models.CASCADE,
                                           related_name='additional_assignments')
    component = models.CharField(max_length=3, choices=Meeting.COMPONENT_CHOICES)
    teacher = models.ForeignKey(Teacher, on_delete=models.PROTECT, related_name='additional_assignments')

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=['curriculum_subject', 'component', 'teacher'],
                                    name='unique_additional_instructor'),
        ]


class Signatory(models.Model):
    role = models.CharField(max_length=100, blank=True)
    full_name = models.CharField(max_length=200, blank=True)
    position = models.CharField(max_length=200, blank=True)

    class Meta:
        verbose_name_plural = 'signatories'

    def __str__(self):
        return ' · '.join(filter(None, (self.role, self.full_name, self.position))) or f'Legacy signatory #{self.pk}'


def _normalize_person(value):
    return ' '.join(str(value).split()).casefold()


class ScheduleSignatoryBase(models.Model):
    full_name = models.CharField(max_length=200)
    position = models.CharField(max_length=200)
    status = models.CharField(max_length=6, null=True, blank=True, default=None, db_collation='utf8mb4_bin')
    normalized_full_name = models.CharField(max_length=200, editable=False)
    normalized_position = models.CharField(max_length=200, editable=False)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        abstract = True

    def save(self, *args, **kwargs):
        self.normalized_full_name = _normalize_person(self.full_name)
        self.normalized_position = _normalize_person(self.position)
        super().save(*args, **kwargs)

    def __str__(self):
        return f'{self.full_name} - {self.position}'


class Maker(ScheduleSignatoryBase):
    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=['normalized_full_name', 'normalized_position'],
                name='unique_maker_person',
            ),
            models.UniqueConstraint(fields=['status'], name='unique_maker_latest'),
            models.CheckConstraint(
                condition=models.Q(status__isnull=True) | models.Q(status='latest'),
                name='maker_status_null_or_latest',
            ),
        ]


class Checker(ScheduleSignatoryBase):
    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=['normalized_full_name', 'normalized_position'],
                name='unique_checker_person',
            ),
            models.UniqueConstraint(fields=['status'], name='unique_checker_latest'),
            models.CheckConstraint(
                condition=models.Q(status__isnull=True) | models.Q(status='latest'),
                name='checker_status_null_or_latest',
            ),
        ]


class Approver(ScheduleSignatoryBase):
    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=['normalized_full_name', 'normalized_position'],
                name='unique_approver_person',
            ),
            models.UniqueConstraint(fields=['status'], name='unique_approver_latest'),
            models.CheckConstraint(
                condition=models.Q(status__isnull=True) | models.Q(status='latest'),
                name='approver_status_null_or_latest',
            ),
        ]


CTU_SCHOOL_NAME = "Cebu Technological University"


class SchoolSettings(models.Model):
    campus_name = models.CharField(max_length=200, blank=True, default='ARGAO CAMPUS- GINATILAN EXTENSION')
    school_address = models.CharField(max_length=200, default='Ginatilan, Cebu')
    # Keep legacy storage for backwards compatibility; the CTU print assets stay unchanged.
    header_text = models.CharField(max_length=300, blank=True)
    logo_files = models.JSONField(default=list, blank=True)
    footer_logo_files = models.JSONField(default=list, blank=True)
    print_options = models.JSONField(default=dict, blank=True)
    header_logo = models.FileField(upload_to='school-branding/', blank=True)
    footer_logo = models.FileField(upload_to='school-branding/', blank=True)

    class Meta:
        verbose_name_plural = 'school settings'

    def __str__(self):
        return self.campus_name or CTU_SCHOOL_NAME

    def save(self, *args, **kwargs):
        self.pk = 1
        super().save(*args, **kwargs)

    @classmethod
    def load(cls):
        return cls.objects.filter(pk=1).first() or cls(pk=1)


class SharedTeachingSession(MeetingIntervalMixin, models.Model):
    TYPES = [('combined', 'Combined Class'), ('rotating', 'Rotating Instructor')]
    session_type = models.CharField(max_length=12, choices=TYPES, default='combined')
    instructor = models.ForeignKey(Teacher, on_delete=models.PROTECT)
    room = models.ForeignKey(Room, null=True, blank=True, on_delete=models.PROTECT)
    component = models.CharField(max_length=3, choices=Meeting.COMPONENT_CHOICES)
    day = models.CharField(max_length=9, choices=Meeting.DAY_CHOICES)
    start_time = models.TimeField()
    end_time = models.TimeField()
    authorization_status = models.CharField(max_length=20, default='Authorized')

    def __str__(self):
        return f'{self.get_session_type_display()} · {self.instructor} · {self.day} {_interval(self.start_time, self.end_time)}'

    class Meta:
        constraints = [
            models.CheckConstraint(condition=models.Q(end_time__gt=models.F('start_time')), name='shared_session_end_after_start'),
            models.CheckConstraint(
                condition=(models.Q(session_type='combined', room__isnull=False)
                           | models.Q(session_type='rotating', room__isnull=True)),
                name='shared_room_matches_type',
            ),
        ]


class SharedTeachingSessionParticipant(models.Model):
    # Only rotations override the common classroom.
    assigned_room = models.ForeignKey(Room, null=True, blank=True, on_delete=models.PROTECT)
    shared_session = models.ForeignKey(SharedTeachingSession, on_delete=models.CASCADE, related_name='participants')
    curriculum = models.ForeignKey(Curriculum, on_delete=models.CASCADE)
    curriculum_subject = models.ForeignKey(CurriculumSubject, on_delete=models.CASCADE)
    component = models.CharField(max_length=3, choices=Meeting.COMPONENT_CHOICES)

    @property
    def classroom(self):
        return self.assigned_room or self.shared_session.room

    def __str__(self):
        return f'{self.curriculum_subject} · {self.component} · {self.classroom} · {self.shared_session}'

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=['shared_session', 'curriculum_subject'],
                                    name='unique_session_participant_subject'),
            models.UniqueConstraint(fields=['shared_session', 'assigned_room'],
                                    name='unique_rotation_room'),
        ]


class SharedSessionAuthorization(models.Model):
    # Retain the original group identifier after deletion or dissolution.
    session_id = models.PositiveBigIntegerField(db_index=True)
    director = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT)
    authorized_at = models.DateTimeField(auto_now_add=True)
    action = models.CharField(max_length=12)
    details = models.JSONField()

    def __str__(self):
        return f'Session #{self.session_id} · {self.action} · {self.director} · {self.authorized_at:%Y-%m-%d %H:%M}'


class UnavailablePeriod(models.Model):
    """Recurring weekly restriction for one resource in one academic term."""
    semester = models.ForeignKey(Semester, on_delete=models.PROTECT, related_name='restrictions')
    teacher = models.ForeignKey(Teacher, null=True, on_delete=models.CASCADE)
    room = models.ForeignKey(Room, null=True, on_delete=models.CASCADE)
    day = models.CharField(max_length=9, choices=Meeting.DAY_CHOICES)
    start_time = models.TimeField()
    end_time = models.TimeField()

    class Meta:
        constraints = [
            models.CheckConstraint(condition=(
                models.Q(teacher__isnull=False, room__isnull=True) |
                models.Q(teacher__isnull=True, room__isnull=False)
            ), name='one_unavailable_resource'),
            models.CheckConstraint(condition=models.Q(start_time__lt=models.F('end_time')),
                                   name='positive_unavailable_period'),
        ]


class DirectorActivity(models.Model):
    director = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT)
    created = models.DateTimeField(auto_now_add=True)
    action = models.CharField(max_length=100)
    description = models.TextField()


class RecycledRecord(models.Model):
    created = models.DateTimeField(auto_now_add=True)
    kind = models.CharField(max_length=20)
    label = models.CharField(max_length=200)
    snapshot = models.JSONField()


class Official(models.Model):
    """Fixed identities. Changing the name or title creates a separate identity."""
    full_name = models.CharField(max_length=200, db_collation='utf8mb4_bin')
    position = models.CharField(max_length=200, db_collation='utf8mb4_bin')

    class Meta:
        constraints = [models.UniqueConstraint(fields=['full_name', 'position'], name='unique_signing_official')]


class SignatureAsset(models.Model):
    # Immutable, re-encoded PNG. No public storage URL or user-supplied filename.
    official = models.ForeignKey(Official, on_delete=models.PROTECT)
    png = models.BinaryField(editable=False)
    created = models.DateTimeField(auto_now_add=True)


class SignaturePlacement(models.Model):
    role = models.CharField(max_length=10, choices=[
        ('maker', 'Prepared by'), ('checker', 'Certified True & Correct'), ('approver', 'Approved'),
    ])
    asset = models.ForeignKey(SignatureAsset, on_delete=models.PROTECT, null=True, blank=True)
    scale = models.PositiveSmallIntegerField(default=85)
    offset_x = models.SmallIntegerField(default=0)
    offset_y = models.SmallIntegerField(default=0)

    class Meta:
        abstract = True


class SignatoryAssignment(SignaturePlacement):
    official = models.ForeignKey(Official, on_delete=models.PROTECT)

    class Meta:
        constraints = [models.UniqueConstraint(fields=['role'], name='unique_default_signatory_role')]


class SignatorySnapshot(SignaturePlacement):
    curriculum = models.ForeignKey(Curriculum, on_delete=models.CASCADE, related_name='signatory_snapshots')
    full_name = models.CharField(max_length=200, blank=True)
    position = models.CharField(max_length=200, blank=True)
    print_digest = models.CharField(max_length=64, blank=True)
    authorized_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT, null=True, blank=True)
    created = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=['curriculum', 'role'], name='unique_print_signatory_role'),
        ]


class InstructorOverlap(models.Model):
    """One director approval for two distinct class meetings. Never grants room access."""
    first = models.ForeignKey(Meeting, on_delete=models.CASCADE, related_name='overlaps_as_first')
    second = models.ForeignKey(Meeting, on_delete=models.CASCADE, related_name='overlaps_as_second')
    scope = models.JSONField(editable=False)
    director = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT, null=True, editable=False)
    approved_at = models.DateTimeField(auto_now_add=True)
    legacy_session_id = models.PositiveBigIntegerField(null=True, editable=False)

    class Meta:
        constraints = [
            models.CheckConstraint(condition=models.Q(first_id__lt=models.F('second_id')), name='ordered_overlap_pair'),
            models.UniqueConstraint(fields=['first', 'second'], name='unique_overlap_pair'),
            models.CheckConstraint(condition=models.Q(director__isnull=False) | models.Q(legacy_session_id__isnull=False),
                                   name='overlap_authority_required'),
        ]
