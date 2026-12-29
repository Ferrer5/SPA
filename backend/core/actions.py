"""Director-only actions. Multi-record writes are all-or-nothing."""
from decimal import Decimal

from django.contrib.auth import get_user_model
from django.db import IntegrityError, transaction
from django.db.models import Q
from django.http import HttpResponse
from django.shortcuts import get_object_or_404
from openpyxl import Workbook
from rest_framework import serializers
from rest_framework.decorators import api_view, permission_classes
from rest_framework.exceptions import ValidationError
from rest_framework.response import Response

from . import views
from .director import Conflict, draft, editable, protect_bookings, record
from .models import (
    BreakPeriod, Curriculum, CurriculumSubject, Department, DirectorActivity,
    Meeting, Program, RecycledRecord, Room, SchedulingSettings, SchoolYear,
    Semester, SharedTeachingSessionParticipant, Subject, Teacher, UnavailablePeriod,
)
from .serializers import CurriculumCreateSerializer, CurriculumSerializer, SchoolYearSerializer, effective_code
from .signatories import ROLES, select_signatories
from .subject_files import subject_workbook

RESOURCES = {'teachers': Teacher, 'rooms': Room, 'subjects': Subject}


def identifier(value):
    return serializers.IntegerField(min_value=1, max_value=2**63 - 1).run_validation(value)


def selected(query, values):
    ids = serializers.ListField(child=serializers.IntegerField(min_value=1, max_value=2**63 - 1),
                                allow_empty=False).run_validation(values)
    rows = list(query.filter(pk__in=ids).order_by('pk'))
    if len(rows) != len(ids):
        raise Conflict('Selection changed. Refresh the list and select the records again.')
    return rows


def summary(year):
    sections = Curriculum.objects.filter(semester__school_year=year)
    items = CurriculumSubject.objects.filter(curriculum__in=sections)
    meetings = Meeting.objects.filter(curriculum_subject__in=items)
    instructors = set(meetings.values_list('instructor_id', flat=True))
    for field in ['lec_instructor_id', 'lab_instructor_id']:
        instructors.update(items.values_list(field, flat=True))
    return {
        'terms': year.semesters.count(), 'sections': sections.count(), 'published': sections.filter(status='Published').count(),
        'subjects': items.values('subject').distinct().count(), 'instructors': len(instructors - {None}),
        'meetings': meetings.count(), 'restrictions': UnavailablePeriod.objects.filter(semester__school_year=year).count(),
    }


def copy_section(section, term, name):
    editable(term.school_year)
    if not section.adviser.is_active:
        raise Conflict(f'{section.name} needs an active adviser.')
    if term.curricula.filter(name=name).exists():
        raise Conflict(f'{name} already exists in {term}. Choose another section name.')
    # Carry forward structure only. Keep saved subject hours, never reuse bookings.
    fields = ['program_id', 'class_type_id', 'adviser_id', 'major', 'student_count', 'assignment']
    fields += [role + suffix for role, *_ in ROLES for suffix in ('_id', '_full_name', '_position')]
    new = Curriculum.objects.create(semester=term, name=name, **{f: getattr(section, f) for f in fields})
    for item in section.curriculum_subjects.select_related('subject'):
        if not item.subject.is_active:
            raise Conflict(f'{effective_code(item)} is inactive. Review the subject list before copying.')
        item.pk = None
        item.curriculum = new
        item.lec_instructor = item.lab_instructor = None
        item.save(force_insert=True)
    return new


