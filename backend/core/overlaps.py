"""Director approval is limited to the instructor and two specific meeting intervals."""
from collections import defaultdict

from django.core import signing
from django.db.models import Q

from .director import Conflict, record
from .models import InstructorOverlap
from .serializers import effective_code


def scope(row):
    section = row.curriculum_subject.curriculum
    return [section.semester_id, section.pk, row.curriculum_subject_id, row.component,
            row.instructor_id, row.day, row.start_time.isoformat(), row.end_time.isoformat()]


def pair(a, b):
    return (a, b) if a.pk < b.pk else (b, a)


def permissions(ids):
    if not ids:
        return {}
    return {(a, b): saved for a, b, saved in InstructorOverlap.objects.filter(
        Q(first_id__in=ids) | Q(second_id__in=ids)).values_list('first_id', 'second_id', 'scope')}


def authorized(a, b, grants):
    if not a.pk or not b.pk:
        return False
    left, right = pair(a, b)
    return grants.get((left.pk, right.pk)) == [scope(left), scope(right)]


def describe(row):
    item = row.curriculum_subject
    return dict(id=row.pk, section=item.curriculum.name, code=effective_code(item), component=row.component,
                room=row.room.name, room_id=row.room_id, instructor=item.curriculum.teacher_name(row.instructor), day=row.day,
                start=row.start_time.strftime('%H:%M'), end=row.end_time.strftime('%H:%M'), scope=scope(row))


def review(candidate, previous, others):
    return {'proposed': describe(candidate), 'previous': describe(previous) if previous else None,
            'existing': [describe(row) for row in others]}


SALT = 'core.instructor-overlap.review'


def preview(user, proposal):
    return {'review': proposal, 'confirmation': signing.dumps([user.pk, proposal], salt=SALT, compress=True)}


def check_confirmation(user, token, proposal):
    try:
        if isinstance(token, str) and signing.loads(token, salt=SALT, max_age=600) == [user.pk, proposal]:
            return
    except signing.BadSignature:
        pass
    raise Conflict('The overlap changed or the review expired. Review the meetings again.')


def clear(meeting):
    InstructorOverlap.objects.filter(Q(first=meeting) | Q(second=meeting)).delete()


def approve(request, meeting, others):
    for row in others:
        a, b = pair(meeting, row)
        InstructorOverlap.objects.update_or_create(first=a, second=b,
            defaults={'director': request.user, 'scope': [scope(a), scope(b)], 'legacy_session_id': None})
        record(request, 'Approved instructor overlap',
               f'Instructor #{a.instructor_id} · meetings #{a.pk} and #{b.pk} · {a.day} '
               f'{a.start_time:%H:%M}–{a.end_time:%H:%M} and {b.start_time:%H:%M}–{b.end_time:%H:%M}')


def teaching_minutes(rows):
    """Count elapsed teaching time once, even for partial overlaps."""
    times = defaultdict(list)
    for row in rows:
        start = row['start_time']
        minute = int(start[:2]) * 60 + int(start[3:5])
        times[row['semester'], row['day']].append((minute, minute + row['minutes']))
    total = 0
    for intervals in times.values():
        end = 0
        for start, stop in sorted(intervals):
            total += max(0, stop - max(start, end))
            end = max(end, stop)
    return total
