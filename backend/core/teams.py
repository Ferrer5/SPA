"""One roster for both director workflows. Bookings are a subset of that roster."""
import hashlib
import json

from django.db.models import Prefetch
from rest_framework.exceptions import ValidationError

from .director import Conflict, draft, record
from .models import AdditionalInstructor, CurriculumSubject, Meeting, Teacher
from .serializers import effective_code


def team_rows(term):
    return CurriculumSubject.objects.filter(curriculum__semester=term).select_related(
        'curriculum__semester__school_year', 'subject', 'lec_instructor', 'lab_instructor').prefetch_related(
        Prefetch('additional_assignments', queryset=AdditionalInstructor.objects.select_related('teacher')),
        Prefetch('meetings', queryset=Meeting.objects.order_by('pk'))
    ).order_by('curriculum__name', 'pk')


def team_entry(item, component, teacher_id):
    section = item.curriculum
    team = item.instructor_ids(component)
    meetings = [m for m in item.meetings.all() if m.component == component]
    booked = [m for m in meetings if teacher_id == m.instructor_id]
    booked_minutes = sum((m.end_time.hour - m.start_time.hour) * 60 + m.end_time.minute - m.start_time.minute
                         for m in booked)
    state = [section.semester_id, section.pk, section.name, section.status, item.pk, effective_code(item),
             component, item.required_minutes(component), team,
             [[m.pk, m.instructor_id, m.room_id, m.day, str(m.start_time), str(m.end_time),
               m.shared_session_id] for m in meetings]]
    return {
        'id': item.pk, 'section': section.name, 'code': effective_code(item),
        'title': item.copied_subject_title or item.subject.title, 'component': component,
        'units': getattr(item, 'copied_' + component.lower() + '_units'),
        'minutes': item.required_minutes(component), 'status': section.status,
        'instructors': team, 'booked': len(booked), 'booked_minutes': booked_minutes,
        'shared': any(m.shared_session_id for m in booked),
        'revision': hashlib.sha256(json.dumps(state).encode()).hexdigest(),
    }


def checked_team(ids):
    if not isinstance(ids, list) or any(type(pk) is not int or not 0 < pk < 2**63 for pk in ids):
        raise ValidationError({'detail': 'Choose valid instructor IDs.'})
    if len(set(ids)) != len(ids):
        raise ValidationError({'detail': 'Choose each instructor only once.'})
    if Teacher.objects.select_for_update().filter(pk__in=ids, is_active=True).count() != len(ids):
        raise Conflict('An instructor is missing or inactive. Refresh and retry.')


def set_team(request, item, component, ids, *, transferring=False):
    draft(item.curriculum)
    checked_team(ids)
    if not item.required_minutes(component) and ids:
        raise ValidationError({'detail': f'{effective_code(item)} has no {component} hours.'})
    old = item.instructor_ids(component)
    if old == ids:
        return
    meetings = [m for m in item.meetings.all() if m.component == component]
    if not transferring and any(m.instructor_id not in ids for m in meetings):
        raise Conflict('Reassign this instructor’s class meetings before removing them.')
    field = component.lower() + '_instructor'
    setattr(item, field + '_id', ids[0] if ids else None)
    item.save(update_fields=[field])
    item.additional_assignments.filter(component=component).delete()
    AdditionalInstructor.objects.bulk_create([
        AdditionalInstructor(curriculum_subject=item, component=component, teacher_id=pk) for pk in ids[1:]
    ])
    getattr(item, '_prefetched_objects_cache', {}).pop('additional_assignments', None)

    def names(keys):
        return ', '.join(f'{t} (T-{t.pk:03d})' for t in Teacher.objects.filter(pk__in=keys).order_by('pk')) or 'Unassigned'
    record(request, 'Instructor assignment',
           f'{item.curriculum.semester} · {item.curriculum.name} · {effective_code(item)} {component} · '
           f'{names(old)} → {names(ids)} · {len(meetings)} scheduled meetings')


def edit_teacher_assignments(request, term, teacher, changes):
    if not teacher.is_active or not isinstance(changes, list) or not changes:
        raise ValidationError({'detail': 'Choose an active instructor and draft subjects.'})
    pending = {}
    for row in changes:
        if (not isinstance(row, dict) or type(row.get('id')) is not int or not 0 < row['id'] < 2**63
                or row.get('component') not in ('LEC', 'LAB') or type(row.get('assigned')) is not bool):
            raise ValidationError({'detail': 'Invalid assignment change.'})
        pending[row['id'], row['component']] = row
    if len(pending) != len(changes):
        raise ValidationError({'detail': 'Choose each section and component once.'})
    # The caller serializes director writes. Validate the complete batch before altering any team.
    updates = []
    for item in team_rows(term).filter(pk__in={pk for pk, _ in pending}).select_for_update():
        for component in ('LEC', 'LAB'):
            row = pending.get((item.pk, component))
            if not row:
                continue
            draft(item.curriculum)
            entry = team_entry(item, component, teacher.pk)
            ids = entry['instructors']
            if (entry['revision'] != row.get('revision') or row['assigned'] == (teacher.pk in ids)):
                raise Conflict('The instructor assignments or class meetings changed. Reopen Assign subjects and review again.')
            if row['assigned']:
                ids.append(teacher.pk)
            else:
                ids.remove(teacher.pk)
            updates.append((item, component, ids))
    if len(updates) != len(changes):
        raise Conflict('A subject or section changed. Reopen Assign subjects and try again.')
    for item, component, ids in updates:
        set_team(request, item, component, ids)
    return f'Updated {len(updates)} assignments for {teacher} in {term}.'
