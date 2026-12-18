from django.contrib import admin

from .models import (
    ClassType,
    Curriculum,
    CurriculumSubject,
    Meeting,
    Room,
    SchoolSettings,
    SchoolYear,
    Semester,
    SharedTeachingSession,
    SharedTeachingSessionParticipant,
    Signatory,
    Subject,
    Teacher,
)

admin.site.register(SchoolYear)
admin.site.register(Semester)
admin.site.register(ClassType)
admin.site.register(Teacher)
admin.site.register(Room)
admin.site.register(Subject)
admin.site.register(Curriculum)
admin.site.register(CurriculumSubject)
admin.site.register(Meeting)
admin.site.register(Signatory)
admin.site.register(SchoolSettings)
admin.site.register(SharedTeachingSession)
admin.site.register(SharedTeachingSessionParticipant)
