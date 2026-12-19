"""CR-T06..08 against the built editor on the existing isolated spa_test."""
from .models import ClassType, Curriculum, CurriculumSubject, Meeting, Semester
from .stage_c_browser import MeetingEditorFixture


class AvailabilityBrowser(MeetingEditorFixture):
    def setUp(self):
        super().setUp()
        term = self.curriculum.semester
        other_term = self.fixture(Semester, school_year=term.school_year, term='2')
        night = self.fixture(ClassType, name='Night', starts_at='16:00', ends_at='21:00')

        def book(name, day, start, end, *, semester=term, hours=None, teacher=None, room=None):
            section = self.fixture(Curriculum, name=name, semester=semester, student_count=15,
                                   class_type=hours or self.curriculum.class_type, adviser=self.other)
            item = self.fixture(CurriculumSubject, curriculum=section, subject=self.meeting.curriculum_subject.subject,
                                copied_subject_code='AV01', copied_subject_title='Availability sample', copied_lec_hours=2)
            self.fixture(Meeting, curriculum_subject=item, component='LEC', day=day, instructor=teacher or self.meeting.instructor,
                         room=room or self.room_b, start_time=start, end_time=end)

        book('Draft C', 'Monday', '09:11', '09:49')
        book('Other term', 'Wednesday', '10:00', '11:00', semester=other_term)
        book('Evening', 'Sunday', '19:13', '20:02', hours=night)
        book('Late class', 'Saturday', '18:42', '19:27', hours=night)
        book('Room only', 'Monday', '14:00', '15:00', teacher=self.other, room=self.meeting.room)

    def test_cr_t06_shading(self):
        self.browser('06')

    def test_cr_t07_intervals(self):
        self.browser('07')

    def test_cr_t08_conflicts(self):
        before = list(Meeting.objects.order_by('pk').values())
        self.browser('08')
        self.assertEqual(list(Meeting.objects.order_by('pk').values()), before)
        self.assertEqual(self.curriculum.status, 'Published')