def year_action(year, action, data):
    if action == 'copy':
        serializer = SchoolYearSerializer(data={'name': data.get('name')})
        serializer.is_valid(raise_exception=True)
        new = serializer.save()
        for term in year.semesters.all():
            target = Semester.objects.create(school_year=new, name=term.name, term=term.term)
            if data.get('sections') is True:
                for section in term.curricula.all():
                    copy_section(section, target, section.name)
        return f'Created {new.name} from {year.name}.'
    if action == 'restore' and year.archived:
        year.archived = False
    elif year.archived:
        raise Conflict('Restore this year before making changes.')
    elif action == 'unlock':
        year.locked = False
    elif action == 'lock':
        year.locked = True
    elif action == 'current':
        SchoolYear.objects.filter(is_current=True).update(is_current=None)
        year.is_current = True
    elif action == 'unset' and year.is_current:
        year.is_current = None
    elif action == 'archive':
        year.archived = True
        year.is_current = None
    elif action == 'rename':
        editable(year)
        if Curriculum.objects.filter(semester__school_year=year, status='Published').exists():
            raise Conflict('This year appears on published schedules. Unpublish them before renaming.')
        serializer = SchoolYearSerializer(year, data={'name': data.get('name')})
        serializer.is_valid(raise_exception=True)
        old = year.name
        serializer.save()
        return f'Renamed {old} to {year.name}.'
    elif action == 'delete':
        editable(year)
        if year.is_current:
            raise Conflict('Set another year as current before deleting this year.')
        if Curriculum.objects.filter(semester__school_year=year).exists() or year.semesters.filter(
                restrictions__isnull=False).exists():
            raise Conflict('This year contains curricula or unavailable periods. Archive it to retain its records.')
        terms = list(year.semesters.values('id', 'name', 'term'))
        RecycledRecord.objects.create(kind='year', label=year.name, snapshot={'terms': terms})
        year.semesters.all().delete()
        year.delete()
        return f'Moved {year.name} and {len(terms)} empty terms to the recycle bin.'
    else:
        raise ValidationError({'detail': 'Invalid school year action.'})
    year.save()
    return f'{year.name} updated.'


def recycle(section):
    if Meeting.objects.filter(curriculum_subject__curriculum=section).exists() or (
            SharedTeachingSessionParticipant.objects.filter(curriculum=section).exists()):
        raise Conflict('Remove or reset meetings before deleting this draft. Review any shared sessions first.')
    def snapshot(obj, exclude):
        result = {}
        for field in obj._meta.concrete_fields:
            if not field.primary_key and field.name not in exclude:
                value = getattr(obj, field.attname)
                result[field.attname] = str(value) if isinstance(value, Decimal) else value
        return result
    RecycledRecord.objects.create(kind='draft', label=section.name, snapshot={
        'section': snapshot(section, []),
        'items': [snapshot(item, ['curriculum']) for item in section.curriculum_subjects.all()],
    })
    section.delete()


def recover(pk):
    deleted = get_object_or_404(RecycledRecord.objects.select_for_update(), pk=pk)
    data = deleted.snapshot
    if deleted.kind == 'year':
        year = SchoolYear.objects.create(name=deleted.label)
        for saved in data['terms']:
            term = Semester.objects.create(school_year=year, term=saved['term'], name=saved['name'])
            # Reattach recycled drafts to the restored term without reusing a stale primary key.
            for linked in RecycledRecord.objects.filter(kind='draft', snapshot__section__semester_id=saved['id']):
                linked.snapshot['section']['semester_id'] = term.pk
                linked.save(update_fields=['snapshot'])
    else:
        term = Semester.objects.filter(pk=data['section']['semester_id']).first()
        if not term:
            raise Conflict('Original term no longer exists. Restore the school year and term first.')
        editable(term.school_year)
        if not Teacher.objects.filter(pk=data['section']['adviser_id'], is_active=True).exists():
            raise Conflict('Reactivate the adviser first.')
        teachers = {item[field] for item in data['items'] for field in ('lec_instructor_id', 'lab_instructor_id')}
        if Teacher.objects.filter(pk__in=teachers, is_active=False).exists():
            raise Conflict('Reactivate the assigned instructors first.')
        section = Curriculum.objects.create(**data['section'])
        for item in data['items']:
            CurriculumSubject.objects.create(curriculum=section, **item)
    deleted.delete()
    return f'Restored {deleted.label}.'


def save_signatories(section, data):
    fields = [role + suffix for role, *_ in ROLES for suffix in ('_full_name', '_position')]
    serializer = CurriculumCreateSerializer(section, data={f: data.get(f) for f in fields}, partial=True)
    serializer.is_valid(raise_exception=True)
    serializer.save(**select_signatories(serializer.validated_data))


def save_instructors(section, data):
    assignments = data.get('assignments')
    if not isinstance(assignments, dict) or not assignments:
        raise ValidationError({'detail': 'Choose at least one subject.'})
    for pk, values in assignments.items():
        item = get_object_or_404(section.curriculum_subjects, pk=identifier(pk))
        if not isinstance(values, dict):
            raise ValidationError({'detail': 'Invalid assignment.'})
        for kind in ('lec', 'lab'):
            if kind not in values or not item.required_minutes(kind.upper()):
                continue
            teacher = get_object_or_404(Teacher, pk=identifier(values[kind]), is_active=True) if values[kind] else None
            bookings = item.meetings.filter(component=kind.upper())
            if bookings.exclude(instructor=teacher).exists():
                raise Conflict('Use Reassign classes to transfer existing meetings first.')
            setattr(item, kind + '_instructor', teacher)
        item.save(update_fields=['lec_instructor', 'lab_instructor'])


