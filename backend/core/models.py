from datetime import time

from django.conf import settings
from django.core.exceptions import ValidationError
from django.db import models


class SchoolYear(models.Model):
    name = models.CharField(max_length=20, unique=True)

    def __str__(self):
        return self.name


class Semester(models.Model):
    TERM_CHOICES = [('1', '1st Semester'), ('2', '2nd Semester')]

    school_year = models.ForeignKey(SchoolYear, on_delete=models.PROTECT, related_name='semesters')
    term = models.CharField(max_length=1, choices=TERM_CHOICES)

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

    def __str__(self):
        return self.name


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
    code = models.CharField(max_length=50, unique=True)
    title = models.CharField(max_length=200)
    lec_units = models.PositiveIntegerField(default=0)
    lab_units = models.PositiveIntegerField(default=0)
    is_active = models.BooleanField(default=True)

    @property
    def total_units(self):
        return self.lec_units + self.lab_units

    @property
    def hours_per_week(self):
        return (self.lec_units * 1) + (self.lab_units * 3)

    def __str__(self):
        return f'{self.code} - {self.title}'


class Curriculum(models.Model):
    STATUS_CHOICES = [('Draft', 'Draft'), ('Published', 'Published')]

    semester = models.ForeignKey(Semester, on_delete=models.PROTECT, related_name='curricula')
    class_type = models.ForeignKey(ClassType, on_delete=models.PROTECT)
    adviser = models.ForeignKey(Teacher, on_delete=models.PROTECT)
    name = models.CharField(max_length=100)
    major = models.CharField(max_length=200, blank=True)
    student_count = models.PositiveIntegerField()
    assignment = models.CharField(max_length=200, blank=True)
    status = models.CharField(max_length=10, choices=STATUS_CHOICES, default='Draft')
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
    copied_lec_hours = models.PositiveIntegerField(default=0)
    copied_lab_hours = models.PositiveIntegerField(default=0)
    copied_subject_code = models.CharField(max_length=50, blank=True)
    copied_subject_title = models.CharField(max_length=200, blank=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=['curriculum', 'subject'], name='unique_curriculum_subject'),
        ]

    def __str__(self):
        return f'{self.curriculum.name} · {self.copied_subject_code or self.subject.code}'


def _interval(start, end):
    return f'{str(start)[:5]}–{str(end)[:5]}'


LUNCH_ERROR = 'Meetings cannot overlap the lunch break (12:00-13:00).'


def overlaps_lunch(start, end):
    return start < time(13) and end > time(12)


MIN_MEETING_MINUTES = 30
MIN_DURATION_ERROR = f'Meetings must last at least {MIN_MEETING_MINUTES} minutes.'


class MeetingIntervalMixin:
    """Protect admin forms and direct model saves as well as scheduling requests."""

    def _validate_interval(self):
        start = self._meta.get_field('start_time').to_python(self.start_time)
        end = self._meta.get_field('end_time').to_python(self.end_time)
        if start is None or end is None:
            return
        if overlaps_lunch(start, end):
            raise ValidationError(LUNCH_ERROR)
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


class SchoolSettings(models.Model):
    header_text = models.CharField(max_length=300, blank=True)
    logo_files = models.JSONField(default=list, blank=True)
    footer_logo_files = models.JSONField(default=list, blank=True)
    print_options = models.JSONField(default=dict, blank=True)
    header_logo = models.FileField(upload_to='school-branding/', blank=True)
    footer_logo = models.FileField(upload_to='school-branding/', blank=True)

    class Meta:
        verbose_name_plural = 'school settings'

    def __str__(self):
        return self.header_text or 'School settings'

    def save(self, *args, **kwargs):
        self.pk = 1
        super().save(*args, **kwargs)

    @classmethod
    def load(cls):
        return cls.objects.first() or cls()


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
