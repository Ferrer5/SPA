from django.core.management.base import BaseCommand

from core.models import ClassType, Room, SchoolYear, Semester


class Command(BaseCommand):
    help = 'Create safe synthetic P1 development data.'

    def handle(self, *args, **options):
        school_year, _ = SchoolYear.objects.get_or_create(name='2026-2027')
        for term in ('1', '2'):
            Semester.objects.get_or_create(school_year=school_year, term=term)

        ClassType.objects.get_or_create(
            name='Day',
            defaults={'starts_at': '07:00', 'ends_at': '19:00'},
        )
        ClassType.objects.get_or_create(
            name='Night',
            defaults={'starts_at': '16:00', 'ends_at': '21:00'},
        )
        Room.objects.get_or_create(name='ROOM 101', defaults={'is_active': True})
        self.stdout.write(self.style.SUCCESS('P1 synthetic data seeded.'))