def section_action(action, data, request):
    if action == 'export':
        query = Curriculum.objects.select_related('semester__school_year', 'program', 'class_type').prefetch_related(
            'curriculum_subjects__meetings')
        return export_records('curricula', selected(query, data.get('ids')))
    rows = selected(Curriculum.objects.select_for_update(), data.get('ids'))
    if action not in ('copy', 'publish') and len(rows) != 1:
        raise ValidationError({'detail': 'Select one curriculum.'})
    for section in rows:
        if action == 'copy':
            target = get_object_or_404(Semester, pk=identifier(data.get('term')))
            name = serializers.CharField(max_length=100).run_validation(data.get('name', section.name))
            copy_section(section, target, name)
            continue
        editable(section.semester.school_year)
        if action == 'unpublish' and section.status == 'Published':
            section.status = 'Draft'
            section.save(update_fields=['status'])
            continue
        draft(section)
        if action == 'details' or (action == 'instructors' and 'digest' in data):
            views.check_draft_version(section, data.get('digest'))
        if action == 'publish':
            state = views._director_curriculum_data(section)
            if not state['publish_ready'] or not views._curriculum_is_complete(section):
                raise Conflict(f'{section.name} is incomplete or has conflicts. No sections were published.')
            digests = data.get('digests')
            if not isinstance(digests, dict) or digests.get(str(section.pk)) != state['schedule_digest']:
                raise Conflict('A schedule changed. Validate the selection again before publishing.')
            views.publish_section(request, section, state)
        elif action == 'reset':
            if data.get('digest') != views._director_curriculum_data(section)['schedule_digest']:
                raise Conflict('The schedule changed. Review the meetings before resetting.')
            meetings = Meeting.objects.filter(curriculum_subject__curriculum=section)
            if meetings.filter(shared_session__isnull=False).exists() or (
                    SharedTeachingSessionParticipant.objects.filter(curriculum=section).exists()):
                raise Conflict('Resolve shared sessions before resetting this schedule.')
            meetings.delete()
        elif action == 'delete':
            recycle(section)
        elif action == 'details':
            serializer = CurriculumCreateSerializer(section, data=data)
            serializer.is_valid(raise_exception=True)
            serializer.save(**select_signatories(serializer.validated_data))
        elif action == 'edit':
            serializer = CurriculumSerializer(section, data=data, partial=True)
            serializer.is_valid(raise_exception=True)
            serializer.save()
        elif action == 'signatories':
            save_signatories(section, data)
        elif action == 'instructors':
            save_instructors(section, data)
        else:
            raise ValidationError({'detail': 'Invalid curriculum action.'})
    return 'Updated ' + ', '.join(row.name for row in rows) + '.'


def resource_scope(kind, pk, term):
    lookup = 'teacher_id' if kind == 'teachers' else 'room_id'
    bookings = Meeting.objects.filter(curriculum_subject__curriculum__semester=term,
                                      **{'instructor_id' if kind == 'teachers' else 'room_id': pk})
    return bookings, UnavailablePeriod.objects.filter(semester=term, **{lookup: pk})


def resource_report(kind, pk, term):
    bookings, limits = resource_scope(kind, pk, term)
    base = CurriculumSubject.objects.filter(curriculum__semester=term)
    assignments = []
    if kind == 'teachers':
        for item in base.filter(Q(lec_instructor_id=pk) | Q(lab_instructor_id=pk) | Q(meetings__instructor_id=pk)
                                ).select_related('curriculum').prefetch_related('meetings').distinct():
            for component in ('lec', 'lab'):
                if getattr(item, component + '_instructor_id') == pk or any(
                        m.component.lower() == component and m.instructor_id == pk for m in item.meetings.all()):
                    assignments.append({
                        'id': item.pk, 'section': item.curriculum.name, 'code': effective_code(item),
                        'component': component.upper(), 'units': getattr(item, 'copied_' + component + '_units'),
                        'minutes': item.required_minutes(component.upper()), 'status': item.curriculum.status,
                    })
    rows = [{
        'id': m.pk, 'day': m.day, 'start': views._time_to_minutes(m.start_time),
        'end': views._time_to_minutes(m.end_time), 'instructor': str(m.instructor), 'room': str(m.room),
        'item': m.curriculum_subject_id, 'code': effective_code(m.curriculum_subject), 'component': m.component,
        'section': m.curriculum_subject.curriculum.name, 'status': m.curriculum_subject.curriculum.status,
        'shared': m.shared_session_id,
    } for m in bookings.select_related('curriculum_subject__curriculum', 'room', 'instructor')]
    return {
        'meetings': rows, 'assignments': assignments,
        'blocks': [{'id': p.pk, 'day': p.day, 'start': views._time_to_minutes(p.start_time),
                    'end': views._time_to_minutes(p.end_time)} for p in limits],
        'breaks': list(BreakPeriod.objects.values('class_type', 'break_name', 'start_time', 'end_time')),
        'readonly': term.school_year.locked or term.school_year.archived,
    }


class Interval(serializers.Serializer):
    day = serializers.ChoiceField(choices=Meeting.DAY_CHOICES)
    start_time = serializers.TimeField()
    end_time = serializers.TimeField()


def resource_change(kind, action, data):
    pk = identifier(data.get('id'))
    term = get_object_or_404(Semester, pk=identifier(data.get('term')))
    editable(term.school_year)
    model = RESOURCES[kind]
    source = get_object_or_404(model.objects.select_for_update(), pk=pk)
    bookings, limits = resource_scope(kind, pk, term)
    if action == 'unblock':
        get_object_or_404(limits, pk=identifier(data.get('block'))).delete()
        return f'Availability restored for {source}.'
    if action == 'block':
        interval = Interval(data=data)
        interval.is_valid(raise_exception=True)
        values = interval.validated_data
        start, end = values['start_time'], values['end_time']
        if start >= end or start.second or end.second or start.microsecond or end.microsecond:
            raise ValidationError({'detail': 'Choose whole minutes and an end after the start.'})
        lookup = dict(day=values['day'], start_time__lt=end, end_time__gt=start)
        if bookings.filter(**lookup).exists() or limits.filter(**lookup).exists():
            raise Conflict('This time overlaps an existing booking or unavailable period.')
        field = 'teacher' if kind == 'teachers' else 'room'
        UnavailablePeriod.objects.create(semester=term, **{field: source}, **values)
        return f'Unavailable period added for {source}.'
    if action != 'transfer':
        raise ValidationError({'detail': 'Unknown resource action.'})
    target = get_object_or_404(model.objects.select_for_update(), pk=identifier(data.get('target')), is_active=True)
    if target == source:
        raise ValidationError({'detail': 'Select a different destination.'})
    if kind == 'teachers':
        # Transfer an entire component, including assignments that have no meetings yet.
        components = data.get('components')
        if not isinstance(components, list) or not components:
            raise ValidationError({'detail': 'Select classes to reassign.'})
        for pair in components:
            if not isinstance(pair, list) or len(pair) != 2 or pair[1] not in ('LEC', 'LAB'):
                raise ValidationError({'detail': 'Invalid component selection.'})
            item = get_object_or_404(CurriculumSubject, pk=identifier(pair[0]), curriculum__semester=term)
            draft(item.curriculum)
            field = pair[1].lower() + '_instructor'
            rows = item.meetings.filter(component=pair[1])
            if getattr(item, field + '_id') not in (None, source.pk) or rows.exclude(instructor=source).exists():
                raise Conflict('This class has other instructors. Review its meetings first.')
            if getattr(item, field + '_id') != source.pk and not rows.exists():
                raise Conflict('The instructor assignment changed. Refresh and retry.')
            setattr(item, field, target)
            item.save(update_fields=[field])
            for meeting in rows:
                transfer_meeting(meeting, 'instructor', target)
    else:
        for meeting in selected(bookings, data.get('ids')):
            draft(meeting.curriculum_subject.curriculum)
            transfer_meeting(meeting, 'room', target)
    return f'Transferred classes from {source} to {target} in {term}.'


def transfer_meeting(meeting, field, target):
    if views._requires_group_edit(meeting):
        raise Conflict('Use the shared session editor to transfer shared classes.')
    proposed, error = views._parse_meeting_payload({field: target.pk}, meeting.curriculum_subject, meeting)
    if error:
        raise Conflict(error)
    setattr(meeting, field, getattr(proposed, field))
    meeting.save(update_fields=[field])


def usage(subjects):
    rates = SchedulingSettings.load()
    rows = []
    for item in CurriculumSubject.objects.filter(subject__in=subjects).select_related(
            'curriculum__semester__school_year', 'lec_instructor', 'lab_instructor').prefetch_related('meetings__instructor'):
        teachers = {str(m.instructor) for m in item.meetings.all()}
        teachers.update(str(t) for t in [item.lec_instructor, item.lab_instructor] if t)
        year = item.curriculum.semester.school_year
        rows.append({
            'id': item.pk, 'code': effective_code(item), 'section': item.curriculum.name, 'term': str(item.curriculum.semester),
            'status': item.curriculum.status, 'instructors': ', '.join(sorted(teachers)),
            'editable': not (year.archived or year.locked) and item.curriculum.status == 'Draft',
            'current': [item.required_minutes(c) for c in ('LEC', 'LAB')],
            'proposed': [item.copied_lec_units * rates.lec_minutes_per_unit, item.copied_lab_units * rates.lab_minutes_per_unit],
        })
    return rows


def refresh_hours(data):
    rates = SchedulingSettings.load()
    subjects = selected(Subject.objects.all(), data.get('subject_ids', [data.get('id')]))
    rows = selected(CurriculumSubject.objects.filter(subject__in=subjects), data.get('ids'))
    review = data.get('review')
    for item in rows:
        draft(item.curriculum)
        proposed = [item.copied_lec_units * rates.lec_minutes_per_unit, item.copied_lab_units * rates.lab_minutes_per_unit]
        if not isinstance(review, dict) or review.get(str(item.pk)) != proposed:
            raise Conflict('The unit conversion changed. Review the hours again.')
        for kind, minutes in zip(('LEC', 'LAB'), proposed):
            if views._scheduled_minutes(item, kind) > minutes:
                raise Conflict(f'{item.curriculum.name} already has more {kind} minutes. Adjust its meetings first.')
            setattr(item, 'copied_' + kind.lower() + '_hours', Decimal(minutes) / 60)
        item.save(update_fields=['copied_lec_hours', 'copied_lab_hours'])
    return f'Updated hours on {len(rows)} draft assignments.'


def curriculum_export(row):
    items = list(row.curriculum_subjects.all())
    components = [(item, kind) for item in items for kind in ('LEC', 'LAB') if item.required_minutes(kind)]
    return {
        'year': row.semester.school_year.name, 'term': row.semester.get_term_display(), 'name': row.name,
        'program': row.program.program_code if row.program else '', 'class_type': row.class_type.name,
        'students': row.student_count, 'subjects': len(items),
        'assigned': sum(bool(getattr(item, kind.lower() + '_instructor_id')) for item, kind in components),
        'components': len(components),
        'scheduled_hours': sum(views._meeting_minutes(m)
                               for item in items for m in item.meetings.all()) / 60,
        'required_hours': sum(item.required_minutes(kind) for item, kind in components) / 60,
        'status': row.status,
    }


def export_records(kind, rows):
    if kind == 'subjects':
        return subject_workbook(rows)
    if kind == 'curricula':
        rows = [curriculum_export(row) for row in rows]
    fields = list(rows[0]) if kind == 'curricula' else {
        'teachers': ['first_name', 'middle_initial', 'last_name', 'is_active'],
        'rooms': ['name', 'is_active'],
    }[kind]
    workbook = Workbook()
    sheet = workbook.active
    sheet.title = kind.title()
    sheet.append([f.replace('_', ' ').title() for f in fields])
    for index, row in enumerate(rows, start=2):
        for column, field in enumerate(fields, start=1):
            cell = sheet.cell(row=index, column=column, value=row[field] if kind == 'curricula' else getattr(row, field))
            if isinstance(cell.value, str):
                cell.data_type = 's'
    response = HttpResponse(content_type='application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
    response['Content-Disposition'] = f'attachment; filename="{kind}.xlsx"'
    workbook.save(response)
    return response


def removal_impact(resource, pk):
    links = {}
    if resource == 'departments':
        links['programs'] = get_object_or_404(Department, pk=pk).programs.count()
    elif resource in ('semesters', 'programs'):
        field = 'semester_id' if resource == 'semesters' else 'program_id'
        links['curriculums'] = Curriculum.objects.filter(**{field: pk}).count()
        links['recycled drafts'] = RecycledRecord.objects.filter(
            kind='draft', **{'snapshot__section__' + field: pk}).count()
        if resource == 'semesters':
            links['availability restrictions'] = get_object_or_404(Semester, pk=pk).restrictions.count()
        else:
            get_object_or_404(Program, pk=pk)
    elif resource == 'break-periods':
        period = get_object_or_404(BreakPeriod, pk=pk)
        return {'blocked': False, 'message': f'This time will become available for {period.class_type.name} '
                'classes. Existing meetings will stay unchanged.'}
    else:
        raise ValidationError({'detail': 'Select a supported record.'})
    used = ', '.join(f'{count} {name[:-1] if count == 1 else name}' for name, count in links.items() if count)
    return {'blocked': bool(used), 'message': f'Removal is blocked by {used}. Review the linked records first.'
            if used else 'No linked records. This removal cannot be undone.'}


def report(kind, params):
    if kind == 'history':
        return {
            'activity': list(DirectorActivity.objects.order_by('-pk').values(
                'created', 'action', 'description', 'director__username')[:100]),
            'trash': list(RecycledRecord.objects.order_by('-pk').values('id', 'created', 'label', 'kind')),
        }
    if kind == 'subjects' and 'ids' in params:
        return usage(selected(Subject.objects.all(), params['ids'].split(',')))
    pk = identifier(params.get('id'))
    if kind == 'removal':
        return removal_impact(params.get('resource'), pk)
    if kind == 'years':
        return summary(get_object_or_404(SchoolYear, pk=pk))
    if kind == 'subjects':
        return usage([get_object_or_404(Subject, pk=pk)])
    if kind in ('teachers', 'rooms'):
        get_object_or_404(RESOURCES[kind], pk=pk)
        return resource_report(kind, pk, get_object_or_404(Semester, pk=identifier(params.get('term'))))
    if kind == 'departments':
        return list(get_object_or_404(Department, pk=pk).programs.values('program_code', 'program_title'))
    if kind in ('programs', 'class-types'):
        scope = {'program_id' if kind == 'programs' else 'class_type_id': pk}
        return [{'name': c.name, 'term': str(c.semester), 'status': c.status, 'id': c.pk}
                for c in Curriculum.objects.filter(**scope).select_related('semester__school_year')]
    raise ValidationError({'detail': 'Invalid report.'})


def perform(kind, action, data, request):
    if kind == 'years':
        return year_action(get_object_or_404(SchoolYear.objects.select_for_update(), pk=identifier(data.get('id'))),
                           action, data)
    if kind == 'history' and action == 'recover':
        return recover(identifier(data.get('id')))
    if kind == 'curricula':
        return section_action(action, data, request)
    if kind in RESOURCES and action in ('activate', 'deactivate', 'export'):
        model = RESOURCES[kind]
        rows = selected(model.objects.select_for_update(), data.get('ids'))
        if action == 'export':
            return export_records(kind, rows)
        ids = [row.pk for row in rows]
        if action == 'deactivate':
            protect_bookings(model, ids)
        model.objects.filter(pk__in=ids).update(is_active=action == 'activate')
        return f'Updated {len(rows)} records.'
    if kind in ('teachers', 'rooms'):
        return resource_change(kind, action, data)
    if kind == 'subjects' and action == 'hours':
        return refresh_hours(data)
    raise ValidationError({'detail': 'Unknown action.'})


@api_view(['GET', 'POST'])
@permission_classes([views.IsCampusDirector])
def actions(request, kind):
    if request.method in ('GET', 'HEAD'):
        return Response(report(kind, request.query_params), headers={'Cache-Control': 'private, no-store'})
    if not isinstance(request.data, dict) or not isinstance(request.data.get('action'), str):
        raise ValidationError({'detail': 'Select an action.'})
    action = request.data['action']
    try:
        with transaction.atomic():
            get_user_model().objects.select_for_update().get(pk=request.user.pk)
            result = perform(kind, action, request.data, request)
            if isinstance(result, HttpResponse):
                return result
            ids = request.data.get('ids') if action in ('activate', 'deactivate') else None
            description = result + (' IDs ' + ', '.join(map(str, ids)) if ids else '')
            record(request, kind + ' · ' + action, description)
            payload = {'detail': result}
            if kind == 'curricula' and action in ('details', 'instructors'):
                section = Curriculum.objects.get(pk=request.data['ids'][0])
                payload['section'] = views._director_curriculum_data(section)
            return Response(payload)
    except IntegrityError:
        raise Conflict('A duplicate exists or a linked record changed. No changes were saved.')
